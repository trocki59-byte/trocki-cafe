-- Troçki-Cafe / Yeni Supabase projesinde SQL Editor üzerinden bir kez çalıştırın.
-- Tek kafe. Ana kayıt FOR UPDATE ile kilitlenir: sipariş ve ödeme atomiktir.
begin;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
create table private.staff (
 id uuid primary key references auth.users(id) on delete cascade,
 name text not null check(length(name) between 1 and 80),
 role text not null check(role in ('manager','cashier','waiter')),
 is_active boolean not null default true
);
create table private.cafe_state(id integer primary key check(id=1), data jsonb not null);
create table private.requests(id uuid primary key, actor uuid not null, action jsonb not null, at timestamptz not null default now());
alter table private.staff enable row level security;
alter table private.cafe_state enable row level security;
alter table private.requests enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

create function private.valid_int(v jsonb, minimum bigint, maximum bigint) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(v)='number' and v::text ~ '^[0-9]+$' and v::numeric between minimum and maximum,false)
$$;

create function private.snapshot() returns jsonb
language plpgsql security definer set search_path='' as $$
declare person private.staff; s jsonb; members jsonb := '[]';
begin
 select * into person from private.staff where id=auth.uid();
 if person.id is null or not person.is_active then raise exception 'Personel yetkiniz bulunamadı. Yöneticiye başvurun.'; end if;
 select data into s from private.cafe_state where id=1;
 if person.role='waiter' then
  s=jsonb_set(s,'{bills}',coalesce((select jsonb_agg(b) from jsonb_array_elements(s->'bills') b where b->>'closedAt' is null),'[]'));
 end if;
 if person.role='manager' then select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'role',role,'active',is_active) order by is_active desc,name),'[]') into members from private.staff;end if;
 return s || jsonb_build_object('staff',jsonb_build_object('id',person.id,'name',person.name,'role',person.role),'members',members);
end $$;

create function private.stock_delta(s jsonb, product_id text, delta integer) returns jsonb
language plpgsql immutable set search_path='' as $$
declare p jsonb; pidx integer; next_stock bigint;
begin
 select value,(ordinality-1)::int into p,pidx from jsonb_array_elements(s->'products') with ordinality where value->>'id'=product_id;
 if pidx is null or p->>'stock' is null then return s;end if;
 next_stock=(p->>'stock')::bigint+delta;
 if next_stock<0 then raise exception '%: Yetersiz stok.',p->>'name';end if;
 if next_stock>1000000 then raise exception 'Stok üst sınırı aşıldı.';end if;
 return jsonb_set(s,array['products',pidx::text,'stock'],to_jsonb(next_stock));
end $$;

create function private.mutate(a jsonb, request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 person private.staff; s jsonb; old_request private.requests; typ text:=a->>'type';
 b jsonb; bidx integer; i jsonb; idx integer; p jsonb; pidx integer; x jsonb; new_items jsonb:='[]';
 amount bigint; qty integer; total_amount bigint; paid_amount bigint; stamp text:=to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
 member_id uuid; member_role text;
begin
 -- Read authorization under the same lock as all staff changes.
 select data into s from private.cafe_state where id=1 for update;
 select * into person from private.staff where id=auth.uid();
 if person.id is null or not person.is_active then raise exception 'Personel yetkiniz bulunamadı.' using errcode='42501'; end if;
 if request_id is null or a is null or typ is null then raise exception 'İşlem eksik.'; end if;
 -- One lock serializes all state-changing transactions.
 if typ in ('save_product','set_stock','set_tables','set_member','set_company_name') and person.role<>'manager' then raise exception 'Bu işlem için yönetici yetkisi gerekiyor.' using errcode='42501';end if;
 if typ='pay' and person.role='waiter' then raise exception 'Ödeme alma yetkiniz yok.' using errcode='42501';end if;
 select * into old_request from private.requests where id=request_id;
 if found then
  if old_request.actor<>person.id or old_request.action<>a then raise exception 'İşlem kimliği başka işlemde kullanıldı.';end if;
  return private.snapshot();
 end if;
 if typ='add_order' then
  if not private.valid_int(a->'table',1,(s->>'tableCount')::int) or jsonb_typeof(a->'items') is distinct from 'array' then raise exception 'Masa veya sipariş geçersiz.';end if;
  if jsonb_array_length(a->'items') not between 1 and 100 then raise exception 'Sipariş boş veya çok büyük.';end if;
  for x in select value from jsonb_array_elements(a->'items') loop
   select value into p from jsonb_array_elements(s->'products') where value->>'id'=x->>'productId' and (value->>'active')::boolean;
   if p is null or not private.valid_int(x->'qty',1,99) or length(coalesce(x->>'note',''))>300 then raise exception 'Ürün, adet veya not geçersiz.';end if;
   s=private.stock_delta(s,p->>'id',-(x->>'qty')::int);
   new_items=new_items||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'productId',p->>'id','name',p->>'name','price',p->'price','qty',x->'qty','note',trim(coalesce(x->>'note','')),'createdBy',person.id,'createdByName',person.name));
  end loop;
  select value, (ordinality-1)::int into b,bidx from jsonb_array_elements(s->'bills') with ordinality where value->>'closedAt' is null and value->'table'=a->'table';
  if b is null then
   b=jsonb_build_object('id',gen_random_uuid(),'table',a->'table','items',new_items,'payments','[]'::jsonb,'openedAt',stamp,'closedAt',null);
   s=jsonb_set(s,'{bills}',(s->'bills')||jsonb_build_array(b));
  else
   b=jsonb_set(b,'{items}',(b->'items')||new_items);
   s=jsonb_set(s,array['bills',bidx::text],b);
  end if;
 elsif typ in ('pay','change_item') then
  select value,(ordinality-1)::int into b,bidx from jsonb_array_elements(s->'bills') with ordinality where value->>'id'=a->>'billId' and value->>'closedAt' is null;
  if b is null then raise exception 'Hesap kapanmış veya bulunamadı.';end if;
  select coalesce(sum((value->>'price')::bigint*(value->>'qty')::bigint),0) into total_amount from jsonb_array_elements(b->'items');
  select coalesce(sum((value->>'amount')::bigint),0) into paid_amount from jsonb_array_elements(b->'payments');
  if typ='pay' then
   if not private.valid_int(a->'amount',1,total_amount-paid_amount) or coalesce(a->>'method','') not in ('cash','card') then raise exception 'Ödeme tutarı kalan hesaptan fazla veya geçersiz.';end if;
   amount=(a->>'amount')::bigint;
   b=jsonb_set(b,'{payments}',(b->'payments')||jsonb_build_array(jsonb_build_object('id',request_id,'amount',amount,'method',a->>'method','at',stamp,'createdBy',person.id)));
   if amount=total_amount-paid_amount then b=jsonb_set(b,'{closedAt}',to_jsonb(stamp));end if;
  else
   select value,(ordinality-1)::int into i,idx from jsonb_array_elements(b->'items') with ordinality where value->>'id'=a->>'itemId';
   if i is null then raise exception 'Sipariş bulunamadı.';end if;
   if (a ? 'qty') = (a ? 'delta') then raise exception 'Geçersiz adet işlemi.';end if;
   if a ? 'delta' then
    if a->'delta' not in ('1'::jsonb,'-1'::jsonb) then raise exception 'Geçersiz adet işlemi.';end if;
    qty=(i->>'qty')::int+(a->>'delta')::int;
   else
    if not private.valid_int(a->'qty',0,99) then raise exception 'Adet 0–99 arasında olmalı.';end if;
    qty=(a->>'qty')::int;
   end if;
   if qty not between 0 and 99 then raise exception 'Adet 0–99 arasında olmalı.';end if;
   if qty<(i->>'qty')::int and person.role='waiter' then raise exception 'Azaltma ve iptal için kasiyer gerekiyor.';end if;
   total_amount=total_amount+(qty-(i->>'qty')::int)*(i->>'price')::bigint;
   if total_amount<paid_amount then raise exception 'Tahsil edilen tutarın altına düşülemez.';end if;
   s=private.stock_delta(s,i->>'productId',(i->>'qty')::int-qty);
   b=jsonb_set(b,array['items',idx::text,'qty'],to_jsonb(qty));
   if total_amount=paid_amount then b=jsonb_set(b,'{closedAt}',to_jsonb(stamp));end if;
  end if;
  s=jsonb_set(s,array['bills',bidx::text],b);
 elsif typ='save_product' then
  p=a->'product';
  if coalesce(p->>'id','') !~ '^[a-zA-Z0-9_-]{1,100}$' or length(trim(coalesce(p->>'name',''))) not between 1 and 80 or coalesce(p->>'category','') not in ('Poğaçalar','Simit ve Açma','Börekler','Pizzalar','Pastalar','Kekler','Kuru Pastalar','Tuzlu Kurabiyeler','Tatlı Kurabiyeler','Baklavalar','Çaylar','Kahveler','Su ve İçecekler') or not private.valid_int(p->'price',1,10000000) or jsonb_typeof(p->'active') is distinct from 'boolean' then raise exception 'Ürün bilgilerini kontrol edin.';end if;
  p=jsonb_build_object('id',p->>'id','name',trim(p->>'name'),'category',p->>'category','price',p->'price','active',p->'active','icon',left(coalesce(p->>'icon','coffee'),30));
  select (ordinality-1)::int into pidx from jsonb_array_elements(s->'products') with ordinality where value->>'id'=p->>'id';
  if pidx is null then s=jsonb_set(s,'{products}',(s->'products')||jsonb_build_array(p));
  else
   x=(s->'products'->pidx);
   if x ? 'stock' then p=p||jsonb_build_object('stock',x->'stock');end if;
   s=jsonb_set(s,array['products',pidx::text],p);
  end if;
 elsif typ='set_stock' then
  select value,(ordinality-1)::int into p,pidx from jsonb_array_elements(s->'products') with ordinality where value->>'id'=a->>'productId';
  if pidx is null then raise exception 'Ürün bulunamadı.';end if;
  if not (a ? 'quantity' and a ? 'expected') or
   not (a->'quantity'='null'::jsonb or private.valid_int(a->'quantity',0,1000000)) or
   not (a->'expected'='null'::jsonb or private.valid_int(a->'expected',0,1000000)) then raise exception 'Stok 0–1.000.000 arasında tam sayı olmalıdır.';end if;
  if coalesce(p->'stock','null'::jsonb) is distinct from a->'expected' then raise exception 'Stok başka cihazda değişti. Ürünü yeniden açıp sayımı güncelleyin.';end if;
  s=jsonb_set(s,array['products',pidx::text,'stock'],a->'quantity');
 elsif typ='set_tables' then
  if not private.valid_int(a->'count',1,100) then raise exception 'Masa sayısı 1–100 olmalı.';end if;
  if exists(select 1 from jsonb_array_elements(s->'bills') where value->>'closedAt' is null and (value->>'table')::int>(a->>'count')::int) then raise exception 'Dolu masa kaldırılamaz.';end if;
  s=jsonb_set(s,'{tableCount}',a->'count');
 elsif typ='set_company_name' then
  if jsonb_typeof(a->'name') is distinct from 'string' or (a->>'name') ~ '[[:cntrl:]]' then
   raise exception 'Şirket adı geçersiz.';
  end if;
  x=to_jsonb(regexp_replace(a->>'name','^[[:space:]]+|[[:space:]]+$','','g'));
  if length(x #>> '{}')>100 then raise exception 'Şirket adı en fazla 100 karakter olabilir.'; end if;
  s=jsonb_set(s,'{companyName}',x);
 elsif typ='set_member' then
  member_id=(a->'member'->>'id')::uuid;member_role=a->'member'->>'role';
  if coalesce(member_role,'') not in ('manager','cashier','waiter') or length(trim(coalesce(a->'member'->>'name',''))) not between 1 and 80 then raise exception 'Personel bilgileri geçersiz.';end if;
  if exists(select 1 from private.staff where id=member_id and role='manager') and (member_role<>'manager' or coalesce((a->>'remove')::boolean,false)) and (select count(*) from private.staff where role='manager')=1 then raise exception 'Son yönetici kaldırılamaz.';end if;
  if coalesce((a->>'remove')::boolean,false) then update private.staff set is_active=false where id=member_id;
  else insert into private.staff(id,name,role,is_active) values(member_id,trim(a->'member'->>'name'),member_role,true) on conflict(id) do update set name=excluded.name, role=excluded.role, is_active=true;end if;
 else raise exception 'Geçersiz işlem.';
 end if;
 update private.cafe_state set data=s where id=1;
 insert into private.requests(id,actor,action) values(request_id,person.id,a);
 return private.snapshot();
end $$;ki-Cafe / Yeni Supabase projesinde SQL Editor üzerinden bir kez çalıştırın.
-- Tek kafe. Ana kayıt FOR UPDATE ile kilitlenir: sipariş ve ödeme atomiktir.
begin;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
create table private.staff (
 id uuid primary key references auth.users(id) on delete cascade,
 name text not null check(length(name) between 1 and 80),
 role text not null check(role in ('manager','cashier','waiter')),
 is_active boolean not null default true
);
create table private.cafe_state(id integer primary key check(id=1), data jsonb not null);
create table private.requests(id uuid primary key, actor uuid not null, action jsonb not null, at timestamptz not null default now());
alter table private.staff enable row level security;
alter table private.cafe_state enable row level security;
alter table private.requests enable row level security;
revoke all on all tables in schema private from public, anon, authenticated;

create function private.valid_int(v jsonb, minimum bigint, maximum bigint) returns boolean
language sql immutable set search_path='' as $$
 select coalesce(jsonb_typeof(v)='number' and v::text ~ '^[0-9]+$' and v::numeric between minimum and maximum,false)
$$;

create function private.snapshot() returns jsonb
language plpgsql security definer set search_path='' as $$
declare person private.staff; s jsonb; members jsonb := '[]';
begin
 select * into person from private.staff where id=auth.uid();
 if person.id is null or not person.is_active then raise exception 'Personel yetkiniz bulunamadı. Yöneticiye başvurun.'; end if;
 select data into s from private.cafe_state where id=1;
 if person.role='waiter' then
  s=jsonb_set(s,'{bills}',coalesce((select jsonb_agg(b) from jsonb_array_elements(s->'bills') b where b->>'closedAt' is null),'[]'));
 end if;
 if person.role='manager' then select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'role',role,'active',is_active) order by is_active desc,name),'[]') into members from private.staff;end if;
 return s || jsonb_build_object('staff',jsonb_build_object('id',person.id,'name',person.name,'role',person.role),'members',members);
