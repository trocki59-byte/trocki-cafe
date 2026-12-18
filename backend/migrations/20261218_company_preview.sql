-- Additive preview schema. No reads or writes of the legacy cafe's records.
begin;
create schema if not exists private;
create table private.cafe2_state(tenant uuid primary key default gen_random_uuid(), data jsonb not null);
create table private.cafe2_staff(
 tenant uuid not null references private.cafe2_state(tenant) on delete cascade,
 id uuid not null default gen_random_uuid(), name text not null check(char_length(btrim(name)) between 2 and 80),
 role text not null check(role in ('manager','cashier','waiter')), is_active boolean not null default true,
 primary key (tenant,id));
create table private.cafe2_devices(
 digest text primary key, tenant uuid not null, member uuid not null, created_at timestamptz not null default now(),
 foreign key(tenant,member) references private.cafe2_staff(tenant,id) on delete cascade);
create table private.cafe2_invites(
 digest text primary key, tenant uuid not null, member uuid not null, expires_at timestamptz not null,
 foreign key(tenant,member) references private.cafe2_staff(tenant,id) on delete cascade);
create table private.cafe2_licenses(digest text primary key, expires_at timestamptz not null, redeemed_at timestamptz);
create table private.cafe2_requests(
 tenant uuid not null references private.cafe2_state(tenant) on delete cascade, id uuid not null,
 actor uuid not null, action jsonb not null, at timestamptz not null default now(), primary key(tenant,id));
alter table private.cafe2_state enable row level security;
alter table private.cafe2_staff enable row level security;
alter table private.cafe2_devices enable row level security;
alter table private.cafe2_invites enable row level security;
alter table private.cafe2_licenses enable row level security;
alter table private.cafe2_requests enable row level security;
revoke all on private.cafe2_state,private.cafe2_staff,private.cafe2_devices,private.cafe2_invites,private.cafe2_licenses,private.cafe2_requests from public,anon,authenticated;

create function private.cafe2_hash(v text) returns text language sql immutable strict set search_path='' as
$$ select encode(sha256(convert_to(v,'UTF8')),'hex') $$;
create function private.cafe2_key() returns text language sql volatile set search_path='' as
$$ select replace(gen_random_uuid()::text || gen_random_uuid()::text,'-','') $$;
create function private.cafe2_actor(p_token text) returns private.cafe2_staff language plpgsql stable security definer set search_path='' as $$
declare p private.cafe2_staff;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'Bu cihaz bağlı değil.' using errcode='42501';end if;
 select s.* into p from private.cafe2_staff s join private.cafe2_devices d on d.tenant=s.tenant and d.member=s.id
 where d.digest=private.cafe2_hash(p_token) and s.is_active;
 if p.id is null then raise exception 'Cihazın bağlantısı yok; yöneticiden yeni kod alın.' using errcode='42501';end if;
 return p;
end $$;

