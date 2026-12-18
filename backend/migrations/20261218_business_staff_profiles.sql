-- Contact details are private to the manager of the matching business.
begin;
create table private.cafe2_staff_profiles (
 tenant uuid not null,
 member uuid not null,
 address text not null default '' check (char_length(address)<=400),
 phone text not null default '' check (char_length(phone)<=40),
 email text not null default '' check (char_length(email)<=160),
 photo text not null default '' check (char_length(photo)<=175023),
 primary key (tenant,member),
 foreign key(tenant,member) references private.cafe2_staff(tenant,id) on delete cascade
);
alter table private.cafe2_staff_profiles enable row level security;
revoke all on private.cafe2_staff_profiles from public,anon,authenticated;

create function private.cafe2_write_profile(t uuid,m uuid,p jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare a text:=btrim(coalesce(p->>'address','')); n text:=btrim(coalesce(p->>'phone',''));
 em text:=btrim(coalesce(p->>'email','')); img text:=coalesce(p->>'photo',''); pic bytea;
begin
 if jsonb_typeof(p) is distinct from 'object' or char_length(a)>400 or char_length(n)>40 or char_length(em)>160 or (em<>'' and em !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
  raise exception 'Personel iletişim bilgilerini kontrol edin.' using errcode='22023';
 end if;
 if img<>'' then
  if char_length(img)>175023 or img !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$' then raise exception 'Fotoğraf biçimi veya boyutu geçersiz.' using errcode='22023';end if;
  pic=decode(split_part(img,',',2),'base64');
  if substring(pic for 3)<>decode('ffd8ff','hex') or octet_length(pic)>131250 then raise exception 'Fotoğraf JPEG olmalı.' using errcode='22023';end if;
 end if;
 if a='' and n='' and em='' and img='' then
  delete from private.cafe2_staff_profiles where tenant=t and member=m;
 else
  insert into private.cafe2_staff_profiles(tenant,member,address,phone,email,photo) values(t,m,a,n,em,img)
  on conflict(tenant,member) do update set address=excluded.address,phone=excluded.phone,email=excluded.email,photo=excluded.photo;
 end if;
end $$;
revoke all on function private.cafe2_write_profile(uuid,uuid,jsonb) from public,anon,authenticated;

create function public.cafe2_read_profile(p_token text,p_member uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p private.cafe2_staff; result jsonb;
begin
 p=private.cafe2_actor(p_token);
 if p.role<>'manager' then raise exception 'Personel bilgilerini yalnızca yönetici görebilir.' using errcode='42501';end if;
 if not exists(select 1 from private.cafe2_staff s where s.tenant=p.tenant and s.id=p_member) then
  raise exception 'Personel kaydı bulunamadı.' using errcode='22023';
 end if;
 select jsonb_build_object('address',x.address,'phone',x.phone,'email',x.email,'photo',x.photo)
 into result from private.cafe2_staff_profiles x where x.tenant=p.tenant and x.member=p_member;
 return coalesce(result,jsonb_build_object('address','','phone','','email','','photo',''));
end $$;
revoke all on function public.cafe2_read_profile(text,uuid) from public;
grant execute on function public.cafe2_read_profile(text,uuid) to anon,authenticated;

create or replace function public.cafe2_action(p_token text, a jsonb, request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 person private.cafe2_staff; s jsonb; old_request private.cafe2_requests; typ text:=a->>'type';
 b jsonb; bidx integer; i jsonb; idx integer; p jsonb; pidx integer; x jsonb; new_items jsonb:='[]';
 amount bigint; qty integer; total_amount bigint; paid_amount bigint; stamp text:=to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
 member_id uuid; member_role text; request_data jsonb;
begin
 -- Read authorization under the same lock as all staff changes.
 person=private.cafe2_actor(p_token);
 select data into s from private.cafe2_state where tenant=person.tenant for update;
 person=private.cafe2_actor(p_token);
 if person.id is null or not person.is_active then raise exception 'Personel yetkiniz bulunamadı.' using errcode='42501'; end if;
 if request_id is null or a is null or typ is null then raise exception 'İşlem eksik.'; end if;
 request_data=a;
 if typ='set_member' and a ? 'profile' then
  if octet_length((a->'profile')::text)>190000 then raise exception 'Personel kartı çok büyük.' using errcode='22023';end if;
  request_data=(a-'profile')||jsonb_build_object('profileHash',private.cafe2_hash((a->'profile')::text));
 end if;
 -- One lock serializes all state-changing transactions.
 if typ in ('save_product','set_stock','set_tables','set_member','set_company_name','set_company_details') and person.role<>'manager' then raise exception 'Bu işlem için yönetici yetkisi gerekiyor.' using errcode='42501';end if;
 if typ='pay' and person.role='waiter' then raise exception 'Ödeme alma yetkiniz yok.' using errcode='42501';end if;
 select * into old_request from private.cafe2_requests where tenant=person.tenant and id=request_id;
 if found then
  if old_request.actor<>person.id or old_request.action<>request_data then raise exception 'İşlem kimliği başka işlemde kullanıldı.';end if;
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
   b=jsonb_set(b,'{payments}',(b->'payments')||jsonb_build_array(jsonb_build_object('id',request_id,'amount',amount,'method',a->>'method','at',stamp,'createdBy',person.id,'createdByName',person.name)));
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
  if a ? 'profile' then perform private.cafe2_write_profile(person.tenant,member_id,a->'profile');end if;
 else raise exception 'Geçersiz işlem.';
 end if;
 update private.cafe2_state set data=s where tenant=person.tenant;
 insert into private.cafe2_requests(tenant,id,actor,action) values(person.tenant,request_id,person.id,request_data);
 return public.cafe2_snapshot(p_token);
end $$;



commit;