end $$;

create function private.stock_delta(s jsonb, product_id text, delta integer) returns jsonb
language plpgsql immutable set search_path='' as $$
declare p jsonb; pidx integer; next_stock bigint;
begin
 select value,(ordinality-1)::int into p,pidx from jsonb_array_elements(s->'products') with ordinality where value->>'id'=product_id;
 if pidx is null or p->>'stock' is null then return s;end if;
 next_stock=(p->>'stock')::bigint+delta;
 if next_stock<0 then raise exception '%: Yetersiz stok.',p->>'name';end if;
 if next_stock>1000000 then raise exception 'Stok üst sınırı aşıldı.';end if;
 return jsonb_set(s,array['products',pidx::text,'stock'],to_jsonb(next_stock));
end $$;

create function private.mutate(a jsonb, request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $
declare
 person private.staff; s jsonb; old_request private.requests; typ text:=a->>'type';
 b jsonb; bidx integer; i jsonb; idx integer; p jsonb; pidx integer; x jsonb; new_items jsonb:='[]';
 amount bigint; qty integer; total_amount bigint; paid_amount bigint; stamp text:=to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
 member_id uuid; member_role text;
begin
 -- Read authorization under the same lock as all staff changes.
 select data into s from private.cafe_state where id=1 for update;
 select * into person from private.staff where id=auth.uid();
 if person.id is null or not person.is_active then raise exception 'Personel yetkiniz bulunamadı.' using errcode='42501'; end if;
 if request_id is null or a is null or typ is null then raise exception 'İşlem eksik.'; end if;
 -- One lock serializes all state-changing transactions.
 if typ in ('save_product','set_stock','set_tables','set_member','set_company_name') and person.role<>'manager' then raise exception 'Bu işlem için yönetici yetkisi gerekiyor.' using errcode='42501';end if;
 if typ='pay' and person.role='waiter' then raise exception 'Ödeme alma yetkiniz yok.' using errcode='42501';end if;
 select * into old_request from private.requests where id=request_id;
 if found then
  if old_request.actor<>person.id or old_request.action<>a then raise exception 'İşlem kimliği başka işlemde kullanıldı.';end if;
  return private.snapshot();
 end if;
 if typ='add_order' then
  if not private.valid_int(a->'table',1,(s->>'tableCount')::int) or jsonb_typeof(a->'items') is distinct from 'array' then raise exception 'Masa veya sipariş geçersiz.';end if;
  if jsonb_array_length(a->'items') not between 1 and 100 then raise exception 'Sipariş boş veya çok büyük.';end if;
  for x in select value from jsonb_array_elements(a->'items') loop
   select value into p from jsonb_array_elements(s->'products') where value->>'id'=x->>'productId' and (value->>'active')::boolean;
   if p is null or not private.valid_int(x->'qty',1,99) or length(coalesce(x->>'note',''))>300 then raise exception 'Ürün, adet veya not geçersiz.';end if;
   s=private.stock_delta(s,p->>'id',-(x->>'qty')::int);
   new_items=new_items||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'productId',p->>'id','name',p->>'name','price',p->'price','qty',x->'qty','note',trim(coalesce(x->>'note','')),'createdBy',person.id,'createdByName',person.name));
  end loop;
  select value, (ordinality-1)::int into b,bidx from jsonb_array_elements(s->'bills') with ordinality where value->>'closedAt' is null and value->'table'=a->'table';
  if b is null then
   b=jsonb_build_object('id',gen_random_uuid(),'table',a->'table','items',new_items,'payments','[]'::jsonb,'openedAt',stamp,'closedAt',null);
   s=jsonb_set(s,'{bills}',(s->'bills')||jsonb_build_array(b));
  else
   b=jsonb_set(b,'{items}',(b->'items')||new_items);
   s=jsonb_set(s,array['bills',bidx::text],b);
  end if;
 elsif typ in ('pay','change_item') then
  select value,(ordinality-1)::int into b,bidx from jsonb_array_elements(s->'bills') with ordinality where value->>'id'=a->>'billId' and value->>'closedAt' is null;
  if b is null then raise exception 'Hesap kapanmış veya bulunamadı.';end if;
  select coalesce(sum((value->>'price')::bigint*(value->>'qty')::bigint),0) into total_amount from jsonb_array_elements(b->'items');
  select coalesce(sum((value->>'amount')::bigint),0) into paid_amount from jsonb_array_elements(b->'payments');
  if typ='pay' then
   if not private.valid_int(a->'amount',1,total_amount-paid_amount) or coalesce(a->>'method','') not in ('cash','card') then raise exception 'Ödeme tutarı kalan hesaptan fazla veya geçersiz.';end if;
   amount=(a->>'amount')::bigint;
   b=jsonb_set(b,'{payments}',(b->'payments')||jsonb_build_array(jsonb_build_object('id',request_id,'amount',amount,'method',a->>'method','at',stamp,'createdBy',person.id)));
   if amount=total_amount-paid_amount then b=jsonb_set(b,'{closedAt}',to_jsonb(stamp));end if;
  else
   select value,(ordinality-1)::int into i,idx from jsonb_array_elements(b->'items') with ordinality where value->>'id'=a->>'itemId';
   if i is null then raise exception 'Sipariş bulunamadı.';end if;
   if (a ? 'qty') = (a ? 'delta') then raise exception 'Geçersiz adet işlemi.';end if;
   if a ? 'delta' then
    if a->'delta' not in ('1'::jsonb,'-1'::jsonb) then raise exception 'Geçersiz adet işlemi.';end if;
    qty=(i->>'qty')::int+(a->>'delta')::int;
   else
    if not private.valid_int(a->'qty',0,99) then raise exception 'Adet 0–99 arasında olmalı.';end if;
    qty=(a->>'qty')::int;
   end if;
   if qty not between 0 and 99 then raise exception 'Adet 0–99 arasında olmalı.';end if;
   if qty<(i->>'qty')::int and person.role='waiter' then raise exception 'Azaltma ve iptal için kasiyer gerekiyor.';end if;
   total_amount=total_amount+(qty-(i->>'qty')::int)*(i->>'price')::bigint;
   if total_amount<paid_amount then raise exception 'Tahsil edilen tutarın altına düşülemez.';end if;
   s=private.stock_delta(s,i->>'productId',(i->>'qty')::int-qty);
   b=jsonb_set(b,array['items',idx::text,'qty'],to_jsonb(qty));
   if total_amount=paid_amount then b=jsonb_set(b,'{closedAt}',to_jsonb(stamp));end if;
  end if;
  s=jsonb_set(s,array['bills',bidx::text],b);
 elsif typ='save_product' then
  p=a->'product';
  if coalesce(p->>'id','') !~ '^[a-zA-Z0-9_-]{1,100}