create function private.cafe2_company_info(v jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare n text:=btrim(coalesce(v->>'name','')); addr text:=btrim(coalesce(v->>'address',''));
begin
 if char_length(n) not between 2 and 100 or char_length(addr) not between 3 and 400 or
    length(coalesce(v->>'phone',''))>40 or length(coalesce(v->>'email',''))>160 or
    length(coalesce(v->>'taxOffice',''))>100 or length(coalesce(v->>'taxNumber',''))>32 then
  raise exception 'Şirket adı ve adresi gerekli; diğer bilgilerin uzunluğunu kontrol edin.' using errcode='22023';
 end if;
 return jsonb_build_object('name',n,'address',addr,'phone',btrim(coalesce(v->>'phone','')),'email',btrim(coalesce(v->>'email','')),'taxOffice',btrim(coalesce(v->>'taxOffice','')),'taxNumber',btrim(coalesce(v->>'taxNumber','')));
end $$;

create function public.cafe2_setup(p_license text,p_info jsonb,p_manager text,p_staff jsonb default '[]'::jsonb) returns text
language plpgsql security definer set search_path='' as $$
declare t uuid; m uuid; k text; item jsonb; info jsonb;
begin
 if p_license is null or p_license !~ '^[0-9a-f]{64}$' then raise exception 'Kurulum kodu geçersiz.' using errcode='22023';end if;
 info=private.cafe2_company_info(p_info);
 if char_length(btrim(coalesce(p_manager,''))) not between 2 and 80 then raise exception 'Yönetici ad soyadı gerekli.' using errcode='22023';end if;
 if jsonb_typeof(p_staff) is distinct from 'array' then raise exception 'Personel listesi geçersiz.' using errcode='22023';end if;
 if jsonb_array_length(p_staff)>50 then raise exception 'İlk kurulumda en fazla 50 personel ekleyin.' using errcode='22023';end if;
 update private.cafe2_licenses set redeemed_at=now() where digest=private.cafe2_hash(p_license) and redeemed_at is null and expires_at>now();
 if not found then raise exception 'Kurulum kodu kullanılmış veya süresi dolmuş.' using errcode='22023';end if;
 insert into private.cafe2_state(data) values(jsonb_build_object('companyName',info->>'name','companyInfo',info,'tableCount',12,'products','[]'::jsonb,'bills','[]'::jsonb)) returning tenant into t;
 insert into private.cafe2_staff(tenant,name,role) values(t,btrim(p_manager),'manager') returning id into m;
 for item in select value from jsonb_array_elements(p_staff) loop
  if coalesce(item->>'role','') not in ('cashier','waiter') or char_length(btrim(coalesce(item->>'name',''))) not between 2 and 80 then
   raise exception 'Personelin ad soyadı ve pozisyonu gerekli.' using errcode='22023';
  end if;
  insert into private.cafe2_staff(tenant,name,role) values(t,btrim(item->>'name'),item->>'role');
 end loop;
 k=private.cafe2_key();
 insert into private.cafe2_devices(digest,tenant,member) values(private.cafe2_hash(k),t,m);
 return k;
end $$;

create function public.cafe2_invite(p_token text,p_member uuid) returns text
language plpgsql security definer set search_path='' as $$
declare p private.cafe2_staff; k text;
begin
 p=private.cafe2_actor(p_token);
 if p.role<>'manager' then raise exception 'Cihazları yalnız yönetici bağlar.' using errcode='42501';end if;
 if not exists(select 1 from private.cafe2_staff s where s.tenant=p.tenant and s.id=p_member and s.is_active) then raise exception 'Personel bulunamadı.' using errcode='22023';end if;
 k=private.cafe2_key();
 insert into private.cafe2_invites(digest,tenant,member,expires_at) values(private.cafe2_hash(k),p.tenant,p_member,now()+interval '30 minutes');
 return k;
end $$;

create function public.cafe2_join(p_code text) returns text
language plpgsql security definer set search_path='' as $$
declare t uuid; m uuid; k text;
begin
 if p_code is null or p_code !~ '^[0-9a-f]{64}$' then raise exception 'Cihaz kodu geçersiz.' using errcode='22023';end if;
 delete from private.cafe2_invites i using private.cafe2_staff s
 where i.tenant=s.tenant and i.member=s.id and s.is_active and i.digest=private.cafe2_hash(p_code) and i.expires_at>now()
 returning i.tenant,i.member into t,m;
 if m is null then raise exception 'Cihaz kodu kullanılmış veya süresi dolmuş.' using errcode='22023';end if;
 k=private.cafe2_key();insert into private.cafe2_devices(digest,tenant,member) values(private.cafe2_hash(k),t,m);
 return k;
end $$;

create function public.cafe2_leave(p_token text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_token ~ '^[0-9a-f]{64}$' then delete from private.cafe2_devices where digest=private.cafe2_hash(p_token);end if;
end $$;

create function public.cafe2_snapshot(p_token text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p private.cafe2_staff; s jsonb; ms jsonb:='[]'::jsonb;
begin
 p=private.cafe2_actor(p_token);
 select data into s from private.cafe2_state where tenant=p.tenant;
 if p.role='waiter' then
  s=jsonb_set(s-'companyInfo','{bills}',coalesce((select jsonb_agg(b) from jsonb_array_elements(s->'bills') b where b->>'closedAt' is null),'[]'::jsonb));
 end if;
 if p.role='manager' then
  select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'name',u.name,'role',u.role,'active',u.is_active) order by u.name,u.id),'[]') into ms
  from private.cafe2_staff u where u.tenant=p.tenant;
 end if;
 return s || jsonb_build_object('staff',jsonb_build_object('id',p.id,'name',p.name,'role',p.role),'members',ms);
end $$;
create function private.cafe2_stock_delta(s jsonb, product_id text, delta integer) returns jsonb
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


