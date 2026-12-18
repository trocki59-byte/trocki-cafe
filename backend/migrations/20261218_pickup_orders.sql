begin;
create table private.cafe2_pickup_channels(
 tenant uuid primary key references private.cafe2_state(tenant) on delete cascade,
 key text unique not null default private.cafe2_key(),
 enabled boolean not null default false
);
create table private.cafe2_pickup_orders(
 tenant uuid not null references private.cafe2_state(tenant) on delete cascade,
 id uuid not null, bill_id uuid not null default gen_random_uuid(), name text not null, customer_fingerprint text not null, phone_hash text not null,
 items jsonb not null, lines jsonb not null, total bigint not null, gross bigint not null,
 campaign_id uuid, reward_product text,
 status text not null default 'waiting' check(status in ('waiting','preparing','ready','delivered','cancelled')),
 created_at timestamptz not null default clock_timestamp(),
 primary key(tenant,id)
);
create index cafe2_pickup_live on private.cafe2_pickup_orders(tenant,status,created_at);
create index cafe2_pickup_member on private.cafe2_pickup_orders(tenant,customer_fingerprint);
alter table private.cafe2_pickup_channels enable row level security;
alter table private.cafe2_pickup_orders enable row level security;
revoke all on private.cafe2_pickup_channels,private.cafe2_pickup_orders from public,anon,authenticated;

create function public.cafe2_pickup_settings(p_token text,p_enabled boolean default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a private.cafe2_staff; c private.cafe2_pickup_channels;
begin
 a:=private.cafe2_actor(p_token);
 if a.role<>'manager' then raise exception 'Yönetici yetkisi gerekiyor.' using errcode='42501';end if;
 if p_enabled is not null then
  perform 1 from private.cafe2_state where tenant=a.tenant for update;
  a:=private.cafe2_actor(p_token);
  if a.role<>'manager' then raise exception 'Yönetici yetkisi gerekiyor.' using errcode='42501';end if;
  insert into private.cafe2_pickup_channels(tenant,enabled) values(a.tenant,p_enabled)
   on conflict(tenant) do update set enabled=excluded.enabled;
 end if;
 select * into c from private.cafe2_pickup_channels where tenant=a.tenant;
 return jsonb_build_object('enabled',coalesce(c.enabled,false),'key',case when c.enabled then c.key end);
end $$;

create function public.cafe2_pickup_find(p_query text) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('key',x.key,'name',x.name)),'[]'::jsonb)
 from (select c.key,s.data->>'companyName' name from private.cafe2_pickup_channels c
 join private.cafe2_state s using(tenant) where c.enabled and length(btrim(p_query)) between 3 and 80
 and strpos(lower(s.data->>'companyName'),lower(btrim(p_query)))>0
 order by lower(s.data->>'companyName'),c.key limit 12) x
$$;