create function public.cafe_snapshot() returns jsonb language sql security invoker set search_path='' as $$ select private.snapshot() $$;
create function public.cafe_action(p_action jsonb,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.mutate(p_action,p_request_id) $$;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.snapshot(), private.mutate(jsonb,uuid) to authenticated;
revoke all on function public.cafe_snapshot(), public.cafe_action(jsonb,uuid) from public,anon;
grant execute on function public.cafe_snapshot(), public.cafe_action(jsonb,uuid) to authenticated;

insert into private.cafe_state values(1,'{"tableCount":12,"products":[{"id":"cikolatali-pasta","name":"Çikolatalı Pasta","category":"Pastalar","price":18000,"icon":"cake","active":true},{"id":"frambuazli-pasta","name":"Frambuazlı Pasta","category":"Pastalar","price":17000,"icon":"berry","active":true},{"id":"san-sebastian","name":"San Sebastian","category":"Pastalar","price":19000,"icon":"cheesecake","active":true},{"id":"limonlu-kek","name":"Limonlu Kek","category":"Kekler","price":9500,"icon":"lemon","active":true},{"id":"havuc-kek","name":"Havuçlu Cevizli Kek","category":"Kekler","price":11000,"icon":"cake","active":true},{"id":"brownie","name":"Brownie","category":"Kekler","price":12500,"icon":"brownie","active":true},{"id":"tuzlu-kurabiye","name":"Tuzlu Kurabiye","category":"Kuru Pastalar","price":6500,"icon":"cookie","active":true},{"id":"bademli-kurabiye","name":"Bademli Kurabiye","category":"Kuru Pastalar","price":7500,"icon":"cookie","active":true},{"id":"cay","name":"Demleme Çay","category":"Çaylar","price":4000,"icon":"tea","active":true},{"id":"ada-cayi","name":"Ada Çayı","category":"Çaylar","price":7000,"icon":"herbal","active":true},{"id":"ihlamur","name":"Ihlamur","category":"Çaylar","price":7500,"icon":"herbal","active":true},{"id":"yesil-cay","name":"Yeşil Çay","category":"Çaylar","price":6500,"icon":"herbal","active":true},{"id":"turk-kahvesi","name":"Türk Kahvesi","category":"Kahveler","price":12000,"icon":"coffee","active":true},{"id":"latte","name":"Caffè Latte","category":"Kahveler","price":14000,"icon":"latte","active":true},{"id":"americano","name":"Americano","category":"Kahveler","price":11000,"icon":"coffee","active":true},{"id":"cappuccino","name":"Cappuccino","category":"Kahveler","price":14000,"icon":"latte","active":true},{"id":"pogaca-sade","name":"Sade Poğaça","category":"Poğaçalar","price":3500,"icon":"pastry","active":true},{"id":"pogaca-peynirli","name":"Peynirli Poğaça","category":"Poğaçalar","price":4500,"icon":"pastry","active":true},{"id":"pogaca-kasarli","name":"Kaşarlı Poğaça","category":"Poğaçalar","price":5000,"icon":"pastry","active":true},{"id":"pogaca-zeytinli","name":"Zeytinli Poğaça","category":"Poğaçalar","price":4500,"icon":"pastry","active":true},{"id":"pogaca-patatesli","name":"Patatesli Poğaça","category":"Poğaçalar","price":4500,"icon":"pastry","active":true},{"id":"pogaca-kiymali","name":"Kıymalı Poğaça","category":"Poğaçalar","price":6000,"icon":"pastry","active":true},{"id":"pogaca-dereotlu","name":"Dereotlu Peynirli Poğaça","category":"Poğaçalar","price":5000,"icon":"pastry","active":true},{"id":"simit","name":"Simit","category":"Simit ve Açma","price":3000,"icon":"simit","active":true},{"id":"simit-kasarli","name":"Kaşarlı Simit","category":"Simit ve Açma","price":6000,"icon":"simit","active":true},{"id":"acma-sade","name":"Sade Açma","category":"Simit ve Açma","price":4000,"icon":"pastry","active":true},{"id":"acma-zeytinli","name":"Zeytinli Açma","category":"Simit ve Açma","price":5000,"icon":"pastry","active":true},{"id":"acma-cikolatali","name":"Çikolatalı Açma","category":"Simit ve Açma","price":5500,"icon":"pastry","active":true},{"id":"borek-kiymali","name":"Kıymalı Börek (Porsiyon)","category":"Börekler","price":14000,"icon":"borek","active":true},{"id":"borek-patatesli","name":"Patatesli Börek (Porsiyon)","category":"Börekler","price":11000,"icon":"borek","active":true},{"id":"borek-peynirli","name":"Peynirli Börek (Porsiyon)","category":"Börekler","price":12000,"icon":"borek","active":true},{"id":"borek-ispanakli","name":"Ispanaklı Börek (Porsiyon)","category":"Börekler","price":12000,"icon":"borek","active":true},{"id":"borek-su","name":"Su Böreği (Porsiyon)","category":"Börekler","price":15000,"icon":"borek","active":true},{"id":"pizza-margherita","name":"Margherita Pizza","category":"Pizzalar","price":22000,"icon":"pizza","active":true},{"id":"pizza-karisik","name":"Karışık Pizza","category":"Pizzalar","price":28000,"icon":"pizza","active":true},{"id":"pizza-sucuklu","name":"Sucuklu Pizza","category":"Pizzalar","price":26000,"icon":"pizza","active":true},{"id":"pizza-vejetaryen","name":"Vejetaryen Pizza","category":"Pizzalar","price":24000,"icon":"pizza","active":true},{"id":"pizza-peynirli","name":"Peynirli Pizza","category":"Pizzalar","price":25000,"icon":"pizza","active":true},{"id":"kurabiye-susamli","name":"Susamlı Tuzlu Kurabiye","category":"Tuzlu Kurabiyeler","price":6500,"icon":"cookie-new","active":true},{"id":"kurabiye-corekotlu","name":"Çörek Otlu Kurabiye","category":"Tuzlu Kurabiyeler","price":6500,"icon":"cookie-new","active":true},{"id":"kurabiye-mahlepli","name":"Mahlepli Kurabiye","category":"Tuzlu Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-dereotlu","name":"Dereotlu Kurabiye","category":"Tuzlu Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-cikolata-parcacikli","name":"Çikolata Parçacıklı Kurabiye","category":"Tatlı Kurabiyeler","price":7500,"icon":"cookie-new","active":true},{"id":"kurabiye-un","name":"Un Kurabiyesi","category":"Tatlı Kurabiyeler","price":6500,"icon":"cookie-new","active":true},{"id":"kurabiye-kakaolu","name":"Kakaolu Kurabiye","category":"Tatlı Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-tarcinli","name":"Tarçınlı Kurabiye","category":"Tatlı Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-hindistan-cevizli","name":"Hindistan Cevizli Kurabiye","category":"Tatlı Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-findikli","name":"Fındıklı Kurabiye","category":"Tatlı Kurabiyeler","price":8000,"icon":"cookie-new","active":true},{"id":"baklava-fistikli","name":"Fıstıklı Baklava (Porsiyon)","category":"Baklavalar","price":22000,"icon":"baklava","active":true},{"id":"baklava-cevizli","name":"Cevizli Baklava (Porsiyon)","category":"Baklavalar","price":18000,"icon":"baklava","active":true},{"id":"baklava-soguk","name":"Soğuk Baklava (Porsiyon)","category":"Baklavalar","price":22000,"icon":"baklava","active":true},{"id":"baklava-sobiyet","name":"Şöbiyet (Porsiyon)","category":"Baklavalar","price":24000,"icon":"baklava","active":true},{"id":"baklava-fistik-sarma","name":"Fıstık Sarma (Porsiyon)","category":"Baklavalar","price":26000,"icon":"baklava","active":true},{"id":"baklava-havuc-dilim","name":"Havuç Dilim Baklava (Porsiyon)","category":"Baklavalar","price":25000,"icon":"baklava","active":true},{"id":"baklava-sutlu-nuriye","name":"Sütlü Nuriye (Porsiyon)","category":"Baklavalar","price":19000,"icon":"baklava","active":true},{"id":"espresso","name":"Espresso","category":"Kahveler","price":9000,"icon":"coffee","active":true},{"id":"duble-espresso","name":"Duble Espresso","category":"Kahveler","price":11000,"icon":"coffee","active":true},{"id":"ristretto","name":"Ristretto","category":"Kahveler","price":9000,"icon":"coffee","active":true},{"id":"lungo","name":"Lungo","category":"Kahveler","price":10000,"icon":"coffee","active":true},{"id":"filtre-kahve","name":"Filtre Kahve","category":"Kahveler","price":11000,"icon":"coffee","active":true},{"id":"flat-white","name":"Flat White","category":"Kahveler","price":14500,"icon":"latte","active":true},{"id":"cortado","name":"Cortado","category":"Kahveler","price":12500,"icon":"latte","active":true},{"id":"espresso-macchiato","name":"Espresso Macchiato","category":"Kahveler","price":11000,"icon":"latte","active":true},{"id":"latte-macchiato","name":"Latte Macchiato","category":"Kahveler","price":15000,"icon":"latte","active":true},{"id":"mocha","name":"Mocha","category":"Kahveler","price":15500,"icon":"latte","active":true},{"id":"beyaz-cikolatali-mocha","name":"Beyaz Çikolatalı Mocha","category":"Kahveler","price":16500,"icon":"latte","active":true},{"id":"karamel-macchiato","name":"Karamel Macchiato","category":"Kahveler","price":16500,"icon":"latte","active":true},{"id":"vanilyali-latte","name":"Vanilyalı Latte","category":"Kahveler","price":15500,"icon":"latte","active":true},{"id":"cikolatali-latte","name":"Çikolatalı Latte","category":"Kahveler","price":15500,"icon":"latte","active":true},{"id":"affogato","name":"Affogato","category":"Kahveler","price":16000,"icon":"coffee","active":true},{"id":"ice-americano","name":"Ice Americano","category":"Kahveler","price":12500,"icon":"iced-coffee","active":true},{"id":"ice-latte","name":"Ice Latte","category":"Kahveler","price":15500,"icon":"iced-coffee","active":true},{"id":"ice-mocha","name":"Ice Mocha","category":"Kahveler","price":16500,"icon":"iced-coffee","active":true},{"id":"cold-brew","name":"Cold Brew","category":"Kahveler","price":15000,"icon":"iced-coffee","active":true},{"id":"frappe","name":"Frappe","category":"Kahveler","price":15500,"icon":"iced-coffee","active":true},{"id":"dibek-kahvesi","name":"Dibek Kahvesi","category":"Kahveler","price":12500,"icon":"coffee","active":true},{"id":"menengic-kahvesi","name":"Menengiç Kahvesi","category":"Kahveler","price":12500,"icon":"coffee","active":true},{"id":"damla-sakizli-turk-kahvesi","name":"Damla Sakızlı Türk Kahvesi","category":"Kahveler","price":13500,"icon":"coffee","active":true},{"id":"sutlu-turk-kahvesi","name":"Sütlü Türk Kahvesi","category":"Kahveler","price":13000,"icon":"coffee","active":true},{"id":"kafeinsiz-americano","name":"Kafeinsiz Americano","category":"Kahveler","price":12000,"icon":"coffee","active":true},{"id":"kafeinsiz-latte","name":"Kafeinsiz Latte","category":"Kahveler","price":15000,"icon":"latte","active":true},{"id":"espresso-con-panna","name":"Espresso Con Panna","category":"Kahveler","price":11000,"icon":"coffee","active":true},{"id":"v60-kahve","name":"V60 Demleme Kahve","category":"Kahveler","price":15000,"icon":"coffee","active":true},{"id":"chemex-kahve","name":"Chemex Demleme Kahve","category":"Kahveler","price":16000,"icon":"coffee","active":true},{"id":"french-press","name":"French Press Kahve","category":"Kahveler","price":13000,"icon":"coffee","active":true},{"id":"ice-cappuccino","name":"Ice Cappuccino","category":"Kahveler","price":15500,"icon":"iced-coffee","active":true},{"id":"ice-karamelli-latte","name":"Ice Karamelli Latte","category":"Kahveler","price":16500,"icon":"iced-coffee","active":true},{"id":"su-330ml","name":"Şişe Su 330 ml","category":"Su ve İçecekler","price":2000,"icon":"water","active":true},{"id":"su-500ml","name":"Şişe Su 500 ml","category":"Su ve İçecekler","price":2500,"icon":"water","active":true},{"id":"su-1500ml","name":"Şişe Su 1,5 L","category":"Su ve İçecekler","price":5000,"icon":"water","active":true},{"id":"maden-suyu-sade","name":"Sade Maden Suyu","category":"Su ve İçecekler","price":3500,"icon":"water","active":true},{"id":"maden-suyu-limonlu","name":"Limonlu Maden Suyu","category":"Su ve İçecekler","price":4000,"icon":"drink","active":true},{"id":"maden-suyu-meyveli","name":"Meyveli Maden Suyu","category":"Su ve İçecekler","price":4000,"icon":"drink","active":true},{"id":"kola","name":"Kola 330 ml","category":"Su ve İçecekler","price":6500,"icon":"drink","active":true},{"id":"portakalli-gazoz","name":"Portakallı Gazoz 330 ml","category":"Su ve İçecekler","price":6500,"icon":"drink","active":true},{"id":"gazoz","name":"Gazoz 330 ml","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},{"id":"soguk-cay","name":"Soğuk Çay 330 ml","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},{"id":"limonata","name":"Limonata","category":"Su ve İçecekler","price":7500,"icon":"drink","active":true},{"id":"taze-portakal-suyu","name":"Taze Portakal Suyu","category":"Su ve İçecekler","price":10000,"icon":"drink","active":true},{"id":"visne-suyu","name":"Vişne Suyu","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},{"id":"seftali-suyu","name":"Şeftali Suyu","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},{"id":"ayran","name":"Ayran","category":"Su ve İçecekler","price":4000,"icon":"drink","active":true},{"id":"sicak-cikolata","name":"Sıcak Çikolata","category":"Su ve İçecekler","price":12000,"icon":"latte","active":true},{"id":"salep","name":"Salep","category":"Su ve İçecekler","price":12000,"icon":"latte","active":true},{"id":"sut","name":"Süt 200 ml","category":"Su ve İçecekler","price":4500,"icon":"drink","active":true}],"bills":[]}'::jsonb);
commit;
 or length(trim(coalesce(p->>'name',''))) not between 1 and 80 or coalesce(p->>'category','') not in ('Poğaçalar','Simit ve Açma','Börekler','Pizzalar','Pastalar','Kekler','Kuru Pastalar','Tuzlu Kurabiyeler','Tatlı Kurabiyeler','Baklavalar','Çaylar','Kahveler','Su ve İçecekler') or not private.valid_int(p->'price',1,10000000) or jsonb_typeof(p->'active') is distinct from 'boolean' then raise exception 'Ürün bilgilerini kontrol edin.';end if;
  p=jsonb_build_object('id',p->>'id','name',trim(p->>'name'),'category',p->>'category','price',p->'price','active',p->'active','icon',left(coalesce(p->>'icon','coffee'),30));
  select (ordinality-1)::int into pidx from jsonb_array_elements(s->'products') with ordinality where value->>'id'=p->>'id';
  if pidx is null then s=jsonb_set(s,'{products}',(s->'products')||jsonb_build_array(p));
  else
   x=(s->'products'->pidx);
   if x ? 'stock' then p=p||jsonb_build_object('stock',x->'stock');end if;
   s=jsonb_set(s,array['products',pidx::text],p);
  end if;
 elsif typ='set_stock' then
  select value,(ordinality-1)::int into p,pidx from jsonb_array_elements(s->'products') with ordinality where value->>'id'=a->>'productId';
  if pidx is null then raise exception 'Ürün bulunamadı.';end if;
  if not (a ? 'quantity' and a ? 'expected') or
   not (a->'quantity'='null'::jsonb or private.valid_int(a->'quantity',0,1000000)) or
   not (a->'expected'='null'::jsonb or private.valid_int(a->'expected',0,1000000)) then raise exception 'Stok 0–1.000.000 arasında tam sayı olmalıdır.';end if;
  if coalesce(p->'stock','null'::jsonb) is distinct from a->'expected' then raise exception 'Stok başka cihazda değişti. Ürünü yeniden açıp sayımı güncelleyin.';end if;
  s=jsonb_set(s,array['products',pidx::text,'stock'],a->'quantity');
 elsif typ='set_tables' then
  if not private.valid_int(a->'count',1,100) then raise exception 'Masa sayısı 1–100 olmalı.';end if;
  if exists(select 1 from jsonb_array_elements(s->'bills') where value->>'closedAt' is null and (value->>'table')::int>(a->>'count')::int) then raise exception 'Dolu masa kaldırılamaz.';end if;
  s=jsonb_set(s,'{tableCount}',a->'count');
 elsif typ='set_company_name' then
  if jsonb_typeof(a->'name') is distinct from 'string' or (a->>'name') ~ '[[:cntrl:]]' then
   raise exception 'Şirket adı geçersiz.';
  end if;
  x=to_jsonb(regexp_replace(a->>'name','^[[:space:]]+|[[:space:]]+

create function public.cafe_snapshot() returns jsonb language sql security invoker set search_path='' as $$ select private.snapshot() $$;
create function public.cafe_action(p_action jsonb,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.mutate(p_action,p_request_id) $$;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.snapshot(), private.mutate(jsonb,uuid) to authenticated;
revoke all on function public.cafe_snapshot(), public.cafe_action(jsonb,uuid) from public,anon;
grant execute on function public.cafe_snapshot(), public.cafe_action(jsonb,uuid) to authenticated;

insert into private.cafe_state values(1,'{"tableCount":12,"products":[{"id":"cikolatali-pasta","name":"Çikolatalı Pasta","category":"Pastalar","price":18000,"icon":"cake","active":true},{"id":"frambuazli-pasta","name":"Frambuazlı Pasta","category":"Pastalar","price":17000,"icon":"berry","active":true},{"id":"san-sebastian","name":"San Sebastian","category":"Pastalar","price":19000,"icon":"cheesecake","active":true},{"id":"limonlu-kek","name":"Limonlu Kek","category":"Kekler","price":9500,"icon":"lemon","active":true},{"id":"havuc-kek","name":"Havuçlu Cevizli Kek","category":"Kekler","price":11000,"icon":"cake","active":true},{"id":"brownie","name":"Brownie","category":"Kekler","price":12500,"icon":"brownie","active":true},{"id":"tuzlu-kurabiye","name":"Tuzlu Kurabiye","category":"Kuru Pastalar","price":6500,"icon":"cookie","active":true},{"id":"bademli-kurabiye","name":"Bademli Kurabiye","category":"Kuru Pastalar","price":7500,"icon":"cookie","active":true},{"id":"cay","name":"Demleme Çay","category":"Çaylar","price":4000,"icon":"tea","active":true},{"id":"ada-cayi","name":"Ada Çayı","category":"Çaylar","price":7000,"icon":"herbal","active":true},{"id":"ihlamur","name":"Ihlamur","category":"Çaylar","price":7500,"icon":"herbal","active":true},{"id":"yesil-cay","name":"Yeşil Çay","category":"Çaylar","price":6500,"icon":"herbal","active":true},{"id":"turk-kahvesi","name":"Türk Kahvesi","category":"Kahveler","price":12000,"icon":"coffee","active":true},{"id":"latte","name":"Caffè Latte","category":"Kahveler","price":14000,"icon":"latte","active":true},{"id":"americano","name":"Americano","category":"Kahveler","price":11000,"icon":"coffee","active":true},{"id":"cappuccino","name":"Cappuccino","category":"Kahveler","price":14000,"icon":"latte","active":true},{"id":"pogaca-sade","name":"Sade Poğaça","category":"Poğaçalar","price":3500,"icon":"pastry","active":true},{"id":"pogaca-peynirli","name":"Peynirli Poğaça","category":"Poğaçalar","price":4500,"icon":"pastry","active":true},{"id":"pogaca-kasarli","name":"Kaşarlı Poğaça","category":"Poğaçalar","price":5000,"icon":"pastry","active":true},{"id":"pogaca-zeytinli","name":"Zeytinli Poğaça","category":"Poğaçalar","price":4500,"icon":"pastry","active":true},{"id":"pogaca-patatesli","name":"Patatesli Poğaça","category":"Poğaçalar","price":4500,"icon":"pastry","active":true},{"id":"pogaca-kiymali","name":"Kıymalı Poğaça","category":"Poğaçalar","price":6000,"icon":"pastry","active":true},{"id":"pogaca-dereotlu","name":"Dereotlu Peynirli Poğaça","category":"Poğaçalar","price":5000,"icon":"pastry","active":true},{"id":"simit","name":"Simit","category":"Simit ve Açma","price":3000,"icon":"simit","active":true},{"id":"simit-kasarli","name":"Kaşarlı Simit","category":"Simit ve Açma","price":6000,"icon":"simit","active":true},{"id":"acma-sade","name":"Sade Açma","category":"Simit ve Açma","price":4000,"icon":"pastry","active":true},{"id":"acma-zeytinli","name":"Zeytinli Açma","category":"Simit ve Açma","price":5000,"icon":"pastry","active":true},{"id":"acma-cikolatali","name":"Çikolatalı Açma","category":"Simit ve Açma","price":5500,"icon":"pastry","active":true},{"id":"borek-kiymali","name":"Kıymalı Börek (Porsiyon)","category":"Börekler","price":14000,"icon":"borek","active":true},{"id":"borek-patatesli","name":"Patatesli Börek (Porsiyon)","category":"Börekler","price":11000,"icon":"borek","active":true},{"id":"borek-peynirli","name":"Peynirli Börek (Porsiyon)","category":"Börekler","price":12000,"icon":"borek","active":true},{"id":"borek-ispanakli","name":"Ispanaklı Börek (Porsiyon)","category":"Börekler","price":12000,"icon":"borek","active":true},{"id":"borek-su","name":"Su Böreği (Porsiyon)","category":"Börekler","price":15000,"icon":"borek","active":true},{"id":"pizza-margherita","name":"Margherita Pizza","category":"Pizzalar","price":22000,"icon":"pizza","active":true},{"id":"pizza-karisik","name":"Karışık Pizza","category":"Pizzalar","price":28000,"icon":"pizza","active":true},{"id":"pizza-sucuklu","name":"Sucuklu Pizza","category":"Pizzalar","price":26000,"icon":"pizza","active":true},{"id":"pizza-vejetaryen","name":"Vejetaryen Pizza","category":"Pizzalar","price":24000,"icon":"pizza","active":true},{"id":"pizza-peynirli","name":"Peynirli Pizza","category":"Pizzalar","price":25000,"icon":"pizza","active":true},{"id":"kurabiye-susamli","name":"Susamlı Tuzlu Kurabiye","category":"Tuzlu Kurabiyeler","price":6500,"icon":"cookie-new","active":true},{"id":"kurabiye-corekotlu","name":"Çörek Otlu Kurabiye","category":"Tuzlu Kurabiyeler","price":6500,"icon":"cookie-new","active":true},{"id":"kurabiye-mahlepli","name":"Mahlepli Kurabiye","category":"Tuzlu Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-dereotlu","name":"Dereotlu Kurabiye","category":"Tuzlu Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-cikolata-parcacikli","name":"Çikolata Parçacıklı Kurabiye","category":"Tatlı Kurabiyeler","price":7500,"icon":"cookie-new","active":true},{"id":"kurabiye-un","name":"Un Kurabiyesi","category":"Tatlı Kurabiyeler","price":6500,"icon":"cookie-new","active":true},{"id":"kurabiye-kakaolu","name":"Kakaolu Kurabiye","category":"Tatlı Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-tarcinli","name":"Tarçınlı Kurabiye","category":"Tatlı Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-hindistan-cevizli","name":"Hindistan Cevizli Kurabiye","category":"Tatlı Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-findikli","name":"Fındıklı Kurabiye","category":"Tatlı Kurabiyeler","price":8000,"icon":"cookie-new","active":true},{"id":"baklava-fistikli","name":"Fıstıklı Baklava (Porsiyon)","category":"Baklavalar","price":22000,"icon":"baklava","active":true},{"id":"baklava-cevizli","name":"Cevizli Baklava (Porsiyon)","category":"Baklavalar","price":18000,"icon":"baklava","active":true},{"id":"baklava-soguk","name":"Soğuk Baklava (Porsiyon)","category":"Baklavalar","price":22000,"icon":"baklava","active":true},{"id":"baklava-sobiyet","name":"Şöbiyet (Porsiyon)","category":"Baklavalar","price":24000,"icon":"baklava","active":true},{"id":"baklava-fistik-sarma","name":"Fıstık Sarma (Porsiyon)","category":"Baklavalar","price":26000,"icon":"baklava","active":true},{"id":"baklava-havuc-dilim","name":"Havuç Dilim Baklava (Porsiyon)","category":"Baklavalar","price":25000,"icon":"baklava","active":true},{"id":"baklava-sutlu-nuriye","name":"Sütlü Nuriye (Porsiyon)","category":"Baklavalar","price":19000,"icon":"baklava","active":true},{"id":"espresso","name":"Espresso","category":"Kahveler","price":9000,"icon":"coffee","active":true},{"id":"duble-espresso","name":"Duble Espresso","category":"Kahveler","price":11000,"icon":"coffee","active":true},{"id":"ristretto","name":"Ristretto","category":"Kahveler","price":9000,"icon":"coffee","active":true},{"id":"lungo","name":"Lungo","category":"Kahveler","price":10000,"icon":"coffee","active":true},{"id":"filtre-kahve","name":"Filtre Kahve","category":"Kahveler","price":11000,"icon":"coffee","active":true},{"id":"flat-white","name":"Flat White","category":"Kahveler","price":14500,"icon":"latte","active":true},{"id":"cortado","name":"Cortado","category":"Kahveler","price":12500,"icon":"latte","active":true},{"id":"espresso-macchiato","name":"Espresso Macchiato","category":"Kahveler","price":11000,"icon":"latte","active":true},{"id":"latte-macchiato","name":"Latte Macchiato","category":"Kahveler","price":15000,"icon":"latte","active":true},{"id":"mocha","name":"Mocha","category":"Kahveler","price":15500,"icon":"latte","active":true},{"id":"beyaz-cikolatali-mocha","name":"Beyaz Çikolatalı Mocha","category":"Kahveler","price":16500,"icon":"latte","active":true},{"id":"karamel-macchiato","name":"Karamel Macchiato","category":"Kahveler","price":16500,"icon":"latte","active":true},{"id":"vanilyali-latte","name":"Vanilyalı Latte","category":"Kahveler","price":15500,"icon":"latte","active":true},{"id":"cikolatali-latte","name":"Çikolatalı Latte","category":"Kahveler","price":15500,"icon":"latte","active":true},{"id":"affogato","name":"Affogato","category":"Kahveler","price":16000,"icon":"coffee","active":true},{"id":"ice-americano","name":"Ice Americano","category":"Kahveler","price":12500,"icon":"iced-coffee","active":true},{"id":"ice-latte","name":"Ice Latte","category":"Kahveler","price":15500,"icon":"iced-coffee","active":true},{"id":"ice-mocha","name":"Ice Mocha","category":"Kahveler","price":16500,"icon":"iced-coffee","active":true},{"id":"cold-brew","name":"Cold Brew","category":"Kahveler","price":15000,"icon":"iced-coffee","active":true},{"id":"frappe","name":"Frappe","category":"Kahveler","price":15500,"icon":"iced-coffee","active":true},{"id":"dibek-kahvesi","name":"Dibek Kahvesi","category":"Kahveler","price":12500,"icon":"coffee","active":true},{"id":"menengic-kahvesi","name":"Menengiç Kahvesi","category":"Kahveler","price":12500,"icon":"coffee","active":true},{"id":"damla-sakizli-turk-kahvesi","name":"Damla Sakızlı Türk Kahvesi","category":"Kahveler","price":13500,"icon":"coffee","active":true},{"id":"sutlu-turk-kahvesi","name":"Sütlü Türk Kahvesi","category":"Kahveler","price":13000,"icon":"coffee","active":true},{"id":"kafeinsiz-americano","name":"Kafeinsiz Americano","category":"Kahveler","price":12000,"icon":"coffee","active":true},{"id":"kafeinsiz-latte","name":"Kafeinsiz Latte","category":"Kahveler","price":15000,"icon":"latte","active":true},{"id":"espresso-con-panna","name":"Espresso Con Panna","category":"Kahveler","price":11000,"icon":"coffee","active":true},{"id":"v60-kahve","name":"V60 Demleme Kahve","category":"Kahveler","price":15000,"icon":"coffee","active":true},{"id":"chemex-kahve","name":"Chemex Demleme Kahve","category":"Kahveler","price":16000,"icon":"coffee","active":true},{"id":"french-press","name":"French Press Kahve","category":"Kahveler","price":13000,"icon":"coffee","active":true},{"id":"ice-cappuccino","name":"Ice Cappuccino","category":"Kahveler","price":15500,"icon":"iced-coffee","active":true},{"id":"ice-karamelli-latte","name":"Ice Karamelli Latte","category":"Kahveler","price":16500,"icon":"iced-coffee","active":true},{"id":"su-330ml","name":"Şişe Su 330 ml","category":"Su ve İçecekler","price":2000,"icon":"water","active":true},{"id":"su-500ml","name":"Şişe Su 500 ml","category":"Su ve İçecekler","price":2500,"icon":"water","active":true},{"id":"su-1500ml","name":"Şişe Su 1,5 L","category":"Su ve İçecekler","price":5000,"icon":"water","active":true},{"id":"maden-suyu-sade","name":"Sade Maden Suyu","category":"Su ve İçecekler","price":3500,"icon":"water","active":true},{"id":"maden-suyu-limonlu","name":"Limonlu Maden Suyu","category":"Su ve İçecekler","price":4000,"icon":"drink","active":true},{"id":"maden-suyu-meyveli","name":"Meyveli Maden Suyu","category":"Su ve İçecekler","price":4000,"icon":"drink","active":true},{"id":"kola","name":"Kola 330 ml","category":"Su ve İçecekler","price":6500,"icon":"drink","active":true},{"id":"portakalli-gazoz","name":"Portakallı Gazoz 330 ml","category":"Su ve İçecekler","price":6500,"icon":"drink","active":true},{"id":"gazoz","name":"Gazoz 330 ml","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},{"id":"soguk-cay","name":"Soğuk Çay 330 ml","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},{"id":"limonata","name":"Limonata","category":"Su ve İçecekler","price":7500,"icon":"drink","active":true},{"id":"taze-portakal-suyu","name":"Taze Portakal Suyu","category":"Su ve İçecekler","price":10000,"icon":"drink","active":true},{"id":"visne-suyu","name":"Vişne Suyu","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},{"id":"seftali-suyu","name":"Şeftali Suyu","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},{"id":"ayran","name":"Ayran","category":"Su ve İçecekler","price":4000,"icon":"drink","active":true},{"id":"sicak-cikolata","name":"Sıcak Çikolata","category":"Su ve İçecekler","price":12000,"icon":"latte","active":true},{"id":"salep","name":"Salep","category":"Su ve İçecekler","price":12000,"icon":"latte","active":true},{"id":"sut","name":"Süt 200 ml","category":"Su ve İçecekler","price":4500,"icon":"drink","active":true}],"bills":[]}'::jsonb);
commit;
,'','g'));
  if length(x #>> '{}')>100 then raise exception 'Şirket adı en fazla 100 karakter olabilir.'; end if;
  s=jsonb_set(s,'{companyName}',x);
 elsif typ='set_member' then
  member_id=(a->'member'->>'id')::uuid;member_role=a->'member'->>'role';
  if coalesce(member_role,'') not in ('manager','cashier','waiter') or length(trim(coalesce(a->'member'->>'name',''))) not between 1 and 80 then raise exception 'Personel bilgileri geçersiz.';end if;
  if exists(select 1 from private.staff where id=member_id and role='manager') and (member_role<>'manager' or coalesce((a->>'remove')::boolean,false)) and (select count(*) from private.staff where role='manager')=1 then raise exception 'Son yönetici kaldırılamaz.';end if;
  if coalesce((a->>'remove')::boolean,false) then update private.staff set is_active=false where id=member_id;
  else insert into private.staff(id,name,role,is_active) values(member_id,trim(a->'member'->>'name'),member_role,true) on conflict(id) do update set name=excluded.name, role=excluded.role, is_active=true;end if;
 else raise exception 'Geçersiz işlem.';
 end if;
 update private.cafe_state set data=s where id=1;
 insert into private.requests(id,actor,action) values(request_id,person.id,a);
 return private.snapshot();
end $;

create function public.cafe_snapshot() returns jsonb language sql security invoker set search_path='' as $$ select private.snapshot() $$;
create function public.cafe_action(p_action jsonb,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.mutate(p_action,p_request_id) $$;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.snapshot(), private.mutate(jsonb,uuid) to authenticated;
revoke all on function public.cafe_snapshot(), public.cafe_action(jsonb,uuid) from public,anon;
grant execute on function public.cafe_snapshot(), public.cafe_action(jsonb,uuid) to authenticated;

insert into private.cafe_state values(1,'{"tableCount":12,"products":[{"id":"cikolatali-pasta","name":"Çikolatalı Pasta","category":"Pastalar","price":18000,"icon":"cake","active":true},{"id":"frambuazli-pasta","name":"Frambuazlı Pasta","category":"Pastalar","price":17000,"icon":"berry","active":true},{"id":"san-sebastian","name":"San Sebastian","category":"Pastalar","price":19000,"icon":"cheesecake","active":true},{"id":"limonlu-kek","name":"Limonlu Kek","category":"Kekler","price":9500,"icon":"lemon","active":true},{"id":"havuc-kek","name":"Havuçlu Cevizli Kek","category":"Kekler","price":11000,"icon":"cake","active":true},{"id":"brownie","name":"Brownie","category":"Kekler","price":12500,"icon":"brownie","active":true},{"id":"tuzlu-kurabiye","name":"Tuzlu Kurabiye","category":"Kuru Pastalar","price":6500,"icon":"cookie","active":true},{"id":"bademli-kurabiye","name":"Bademli Kurabiye","category":"Kuru Pastalar","price":7500,"icon":"cookie","active":true},{"id":"cay","name":"Demleme Çay","category":"Çaylar","price":4000,"icon":"tea","active":true},{"id":"ada-cayi","name":"Ada Çayı","category":"Çaylar","price":7000,"icon":"herbal","active":true},{"id":"ihlamur","name":"Ihlamur","category":"Çaylar","price":7500,"icon":"herbal","active":true},{"id":"yesil-cay","name":"Yeşil Çay","category":"Çaylar","price":6500,"icon":"herbal","active":true},{"id":"turk-kahvesi","name":"Türk Kahvesi","category":"Kahveler","price":12000,"icon":"coffee","active":true},{"id":"latte","name":"Caffè Latte","category":"Kahveler","price":14000,"icon":"latte","active":true},{"id":"americano","name":"Americano","category":"Kahveler","price":11000,"icon":"coffee","active":true},{"id":"cappuccino","name":"Cappuccino","category":"Kahveler","price":14000,"icon":"latte","active":true},{"id":"pogaca-sade","name":"Sade Poğaça","category":"Poğaçalar","price":3500,"icon":"pastry","active":true},{"id":"pogaca-peynirli","name":"Peynirli Poğaça","category":"Poğaçalar","price":4500,"icon":"pastry","active":true},{"id":"pogaca-kasarli","name":"Kaşarlı Poğaça","category":"Poğaçalar","price":5000,"icon":"pastry","active":true},{"id":"pogaca-zeytinli","name":"Zeytinli Poğaça","category":"Poğaçalar","price":4500,"icon":"pastry","active":true},{"id":"pogaca-patatesli","name":"Patatesli Poğaça","category":"Poğaçalar","price":4500,"icon":"pastry","active":true},{"id":"pogaca-kiymali","name":"Kıymalı Poğaça","category":"Poğaçalar","price":6000,"icon":"pastry","active":true},{"id":"pogaca-dereotlu","name":"Dereotlu Peynirli Poğaça","category":"Poğaçalar","price":5000,"icon":"pastry","active":true},{"id":"simit","name":"Simit","category":"Simit ve Açma","price":3000,"icon":"simit","active":true},{"id":"simit-kasarli","name":"Kaşarlı Simit","category":"Simit ve Açma","price":6000,"icon":"simit","active":true},{"id":"acma-sade","name":"Sade Açma","category":"Simit ve Açma","price":4000,"icon":"pastry","active":true},{"id":"acma-zeytinli","name":"Zeytinli Açma","category":"Simit ve Açma","price":5000,"icon":"pastry","active":true},{"id":"acma-cikolatali","name":"Çikolatalı Açma","category":"Simit ve Açma","price":5500,"icon":"pastry","active":true},{"id":"borek-kiymali","name":"Kıymalı Börek (Porsiyon)","category":"Börekler","price":14000,"icon":"borek","active":true},{"id":"borek-patatesli","name":"Patatesli Börek (Porsiyon)","category":"Börekler","price":11000,"icon":"borek","active":true},{"id":"borek-peynirli","name":"Peynirli Börek (Porsiyon)","category":"Börekler","price":12000,"icon":"borek","active":true},{"id":"borek-ispanakli","name":"Ispanaklı Börek (Porsiyon)","category":"Börekler","price":12000,"icon":"borek","active":true},{"id":"borek-su","name":"Su Böreği (Porsiyon)","category":"Börekler","price":15000,"icon":"borek","active":true},{"id":"pizza-margherita","name":"Margherita Pizza","category":"Pizzalar","price":22000,"icon":"pizza","active":true},{"id":"pizza-karisik","name":"Karışık Pizza","category":"Pizzalar","price":28000,"icon":"pizza","active":true},{"id":"pizza-sucuklu","name":"Sucuklu Pizza","category":"Pizzalar","price":26000,"icon":"pizza","active":true},{"id":"pizza-vejetaryen","name":"Vejetaryen Pizza","category":"Pizzalar","price":24000,"icon":"pizza","active":true},{"id":"pizza-peynirli","name":"Peynirli Pizza","category":"Pizzalar","price":25000,"icon":"pizza","active":true},{"id":"kurabiye-susamli","name":"Susamlı Tuzlu Kurabiye","category":"Tuzlu Kurabiyeler","price":6500,"icon":"cookie-new","active":true},{"id":"kurabiye-corekotlu","name":"Çörek Otlu Kurabiye","category":"Tuzlu Kurabiyeler","price":6500,"icon":"cookie-new","active":true},{"id":"kurabiye-mahlepli","name":"Mahlepli Kurabiye","category":"Tuzlu Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-dereotlu","name":"Dereotlu Kurabiye","category":"Tuzlu Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-cikolata-parcacikli","name":"Çikolata Parçacıklı Kurabiye","category":"Tatlı Kurabiyeler","price":7500,"icon":"cookie-new","active":true},{"id":"kurabiye-un","name":"Un Kurabiyesi","category":"Tatlı Kurabiyeler","price":6500,"icon":"cookie-new","active":true},{"id":"kurabiye-kakaolu","name":"Kakaolu Kurabiye","category":"Tatlı Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-tarcinli","name":"Tarçınlı Kurabiye","category":"Tatlı Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-hindistan-cevizli","name":"Hindistan Cevizli Kurabiye","category":"Tatlı Kurabiyeler","price":7000,"icon":"cookie-new","active":true},{"id":"kurabiye-findikli","name":"Fındıklı Kurabiye","category":"Tatlı Kurabiyeler","price":8000,"icon":"cookie-new","active":true},{"id":"baklava-fistikli","name":"Fıstıklı Baklava (Porsiyon)","category":"Baklavalar","price":22000,"icon":"baklava","active":true},{"id":"baklava-cevizli","name":"Cevizli Baklava (Porsiyon)","category":"Baklavalar","price":18000,"icon":"baklava","active":true},{"id":"baklava-soguk","name":"Soğuk Baklava (Porsiyon)","category":"Baklavalar","price":22000,"icon":"baklava","active":true},{"id":"baklava-sobiyet","name":"Şöbiyet (Porsiyon)","category":"Baklavalar","price":24000,"icon":"baklava","active":true},{"id":"baklava-fistik-sarma","name":"Fıstık Sarma (Porsiyon)","category":"Baklavalar","price":26000,"icon":"baklava","active":true},{"id":"baklava-havuc-dilim","name":"Havuç Dilim Baklava (Porsiyon)","category":"Baklavalar","price":25000,"icon":"baklava","active":true},{"id":"baklava-sutlu-nuriye","name":"Sütlü Nuriye (Porsiyon)","category":"Baklavalar","price":19000,"icon":"baklava","active":true},{"id":"espresso","name":"Espresso","category":"Kahveler","price":9000,"icon":"coffee","active":true},{"id":"duble-espresso","name":"Duble Espresso","category":"Kahveler","price":11000,"icon":"coffee","active":true},{"id":"ristretto","name":"Ristretto","category":"Kahveler","price":9000,"icon":"coffee","active":true},{"id":"lungo","name":"Lungo","category":"Kahveler","price":10000,"icon":"coffee","active":true},{"id":"filtre-kahve","name":"Filtre Kahve","category":"Kahveler","price":11000,"icon":"coffee","active":true},{"id":"flat-white","name":"Flat White","category":"Kahveler","price":14500,"icon":"latte","active":true},{"id":"cortado","name":"Cortado","category":"Kahveler","price":12500,"icon":"latte","active":true},{"id":"espresso-macchiato","name":"Espresso Macchiato","category":"Kahveler","price":11000,"icon":"latte","active":true},{"id":"latte-macchiato","name":"Latte Macchiato","category":"Kahveler","price":15000,"icon":"latte","active":true},{"id":"mocha","name":"Mocha","category":"Kahveler","price":15500,"icon":"latte","active":true},{"id":"beyaz-cikolatali-mocha","name":"Beyaz Çikolatalı Mocha","category":"Kahveler","price":16500,"icon":"latte","active":true},{"id":"karamel-macchiato","name":"Karamel Macchiato","category":"Kahveler","price":16500,"icon":"latte","active":true},{"id":"vanilyali-latte","name":"Vanilyalı Latte","category":"Kahveler","price":15500,"icon":"latte","active":true},{"id":"cikolatali-latte","name":"Çikolatalı Latte","category":"Kahveler","price":15500,"icon":"latte","active":true},{"id":"affogato","name":"Affogato","category":"Kahveler","price":16000,"icon":"coffee","active":true},{"id":"ice-americano","name":"Ice Americano","category":"Kahveler","price":12500,"icon":"iced-coffee","active":true},{"id":"ice-latte","name":"Ice Latte","category":"Kahveler","price":15500,"icon":"iced-coffee","active":true},{"id":"ice-mocha","name":"Ice Mocha","category":"Kahveler","price":16500,"icon":"iced-coffee","active":true},{"id":"cold-brew","name":"Cold Brew","category":"Kahveler","price":15000,"icon":"iced-coffee","active":true},{"id":"frappe","name":"Frappe","category":"Kahveler","price":15500,"icon":"iced-coffee","active":true},{"id":"dibek-kahvesi","name":"Dibek Kahvesi","category":"Kahveler","price":12500,"icon":"coffee","active":true},{"id":"menengic-kahvesi","name":"Menengiç Kahvesi","category":"Kahveler","price":12500,"icon":"coffee","active":true},{"id":"damla-sakizli-turk-kahvesi","name":"Damla Sakızlı Türk Kahvesi","category":"Kahveler","price":13500,"icon":"coffee","active":true},{"id":"sutlu-turk-kahvesi","name":"Sütlü Türk Kahvesi","category":"Kahveler","price":13000,"icon":"coffee","active":true},{"id":"kafeinsiz-americano","name":"Kafeinsiz Americano","category":"Kahveler","price":12000,"icon":"coffee","active":true},{"id":"kafeinsiz-latte","name":"Kafeinsiz Latte","category":"Kahveler","price":15000,"icon":"latte","active":true},{"id":"espresso-con-panna","name":"Espresso Con Panna","category":"Kahveler","price":11000,"icon":"coffee","active":true},{"id":"v60-kahve","name":"V60 Demleme Kahve","category":"Kahveler","price":15000,"icon":"coffee","active":true},{"id":"chemex-kahve","name":"Chemex Demleme Kahve","category":"Kahveler","price":16000,"icon":"coffee","active":true},{"id":"french-press","name":"French Press Kahve","category":"Kahveler","price":13000,"icon":"coffee","active":true},{"id":"ice-cappuccino","name":"Ice Cappuccino","category":"Kahveler","price":15500,"icon":"iced-coffee","active":true},{"id":"ice-karamelli-latte","name":"Ice Karamelli Latte","category":"Kahveler","price":16500,"icon":"iced-coffee","active":true},{"id":"su-330ml","name":"Şişe Su 330 ml","category":"Su ve İçecekler","price":2000,"icon":"water","active":true},{"id":"su-500ml","name":"Şişe Su 500 ml","category":"Su ve İçecekler","price":2500,"icon":"water","active":true},{"id":"su-1500ml","name":"Şişe Su 1,5 L","category":"Su ve İçecekler","price":5000,"icon":"water","active":true},{"id":"maden-suyu-sade","name":"Sade Maden Suyu","category":"Su ve İçecekler","price":3500,"icon":"water","active":true},{"id":"maden-suyu-limonlu","name":"Limonlu Maden Suyu","category":"Su ve İçecekler","price":4000,"icon":"drink","active":true},{"id":"maden-suyu-meyveli","name":"Meyveli Maden Suyu","category":"Su ve İçecekler","price":4000,"icon":"drink","active":true},{"id":"kola","name":"Kola 330 ml","category":"Su ve İçecekler","price":6500,"icon":"drink","active":true},{"id":"portakalli-gazoz","name":"Portakallı Gazoz 330 ml","category":"Su ve İçecekler","price":6500,"icon":"drink","active":true},{"id":"gazoz","name":"Gazoz 330 ml","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},{"id":"soguk-cay","name":"Soğuk Çay 330 ml","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},{"id":"limonata","name":"Limonata","category":"Su ve İçecekler","price":7500,"icon":"drink","active":true},{"id":"taze-portakal-suyu","name":"Taze Portakal Suyu","category":"Su ve İçecekler","price":10000,"icon":"drink","active":true},{"id":"visne-suyu","name":"Vişne Suyu","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},{"id":"seftali-suyu","name":"Şeftali Suyu","category":"Su ve İçecekler","price":6000,"icon":"drink","active":true},{"id":"ayran","name":"Ayran","category":"Su ve İçecekler","price":4000,"icon":"drink","active":true},{"id":"sicak-cikolata","name":"Sıcak Çikolata","category":"Su ve İçecekler","price":12000,"icon":"latte","active":true},{"id":"salep","name":"Salep","category":"Su ve İçecekler","price":12000,"icon":"latte","active":true},{"id":"sut","name":"Süt 200 ml","category":"Su ve İçecekler","price":4500,"icon":"drink","active":true}],"bills":[]}'::jsonb);
commit;