create function public.cafe2_action(p_token text, a jsonb, request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 person private.cafe2_staff; s jsonb; old_request private.cafe2_requests; typ text:=a->>'type';
 b jsonb; bidx integer; i jsonb; idx integer; p jsonb; pidx integer; x jsonb; new_items jsonb:='[]';
 amount bigint; qty integer; total_amount bigint; paid_amount bigint; stamp text:=to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
 member_id uuid; member_role text;
begin
 -- Read authorization under the same lock as all staff changes.
 person=private.cafe2_actor(p_token);
 select data into s from private.cafe2_state where tenant=person.tenant for update;
 person=private.cafe2_actor(p_token);
 if person.id is null or not person.is_active then raise exception 'Personel yetkiniz bulunamadı.' using errcode='42501'; end if;
 if request_id is null or a is null or typ is null then raise exception 'İşlem eksik.'; end if;
 -- One lock serializes all state-changing transactions.
 if typ in ('save_product','set_stock','set_tables','set_member','set_company_name','set_company_details') and person.role<>'manager' then raise exception 'Bu işlem için yönetici yetkisi gerekiyor.' using errcode='42501';end if;
 if typ='pay' and person.role='waiter' then raise exception 'Ödeme alma yetkiniz yok.' using errcode='42501';end if;
 select * into old_request from private.cafe2_requests where tenant=person.tenant and id=request_id;
 if found then
  if old_request.actor<>person.id or old_request.action<>a then raise exception 'İşlem kimliği başka işlemde kullanıldı.';end if;
  return public.cafe2_snapshot(p_token);
 end if;
 if typ='add_order' then
  if not private.valid_int(a->'table',1,(s->>'tableCount')::int) or jsonb_typeof(a->'items') is distinct from 'array' then raise exception 'Masa veya sipariş geçersiz.';end if;
  if jsonb_array_length(a->'items') not between 1 and 100 then raise exception 'Sipariş boş veya çok büyük.';end if;
  for x in select value from jsonb_array_elements(a->'items') loop
   select value into p from jsonb_array_elements(s->'products') where value->>'id'=x->>'productId' and (value->>'active')::boolean;
   if p is null or not private.valid_int(x->'qty',1,99) or length(coalesce(x->>'note',''))>300 then raise exception 'Ürün, adet veya not geçersiz.';end if;
   s=private.cafe2_stock_delta(s,p->>'id',-(x->>'qty')::int);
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
   s=private.cafe2_stock_delta(s,i->>'productId',(i->>'qty')::int-qty);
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
 elsif typ='set_company_details' then
  if jsonb_typeof(a->'info') is distinct from 'object' then raise exception 'Şirket bilgileri geçersiz.'; end if;
  x=private.cafe2_company_info(a->'info');
  s=jsonb_set(jsonb_set(s,'{companyName}',to_jsonb(x->>'name')),'{companyInfo}',x);
 elsif typ='set_member' then
  member_id=(a->'member'->>'id')::uuid;member_role=a->'member'->>'role';
  if coalesce(member_role,'') not in ('manager','cashier','waiter') or length(trim(coalesce(a->'member'->>'name',''))) not between 1 and 80 then raise exception 'Personel bilgileri geçersiz.';end if;
  if exists(select 1 from private.cafe2_staff where tenant=person.tenant and id=member_id and role='manager' and is_active) and (member_role<>'manager' or coalesce((a->>'remove')::boolean,false)) and (select count(*) from private.cafe2_staff where tenant=person.tenant and role='manager' and is_active)=1 then raise exception 'Son yönetici kaldırılamaz.';end if;
  if coalesce((a->>'remove')::boolean,false) then update private.cafe2_staff set is_active=false where tenant=person.tenant and id=member_id;
  else insert into private.cafe2_staff(tenant,id,name,role,is_active) values(person.tenant,member_id,trim(a->'member'->>'name'),member_role,true) on conflict(tenant,id) do update set name=excluded.name, role=excluded.role, is_active=true;end if;
 else raise exception 'Geçersiz işlem.';
 end if;
 update private.cafe2_state set data=s where tenant=person.tenant;
 insert into private.cafe2_requests(tenant,id,actor,action) values(person.tenant,request_id,person.id,a);
 return public.cafe2_snapshot(p_token);
end $$;


revoke all on function private.cafe2_hash(text),private.cafe2_key(),private.cafe2_actor(text),private.cafe2_company_info(jsonb),private.cafe2_stock_delta(jsonb,text,integer) from public,anon,authenticated;
revoke all on function public.cafe2_setup(text,jsonb,text,jsonb),public.cafe2_invite(text,uuid),public.cafe2_join(text),public.cafe2_leave(text),public.cafe2_snapshot(text),public.cafe2_action(text,jsonb,uuid) from public;
grant execute on function public.cafe2_setup(text,jsonb,text,jsonb),public.cafe2_invite(text,uuid),public.cafe2_join(text),public.cafe2_leave(text),public.cafe2_snapshot(text),public.cafe2_action(text,jsonb,uuid) to anon,authenticated;
commit;