create function public.cafe2_pickup_menu(p_key text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare t uuid; s jsonb; c private.cafe2_member_campaigns; products jsonb;
begin
 select tenant into t from private.cafe2_pickup_channels where key=p_key and enabled;
 if t is null then raise exception 'Bu kafenin gel-al siparişi şu anda kapalı.' using errcode='22023';end if;
 select data into s from private.cafe2_state where tenant=t;
 select * into c from private.cafe2_member_campaigns where tenant=t and percent>0;
 select coalesce(jsonb_agg(jsonb_build_object('id',p->>'id','name',p->>'name','price',p->'price','category',p->>'category','icon',p->>'icon',
 'available',coalesce((p->>'stock')::integer,1)>0) order by ord),'[]'::jsonb) into products
 from jsonb_array_elements(s->'products') with ordinality a(p,ord) where (p->>'active')::boolean;
 return jsonb_build_object('name',s->>'companyName','products',products,
  'acceptingOrders',coalesce((select seen_at>=now()-interval '25 seconds' from private.cafe2_register_seen where tenant=t),false),
  'memberPercent',c.percent,'memberThreshold',c.threshold,'rewardProductId',c.reward_product,
  'memberProduct',(select p->>'name' from jsonb_array_elements(s->'products') p where p->>'id'=c.product_id limit 1));
end $$;

create function private.cafe2_pickup_receipt(o private.cafe2_pickup_orders) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('status',case when o.status='waiting' and o.created_at<=now()-interval '20 minutes' then 'expired' else o.status end,
 'code',upper(left(translate(o.id::text,'-',''),8)),'total',o.total);
$$;

create or replace function private.cafe2_campaign_status(t uuid,p_fingerprint text,c private.cafe2_member_campaigns,p_skip uuid default null)
returns jsonb language sql stable set search_path='' as $$
 with s as (select data from private.cafe2_state where tenant=t),
 b as (select x from s cross join lateral jsonb_array_elements(data->'bills') x),
 o as (
  select r.id,r.status,r.created_at,r.campaign_id,r.campaign_bill_id,r.campaign_item_ids,r.discount_reward_product
  from private.cafe2_guest_orders r where r.tenant=t and r.customer_fingerprint=p_fingerprint
  union all
  select r.id,case when r.status='delivered' then 'accepted' else r.status end,r.created_at,r.campaign_id,r.bill_id::text,
   (select coalesce(jsonb_agg(i->>'id'),'[]'::jsonb) from jsonb_array_elements(r.lines) i),r.reward_product
  from private.cafe2_pickup_orders r where r.tenant=t and r.customer_fingerprint=p_fingerprint
 ),
 units as (
  select coalesce(sum((i->>'qty')::int),0)::bigint n from o join b on b.x->>'id'=o.campaign_bill_id
  cross join lateral jsonb_array_elements(b.x->'items') i
  where o.status='accepted' and (b.x->>'closedAt')::timestamptz>=c.started_at and i->>'productId'=c.product_id
  and o.campaign_item_ids ? (i->>'id') and (i->>'price')::bigint>0
  and (select coalesce(sum((p->>'amount')::bigint),0) from jsonb_array_elements(b.x->'payments') p)>0
 ),
 spent as (select count(*) n from o where o.campaign_id=c.generation and o.id is distinct from p_skip and (
  o.status in ('preparing','ready') or o.status='waiting' and o.created_at>now()-interval '20 minutes'
  or o.status='accepted' and exists(select 1 from b cross join lateral jsonb_array_elements(b.x->'items') i
  where b.x->>'id'=o.campaign_bill_id and o.campaign_item_ids ? (i->>'id') and (i->>'qty')::int>0 and
  (o.discount_reward_product is null or (i->>'memberFreeReward')::boolean is true))))
 select jsonb_build_object('points',greatest(0,units.n-spent.n*c.threshold),
 'rewards',greatest(0,units.n/c.threshold-spent.n),'threshold',c.threshold,'percent',c.percent,'rewardProductId',c.reward_product)
 from units,spent
$$;

create function private.cafe2_pickup_proof(t uuid,keys uuid[]) returns table(id uuid,fingerprint text)
language sql stable set search_path='' as $$
 select a.id,a.customer_fingerprint from (
 select r.id,r.customer_fingerprint,r.created_at from private.cafe2_pickup_orders r
 where r.tenant=t and r.id=any(keys) and r.status='delivered'
 union all
 select r.id,r.customer_fingerprint,r.created_at from private.cafe2_guest_orders r
 where r.tenant=t and r.id=any(keys) and r.status='accepted' and r.customer_fingerprint is not null
 ) a order by a.created_at desc limit 1
$$;
create function public.cafe2_pickup_rewards(p_key text,p_proofs uuid[]) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare t uuid; c private.cafe2_member_campaigns; r record;
begin
 if coalesce(cardinality(p_proofs),0) not between 1 and 30 then return null;end if;
 select tenant into t from private.cafe2_pickup_channels where key=p_key and enabled;
 select * into c from private.cafe2_member_campaigns where tenant=t and percent>0;
 if c.tenant is null then return null;end if;
 select * into r from private.cafe2_pickup_proof(t,p_proofs);
 if r.id is null then return null;end if;
 return private.cafe2_campaign_status(t,r.fingerprint,c)||jsonb_build_object('proof',r.id);
end $$;

create function public.cafe2_pickup_submit(p_key text,p_id uuid,p_items jsonb,p_total bigint,p_first text,p_last text,p_phone text,
 p_proof uuid default null,p_net bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t uuid; s jsonb; o private.cafe2_pickup_orders; c private.cafe2_member_campaigns; r record;
 f text; l text; n text; sig text; ph text; item jsonb; p jsonb; pid text; qty integer; units integer:=0;
 gross bigint:=0; net bigint:=0; price bigint; full_price bigint; seen text[]:=array[]::text[];
 lines jsonb:='[]'::jsonb; base jsonb; gift boolean:=false;
begin
 select tenant into t from private.cafe2_pickup_channels where key=p_key;
 if t is null then raise exception 'Bu kafenin gel-al siparişi kapalı.' using errcode='22023';end if;
 select data into s from private.cafe2_state where tenant=t for update;
 f:=normalize(regexp_replace(btrim(coalesce(p_first,'')),'[[:space:]]+',' ','g'));
 l:=normalize(regexp_replace(btrim(coalesce(p_last,'')),'[[:space:]]+',' ','g'));
 n:=regexp_replace(coalesce(p_phone,''),'[[:space:]().+-]','','g');
 if n~'^0[0-9]{10}$' then n:='90'||substr(n,2);elsif n~'^5[0-9]{9}$' then n:='90'||n;end if;
 if length(f) not between 1 and 60 or length(l) not between 1 and 60 or f~'[[:cntrl:]]' or l~'[[:cntrl:]]' or n!~'^[0-9]{10,15}$' then
 raise exception 'Ad, soyad ve telefon numaranı kontrol et.' using errcode='22023';end if;
 sig:=encode(sha256(convert_to(jsonb_build_array(t,lower(translate(f,'İI','iı')),lower(translate(l,'İI','iı')),n)::text,'UTF8')),'hex');
 ph:=encode(sha256(convert_to(jsonb_build_array(t,n)::text,'UTF8')),'hex');
 select * into o from private.cafe2_pickup_orders where tenant=t and id=p_id;
 if o.id is not null then
  if o.customer_fingerprint<>sig or o.items is distinct from p_items or o.gross is distinct from p_total or
     (o.campaign_id is not null) is distinct from (p_proof is not null) or
     (p_proof is not null and o.total is distinct from p_net) then
   raise exception 'Bu siparişin bilgileri değiştirilemez.' using errcode='22023';end if;
  return private.cafe2_pickup_receipt(o);
 end if;
 if not exists(select 1 from private.cafe2_pickup_channels where tenant=t and enabled) then
  raise exception 'Bu kafenin gel-al siparişi kapalı.' using errcode='22023';end if;
 if not coalesce((select seen_at>=now()-interval '25 seconds' from private.cafe2_register_seen where tenant=t),false) then
  raise exception 'Kasa şu an bağlantıda değil. Sonra tekrar dene.' using errcode='55000';end if;
 if p_id is null or jsonb_typeof(p_items) is distinct from 'array' or octet_length(p_items::text)>4096 then
  raise exception 'Sipariş içeriğini kontrol et.' using errcode='22023';end if;
 if jsonb_array_length(p_items) not between 1 and 25 then raise exception 'Sepette 1–25 farklı ürün olabilir.' using errcode='22023';end if;
 if (select count(*) from private.cafe2_pickup_orders where tenant=t and created_at>now()-interval '1 minute')>=30
 or (select count(*) from private.cafe2_pickup_orders where tenant=t and phone_hash=ph and created_at>now()-interval '2 minutes')>=3
 or (select count(*) from private.cafe2_pickup_orders where tenant=t and status='waiting' and created_at>now()-interval '20 minutes')>=40 then
  raise exception 'Siparişler yoğun. Biraz sonra tekrar dene.' using errcode='55000';end if;
 if p_proof is not null then
  select * into c from private.cafe2_member_campaigns where tenant=t and percent>0;
  select * into r from private.cafe2_pickup_proof(t,array[p_proof]);
  if c.tenant is null or r.fingerprint is distinct from sig or (private.cafe2_campaign_status(t,sig,c)->>'rewards')::int<1 then
   raise exception 'Kullanılabilir ödül yok.' using errcode='22023';end if;
 end if;
 for item in select value from jsonb_array_elements(p_items) loop
  pid:=item->>'productId';
  if not coalesce(private.valid_int(item->'qty',1,16),false) or pid is null or pid=any(seen) then
   raise exception 'Ürün veya adet geçersiz.' using errcode='22023';end if;
  seen:=array_append(seen,pid);qty:=(item->>'qty')::integer;units:=units+qty;
  if units>30 then raise exception 'Bir gel-al siparişinde en fazla 30 adet ürün olabilir.' using errcode='22023';end if;
  select value into p from jsonb_array_elements(s->'products') where value->>'id'=pid and (value->>'active')::boolean;
  if p is null or coalesce((p->>'stock')::integer,qty)<qty then raise exception 'Bir ürün artık yeterli stokta değil.' using errcode='22023';end if;
  full_price:=(p->>'price')::bigint; price:=full_price; gross:=gross+full_price*qty;
  if c.percent between 1 and 99 then price:=full_price-(full_price*c.percent/100);end if;
  base:=jsonb_build_object('productId',pid,'name',p->>'name','note','','originalPrice',full_price);
  if c.percent=100 and c.reward_product=pid then
   gift:=true;qty:=qty-1;
   lines:=lines||jsonb_build_array(base||jsonb_build_object('id',gen_random_uuid(),'qty',1,'price',0,'memberFreeReward',true));
  end if;
  if qty>0 then
   net:=net+price*qty;
   lines:=lines||jsonb_build_array(base||jsonb_build_object('id',gen_random_uuid(),'qty',qty,'price',price));
  end if;
 end loop;
 if c.percent=100 and not gift then raise exception 'Hediye ürünü sepete ekle.' using errcode='22023';end if;
 if gross is distinct from p_total or (p_proof is not null and net is distinct from p_net) then
  raise exception 'Tutar değişti. Menüyü yenile.' using errcode='22023';end if;
 update private.cafe2_pickup_orders set name='' where tenant=t and status='waiting' and created_at<=now()-interval '20 minutes' and name<>'';
 insert into private.cafe2_pickup_orders(tenant,id,name,customer_fingerprint,phone_hash,items,lines,total,gross,campaign_id,reward_product)
 values(t,p_id,f||' '||l,sig,ph,p_items,lines,net,gross,c.generation,c.reward_product) returning * into o;
 return private.cafe2_pickup_receipt(o);
end $$;

create function public.cafe2_pickup_status(p_key text,p_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select private.cafe2_pickup_receipt(o) from private.cafe2_pickup_orders o
 join private.cafe2_pickup_channels c using(tenant) where c.key=p_key and o.id=p_id
$$;
create function public.cafe2_pickup_queue(p_token text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a private.cafe2_staff;
begin
 a:=private.cafe2_actor(p_token);
 if a.role not in ('manager','cashier') then raise exception 'Kasa yetkisi gerekiyor.' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'items',o.lines,'createdAt',o.created_at)
  ||private.cafe2_pickup_receipt(o) order by o.created_at) from private.cafe2_pickup_orders o
  where o.tenant=a.tenant and (o.status in ('preparing','ready') or o.status='waiting' and o.created_at>now()-interval '20 minutes')),'[]'::jsonb);
