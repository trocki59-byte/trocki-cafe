-- Troçki-Cafe / Yeni Supabase projesinde SQL Editor üzerinden bir kez çalıştırın.
-- Tek kafe. Ana kayıt FOR UPDATE ile kilitlenir: sipariş ve ödeme atomiktir.
begin;
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
create table private.staff (
 id uuid primary key references auth.users(id) on delete cascade,
 name text not null check(length(name) between 1 and 80),
 role text not null check(role in ('manager','cashier','waiter'))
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
 if person.id is null then raise exception 'Personel yetkiniz bulunamadı. Yöneticiye başvurun.'; end if;
 select data into s from private.cafe_state where id=1;
 if person.role='waiter' then
  s=jsonb_set(s,'{bills}',coalesce((select jsonb_agg(b) from jsonb_array_elements(s->'bills') b where b->>'closedAt' is null),'[]'));
 end if;
 if person.role='manager' then select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'role',role) order by name),'[]') into members from private.staff;end if;
 return s || jsonb_build_object('staff',jsonb_build_object('id',person.id,'name',person.name,'role',person.role),'members',members);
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
 if person.id is null then raise exception 'Personel yetkiniz bulunamadı.' using errcode='42501'; end if;
 if request_id is null or a is null or typ is null then raise exception 'İşlem eksik.'; end if;
 -- One lock serializes all state-changing transactions.
 if typ in ('save_product','set_tables','set_member','set_company_name') and person.role<>'manager' then raise exception 'Bu işlem için yönetici yetkisi gerekiyor.' using errcode='42501';end if;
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
   new_items=new_items||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'productId',p->>'id','name',p->>'name','price',p->'price','qty',x->'qty','note',trim(coalesce(x->>'note','')),'createdBy',person.id));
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
   b=jsonb_set(b,array['items',idx::text,'qty'],to_jsonb(qty));
   if total_amount=paid_amount then b=jsonb_set(b,'{closedAt}',to_jsonb(stamp));end if;
  end if;
  s=jsonb_set(s,array['bills',bidx::text],b);
 elsif typ='save_product' then
  p=a->'product';
  if coalesce(p->>'id','') !~ '^[a-zA-Z0-9_-]{1,100}$' or length(trim(coalesce(p->>'name',''))) not between 1 and 80 or coalesce(p->>'category','') not in ('Pastalar','Kekler','Kuru Pastalar','Çaylar','Kahveler') or not private.valid_int(p->'price',1,10000000) or jsonb_typeof(p->'active') is distinct from 'boolean' then raise exception 'Ürün bilgilerini kontrol edin.';end if;
  p=jsonb_build_object('id',p->>'id','name',trim(p->>'name'),'category',p->>'category','price',p->'price','active',p->'active','icon',left(coalesce(p->>'icon','coffee'),30));
  select (ordinality-1)::int into pidx from jsonb_array_elements(s->'products') with ordinality where value->>'id'=p->>'id';
  if pidx is null then s=jsonb_set(s,'{products}',(s->'products')||jsonb_build_array(p));else s=jsonb_set(s,array['products',pidx::text],p);end if;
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
  if coalesce((a->>'remove')::boolean,false) then delete from private.staff where id=member_id;
  else insert into private.staff(id,name,role) values(member_id,trim(a->'member'->>'name'),member_role) on conflict(id) do update set name=excluded.name, role=excluded.role;end if;
 else raise exception 'Geçersiz işlem.';
 end if;
 update private.cafe_state set data=s where id=1;
 insert into private.requests(id,actor,action) values(request_id,person.id,a);
 return private.snapshot();
end $$;

create function public.cafe_snapshot() returns jsonb language sql security invoker set search_path='' as $$ select private.snapshot() $$;
create function public.cafe_action(p_action jsonb,p_request_id uuid) returns jsonb language sql security invoker set search_path='' as $$ select private.mutate(p_action,p_request_id) $$;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.snapshot(), private.mutate(jsonb,uuid) to authenticated;
revoke all on function public.cafe_snapshot(), public.cafe_action(jsonb,uuid) from public,anon;
grant execute on function public.cafe_snapshot(), public.cafe_action(jsonb,uuid) to authenticated;

insert into private.cafe_state values(1,'{"tableCount":12,"products":[{"id":"cikolatali-pasta","name":"Çikolatalı Pasta","category":"Pastalar","price":18000,"icon":"cake","active":true},{"id":"frambuazli-pasta","name":"Frambuazlı Pasta","category":"Pastalar","price":17000,"icon":"berry","active":true},{"id":"san-sebastian","name":"San Sebastian","category":"Pastalar","price":19000,"icon":"cheesecake","active":true},{"id":"limonlu-kek","name":"Limonlu Kek","category":"Kekler","price":9500,"icon":"lemon","active":true},{"id":"havuc-kek","name":"Havuçlu Cevizli Kek","category":"Kekler","price":11000,"icon":"cake","active":true},{"id":"brownie","name":"Brownie","category":"Kekler","price":12500,"icon":"brownie","active":true},{"id":"tuzlu-kurabiye","name":"Tuzlu Kurabiye","category":"Kuru Pastalar","price":6500,"icon":"cookie","active":true},{"id":"bademli-kurabiye","name":"Bademli Kurabiye","category":"Kuru Pastalar","price":7500,"icon":"cookie","active":true},{"id":"cay","name":"Demleme Çay","category":"Çaylar","price":4000,"icon":"tea","active":true},{"id":"ada-cayi","name":"Ada Çayı","category":"Çaylar","price":7000,"icon":"herbal","active":true},{"id":"ihlamur","name":"Ihlamur","category":"Çaylar","price":7500,"icon":"herbal","active":true},{"id":"yesil-cay","name":"Yeşil Çay","category":"Çaylar","price":6500,"icon":"herbal","active":true},{"id":"turk-kahvesi","name":"Türk Kahvesi","category":"Kahveler","price":12000,"icon":"coffee","active":true},{"id":"latte","name":"Caffè Latte","category":"Kahveler","price":14000,"icon":"latte","active":true},{"id":"americano","name":"Americano","category":"Kahveler","price":11000,"icon":"coffee","active":true},{"id":"cappuccino","name":"Cappuccino","category":"Kahveler","price":14000,"icon":"latte","active":true}],"bills":[]}'::jsonb);
commit;