end $$;
create function public.cafe2_pickup_step(p_token text,p_id uuid,p_step text) returns text
language plpgsql security definer set search_path='' as $$
declare a private.cafe2_staff; o private.cafe2_pickup_orders; s jsonb; entry jsonb; p jsonb;
 next_status text; stamp text; bill jsonb; lines jsonb:='[]'::jsonb; payments jsonb:='[]'::jsonb;
begin
 a:=private.cafe2_actor(p_token);
 if a.role not in ('manager','cashier') then raise exception 'Kasa yetkisi gerekiyor.' using errcode='42501';end if;
 select data into s from private.cafe2_state where tenant=a.tenant for update;
 a:=private.cafe2_actor(p_token);
 if a.role not in ('manager','cashier') then raise exception 'Kasa yetkisi gerekiyor.' using errcode='42501';end if;
 select * into o from private.cafe2_pickup_orders where tenant=a.tenant and id=p_id;
 if o.id is null then raise exception 'Sipariş bulunamadı.' using errcode='22023';end if;
 next_status:=case p_step when 'prepare' then 'preparing' when 'ready' then 'ready' when 'cancel' then 'cancelled'
 when 'cash' then 'delivered' when 'card' then 'delivered' when 'gift' then 'delivered' end;
 if next_status is null then raise exception 'İşlem geçersiz.' using errcode='22023';end if;
 if o.status=next_status then return o.status;end if;
 if o.status in ('delivered','cancelled') then raise exception 'Sipariş kapanmış.' using errcode='22023';end if;
 if o.status='waiting' and o.created_at<=now()-interval '20 minutes' then return 'expired';end if;
 if p_step='prepare' then
  if o.status<>'waiting' then raise exception 'Bu sipariş zaten işleme alındı.' using errcode='22023';end if;
  for entry in select value from jsonb_array_elements(o.lines) loop
   select value into p from jsonb_array_elements(s->'products') where value->>'id'=entry->>'productId' and (value->>'active')::boolean;
   if p is null then raise exception 'Siparişte artık satışta olmayan bir ürün var.' using errcode='22023';end if;
   s:=private.cafe2_stock_delta(s,p->>'id',-(entry->>'qty')::int);
   lines:=lines||jsonb_build_array(entry||jsonb_build_object('reserved',p->>'stock' is not null));
  end loop;
  o.lines:=lines;
  update private.cafe2_pickup_orders set lines=o.lines where tenant=a.tenant and id=p_id;
 elsif p_step='ready' then
  if o.status<>'preparing' then raise exception 'Önce hazırlamaya alın.' using errcode='22023';end if;
 elsif p_step='cancel' then
  if o.status in ('preparing','ready') then
   for entry in select value from jsonb_array_elements(o.lines) loop
    if (entry->>'reserved')::boolean then
     s:=private.cafe2_stock_delta(s,entry->>'productId',(entry->>'qty')::int);
    end if;
   end loop;
  end if;
 else
  if o.status<>'ready' then raise exception 'Siparişi önce hazır olarak işaretleyin.' using errcode='22023';end if;
  if (o.total=0) is distinct from (p_step='gift') then raise exception 'Ödeme türünü kontrol edin.' using errcode='22023';end if;
  stamp:=to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  select jsonb_agg((i-'reserved')||jsonb_build_object('createdBy',a.id,'createdByName',a.name)) into lines from jsonb_array_elements(o.lines) i;
  if o.total>0 then payments:=jsonb_build_array(jsonb_build_object('id',o.bill_id,'amount',o.total,'method',p_step,'at',stamp,'createdBy',a.id,'createdByName',a.name));end if;
  bill:=jsonb_build_object('id',o.bill_id,'table',null,'channel','pickup','items',lines,'openedAt',stamp,'closedAt',stamp,'payments',payments);
  s:=jsonb_set(s,'{bills}',(s->'bills')||jsonb_build_array(bill));
  insert into private.cafe2_customer_registry(tenant,fingerprint) values(a.tenant,o.customer_fingerprint) on conflict do nothing;
 end if;
 update private.cafe2_state set data=s where tenant=a.tenant;
 update private.cafe2_pickup_orders set status=next_status,name=case when next_status in ('delivered','cancelled') then '' else o.name end where tenant=a.tenant and id=p_id;
 return next_status;
end $$;

revoke all on function private.cafe2_pickup_receipt(private.cafe2_pickup_orders),private.cafe2_pickup_proof(uuid,uuid[]) from public,anon,authenticated;
revoke all on function public.cafe2_pickup_settings(text,boolean),public.cafe2_pickup_find(text),public.cafe2_pickup_menu(text),
public.cafe2_pickup_rewards(text,uuid[]),public.cafe2_pickup_submit(text,uuid,jsonb,bigint,text,text,text,uuid,bigint),
public.cafe2_pickup_status(text,uuid),public.cafe2_pickup_queue(text),public.cafe2_pickup_step(text,uuid,text) from public,anon,authenticated;
grant execute on function public.cafe2_pickup_settings(text,boolean),public.cafe2_pickup_find(text),public.cafe2_pickup_menu(text),
public.cafe2_pickup_rewards(text,uuid[]),public.cafe2_pickup_submit(text,uuid,jsonb,bigint,text,text,text,uuid,bigint),
public.cafe2_pickup_status(text,uuid),public.cafe2_pickup_queue(text),public.cafe2_pickup_step(text,uuid,text) to anon,authenticated;
notify pgrst, 'reload schema';
commit;
