begin;
create table private.cafe2_member_campaigns(
 tenant uuid primary key references private.cafe2_state(tenant) on delete cascade,
 percent smallint not null check(percent between 0 and 100),
 reward_product text check((percent=100)=(reward_product is not null)),
 product_id text not null, threshold smallint not null check(threshold between 1 and 100),
 generation uuid not null default gen_random_uuid(), started_at timestamptz not null default now()
);
alter table private.cafe2_member_campaigns enable row level security;
revoke all on private.cafe2_member_campaigns from public,anon,authenticated;
alter table private.cafe2_guest_orders add column discount_percent smallint, add column discount_reward_product text,
 add column quoted_total bigint, add column campaign_id uuid,
 add column campaign_bill_id text, add column campaign_item_ids jsonb;
create index cafe2_guest_orders_member_fingerprint on private.cafe2_guest_orders(tenant,customer_fingerprint) where customer_fingerprint is not null;

create function private.cafe2_member_rate(t uuid) returns integer
language sql stable set search_path='' as $$
 select coalesce((select percent::integer from private.cafe2_member_campaigns where tenant=t),0)
$$;
revoke all on function private.cafe2_member_rate(uuid) from public,anon,authenticated;

create function public.cafe2_member_campaign(p_token text,p_percent integer default null,p_product text default null,p_threshold integer default null,p_reward_product text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor private.cafe2_staff; campaign private.cafe2_member_campaigns; d jsonb;
begin
 actor:=private.cafe2_actor(p_token);
 if actor.role<>'manager' then raise exception 'Yönetici yetkisi gerekiyor.' using errcode='42501'; end if;
 if p_percent is not null then
  if p_percent not between 0 and 100 or coalesce(p_threshold,0) not between 1 and 100 then raise exception 'Geçerli ödül ve 1–100 arasında adet seçin.' using errcode='22023'; end if;
  select data into d from private.cafe2_state where tenant=actor.tenant for update;
  actor:=private.cafe2_actor(p_token);
  if actor.role<>'manager' then raise exception 'Yönetici yetkisi gerekiyor.' using errcode='42501'; end if;
  if p_percent>0 and not exists(select 1 from jsonb_array_elements(d->'products') p where p->>'id'=p_product and (p->>'active')::boolean) then
   raise exception 'Puan kazandıracak aktif ürünü seç.' using errcode='22023';
  end if;
  if p_percent=100 and not exists(select 1 from jsonb_array_elements(d->'products') p where p->>'id'=p_reward_product and (p->>'active')::boolean) then
   raise exception 'Ücretsiz verilecek aktif ürünü seç.' using errcode='22023';
  end if;
  insert into private.cafe2_member_campaigns(tenant,percent,product_id,threshold,reward_product) values(actor.tenant,p_percent,coalesce(p_product,''),p_threshold,case when p_percent=100 then p_reward_product end)
  on conflict(tenant) do update set percent=excluded.percent,product_id=excluded.product_id,threshold=excluded.threshold,reward_product=excluded.reward_product,generation=excluded.generation,started_at=excluded.started_at
  where (private.cafe2_member_campaigns.percent,private.cafe2_member_campaigns.product_id,private.cafe2_member_campaigns.threshold,private.cafe2_member_campaigns.reward_product)
    is distinct from (excluded.percent,excluded.product_id,excluded.threshold,excluded.reward_product);
 end if;
 select * into campaign from private.cafe2_member_campaigns where tenant=actor.tenant;
 return jsonb_build_object('percent',coalesce(campaign.percent,0),'productId',coalesce(campaign.product_id,''),'threshold',coalesce(campaign.threshold,5),'rewardProductId',campaign.reward_product);
end $$;

create function private.cafe2_campaign_status(t uuid,p_fingerprint text,c private.cafe2_member_campaigns,p_skip uuid default null) returns jsonb
language sql stable set search_path='' as $$
 with s as (select data from private.cafe2_state where tenant=t),
 b as (select x from s cross join lateral jsonb_array_elements(data->'bills') x),
 o as (select r.* from private.cafe2_guest_orders r where r.tenant=t and r.customer_fingerprint=p_fingerprint),
 units as (
  select coalesce(sum((i->>'qty')::int),0)::bigint n from o join b on b.x->>'id'=o.campaign_bill_id
  cross join lateral jsonb_array_elements(b.x->'items') i
  where o.status='accepted' and (b.x->>'closedAt')::timestamptz>=c.started_at and i->>'productId'=c.product_id
  and o.campaign_item_ids ? (i->>'id') and (i->>'price')::bigint>0
  and (select coalesce(sum((p->>'amount')::bigint),0) from jsonb_array_elements(b.x->'payments') p)>0
 ),
 spent as (select count(*) n from o where o.campaign_id=c.generation and o.id is distinct from p_skip and (
    o.status='waiting' and o.created_at>now()-interval '20 minutes'
    or o.status='accepted' and exists(select 1 from b cross join lateral jsonb_array_elements(b.x->'items') i
       where b.x->>'id'=o.campaign_bill_id and o.campaign_item_ids ? (i->>'id') and (i->>'qty')::int>0 and (o.discount_reward_product is null or (i->>'memberFreeReward')::boolean is true))))
 select jsonb_build_object('points',greatest(0,units.n-spent.n*c.threshold),
 'rewards',greatest(0,units.n/c.threshold-spent.n),'threshold',c.threshold,'percent',c.percent,'rewardProductId',c.reward_product)
 from units,spent
$$;
revoke all on function private.cafe2_campaign_status(uuid,text,private.cafe2_member_campaigns,uuid) from public,anon,authenticated;

create function public.cafe2_guest_campaign_status(p_key text,p_proofs uuid[]) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare t private.cafe2_guest_tables; o private.cafe2_guest_orders; c private.cafe2_member_campaigns;
begin
 if coalesce(cardinality(p_proofs),0) not between 1 and 30 then return null;end if;
 t:=private.cafe2_guest_context(p_key);
 select * into c from private.cafe2_member_campaigns where tenant=t.tenant and percent>0;
 if c.tenant is null then return null;end if;
 select r.* into o from private.cafe2_guest_orders r
 where r.tenant=t.tenant and r.id=any(p_proofs) and r.status='accepted' and r.customer_fingerprint is not null
 order by r.created_at desc limit 1;
 if o.id is null then return null;end if;
 return private.cafe2_campaign_status(t.tenant,o.customer_fingerprint,c)||jsonb_build_object('proof',o.id);
end $$;

create or replace function public.cafe2_guest_menu(p_key text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare t private.cafe2_guest_tables;
begin
 t:=private.cafe2_guest_context(p_key);
 return private.cafe2_guest_menu(p_key)||jsonb_build_object('acceptingOrders',private.cafe2_register_ready(t.tenant),'memberPercent',private.cafe2_member_rate(t.tenant),
 'rewardProductId',(select reward_product from private.cafe2_member_campaigns where tenant=t.tenant and percent=100),
 'memberThreshold',(select threshold from private.cafe2_member_campaigns where tenant=t.tenant and percent>0),
 'memberProduct',(select p->>'name' from private.cafe2_state s join private.cafe2_member_campaigns c using(tenant)
 cross join lateral jsonb_array_elements(s.data->'products') p where s.tenant=t.tenant and c.percent>0 and p->>'id'=c.product_id));
end $$;

create function public.cafe2_guest_submit_discounted(
 p_key text,p_id uuid,p_items jsonb,p_total bigint,p_first text,p_last text,p_phone text,
 p_percent integer,p_discounted_total bigint,p_proof uuid)
returns text language plpgsql security definer set search_path='' as $$
declare t private.cafe2_guest_tables; d jsonb; existing private.cafe2_guest_orders; result text; priced bigint; rate integer; c private.cafe2_member_campaigns; member text; proof_hash text;
begin
 t:=private.cafe2_guest_context(p_key);
 select data into d from private.cafe2_state where tenant=t.tenant for update;
 t:=private.cafe2_guest_context(p_key);
 select * into existing from private.cafe2_guest_orders where tenant=t.tenant and id=p_id;
 if found then
  if existing.discount_percent is distinct from p_percent or existing.quoted_total is distinct from p_discounted_total then
   raise exception 'Siparişin kampanyası değiştirilemez.' using errcode='22023';
  end if;
  return public.cafe2_guest_submit_member(p_key,p_id,p_items,p_total,p_first,p_last,p_phone);
 end if;
 select * into c from private.cafe2_member_campaigns where tenant=t.tenant;
 rate:=coalesce(c.percent,0);
 if rate<1 or p_percent is distinct from rate then
  raise exception 'Kampanya değişti. Menüyü yenileyip tekrar deneyin.' using errcode='22023';
 end if;
 result:=public.cafe2_guest_submit_member(p_key,p_id,p_items,p_total,p_first,p_last,p_phone);
 select customer_fingerprint into member from private.cafe2_guest_orders where tenant=t.tenant and id=p_id;
 select customer_fingerprint into proof_hash from private.cafe2_guest_orders where tenant=t.tenant and id=p_proof and id<>p_id and status='accepted';
 if member is null or proof_hash is distinct from member or
 coalesce((private.cafe2_campaign_status(t.tenant,member,c)->>'rewards')::int,0)<1 then
  raise exception 'Bu cihazda kullanılabilir indirim hakkı bulunmuyor.' using errcode='22023';
 end if;
 if c.reward_product is not null and not exists(select 1 from jsonb_array_elements(p_items) i where i->>'productId'=c.reward_product) then
  raise exception 'Ücretsiz ürünü sepetine ekle.' using errcode='22023';
 end if;
 select sum(case when c.reward_product is null then ((p->>'price')::bigint-(p->>'price')::bigint*rate/100)*(i->>'qty')::int
  else (p->>'price')::bigint*((i->>'qty')::int-case when i->>'productId'=c.reward_product then 1 else 0 end) end)
 into priced from jsonb_array_elements(p_items) i
 join jsonb_array_elements(d->'products') p on p->>'id'=i->>'productId';
 if priced is distinct from p_discounted_total then raise exception 'İndirimli toplam değişti. Menüyü yenileyin.' using errcode='22023'; end if;
 update private.cafe2_guest_orders set discount_percent=rate,quoted_total=priced,discount_reward_product=c.reward_product,campaign_id=c.generation where tenant=t.tenant and id=p_id;
 return result;
end $$;

create or replace function public.cafe2_guest_queue(p_token text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor private.cafe2_staff; rows jsonb;
begin
 actor:=private.cafe2_actor(p_token);
 rows:=private.cafe2_guest_queue(p_token);
 return coalesce((select jsonb_agg(r.val||jsonb_build_object('customerMatch',
 case when o.customer_fingerprint is null then null
      when m.fingerprint is not null then 'registered' else 'new' end,
 'discountPercent',o.discount_percent,'freeReward',o.discount_reward_product is not null,'discountedTotal',o.quoted_total) order by r.ord)
 from jsonb_array_elements(rows) with ordinality r(val,ord)
 join private.cafe2_guest_orders o on o.tenant=actor.tenant and o.id=(r.val->>'id')::uuid
 left join private.cafe2_customer_registry m on m.tenant=o.tenant and m.fingerprint=o.customer_fingerprint),'[]'::jsonb);
end $$;

alter function public.cafe2_guest_decide(text,uuid,boolean) rename to cafe2_guest_decide_member;
alter function public.cafe2_guest_decide_member(text,uuid,boolean) set schema private;
revoke all on function private.cafe2_guest_decide_member(text,uuid,boolean) from public,anon,authenticated;

create function public.cafe2_guest_decide(p_token text,p_id uuid,p_accept boolean) returns text
language plpgsql security definer set search_path='' as $$
declare actor private.cafe2_staff; o private.cafe2_guest_orders; d jsonb; after_bill jsonb; bidx int; before_count int; adjusted jsonb; outcome text; net bigint; ids jsonb; final_sum bigint; patched_bill jsonb;
begin
 actor:=private.cafe2_actor(p_token);
 if actor.role not in ('manager','cashier') then raise exception 'Kasa yetkisi gerekiyor.' using errcode='42501';end if;
 select data into d from private.cafe2_state where tenant=actor.tenant for update;
 select * into o from private.cafe2_guest_orders where tenant=actor.tenant and id=p_id;
 if o.customer_fingerprint is null or not coalesce(p_accept,false) or o.status is distinct from 'waiting' or o.created_at<=now()-interval '20 minutes' then
  return private.cafe2_guest_decide_member(p_token,p_id,p_accept);
 end if;
 if o.discount_percent is not null and not exists(select 1 from private.cafe2_customer_registry m where m.tenant=actor.tenant and m.fingerprint=o.customer_fingerprint) then
  raise exception 'Kayıt eşleşmedi. İndirimli siparişi reddedin; müşteri normal fiyattan yeniden gönderebilir.' using errcode='22023';
 end if;
 select jsonb_array_length(b->'items') into before_count from jsonb_array_elements(d->'bills') b
 where b->>'closedAt' is null and (b->>'table')::int=o.table_no;
 before_count:=coalesce(before_count,0);
 outcome:=private.cafe2_guest_decide_member(p_token,p_id,p_accept);
 if outcome<>'accepted' then return outcome; end if;
 select b,(ord-1)::int into after_bill,bidx from private.cafe2_state s cross join lateral
 jsonb_array_elements(s.data->'bills') with ordinality a(b,ord)
 where s.tenant=actor.tenant and b->>'closedAt' is null and (b->>'table')::int=o.table_no;
 if after_bill is null or jsonb_array_length(after_bill->'items')<>before_count+jsonb_array_length(o.items) then
  raise exception 'İndirim yeni siparişe uygulanamadı.';end if;
 select coalesce(jsonb_agg(item->>'id' order by k) filter(where k>before_count),'[]'::jsonb) into ids
 from jsonb_array_elements(after_bill->'items') with ordinality a(item,k);
 update private.cafe2_guest_orders set campaign_bill_id=after_bill->>'id',campaign_item_ids=ids where tenant=actor.tenant and id=p_id;
 if o.discount_percent is null then return outcome;end if;
 with indexed as (
  select item,k from jsonb_array_elements(after_bill->'items') with ordinality a(item,k)
 ), prices as (
  select value as item,k,split from indexed cross join lateral jsonb_array_elements(
   case when k<=before_count then jsonb_build_array(item)
   when o.discount_reward_product is null then jsonb_build_array(item||jsonb_build_object(
     'originalPrice',item->'price','memberDiscountPercent',o.discount_percent,
     'price',(item->>'price')::bigint-(item->>'price')::bigint*o.discount_percent/100,
     'note',left('Üye indirimi %'||o.discount_percent||' · '||coalesce(item->>'note',''),300)))
   when item->>'productId'<>o.discount_reward_product then jsonb_build_array(item)
   else
    (case when (item->>'qty')::int>1 then jsonb_build_array(item||jsonb_build_object('qty',(item->>'qty')::int-1)) else '[]'::jsonb end)
    || jsonb_build_array(item||jsonb_build_object('id',case when (item->>'qty')::int>1 then gen_random_uuid()::text else item->>'id' end,
       'qty',1,'originalPrice',item->'price','memberFreeReward',true,'price',0,
       'note',left('Üye hediyesi · '||coalesce(item->>'note',''),300)))
   end) with ordinality z(value,split)
 )
 select jsonb_agg(item order by k,split),sum((item->>'price')::bigint*(item->>'qty')::int) filter(where k>before_count),
   sum((item->>'price')::bigint*(item->>'qty')::int),
   jsonb_agg(item->>'id' order by k,split) filter(where k>before_count)
 into adjusted,net,final_sum,ids from prices;
 if net is distinct from o.quoted_total then raise exception 'İndirimli tutar doğrulanamadı.';end if;
 patched_bill:=jsonb_set(after_bill,'{items}',adjusted);
 if final_sum=0 then
  patched_bill:=jsonb_set(patched_bill,'{closedAt}',to_jsonb(to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')));
 end if;
 update private.cafe2_state set data=jsonb_set(data,array['bills',bidx::text],patched_bill) where tenant=actor.tenant;
 update private.cafe2_guest_orders set campaign_item_ids=ids where tenant=actor.tenant and id=p_id;
 return outcome;
end $$;

alter function public.cafe2_action(text,jsonb,uuid) rename to cafe2_action_before_campaign;
alter function public.cafe2_action_before_campaign(text,jsonb,uuid) set schema private;
revoke all on function private.cafe2_action_before_campaign(text,jsonb,uuid) from public,anon,authenticated;
create function public.cafe2_action(p_token text,a jsonb,request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor private.cafe2_staff; d jsonb; item jsonb;
begin
 if a->>'type'='change_item' then
  actor:=private.cafe2_actor(p_token);
  select data into d from private.cafe2_state where tenant=actor.tenant for update;
  select val into item from jsonb_array_elements(d->'bills') b cross join lateral jsonb_array_elements(b->'items') val
  where b->>'id'=a->>'billId' and b->>'closedAt' is null and val->>'id'=a->>'itemId';
  if (item->>'memberFreeReward')::boolean is true
   and ((a->'delta'='1'::jsonb) or not coalesce(a->'qty' in ('0'::jsonb,'1'::jsonb),true)) then
   raise exception 'Üye hediyesi tek adettir. Ek ürün için ayrı satır ekleyin.' using errcode='22023';
  end if;
 end if;
 return private.cafe2_action_before_campaign(p_token,a,request_id);
end $$;
revoke all on function public.cafe2_action(text,jsonb,uuid) from public;
grant execute on function public.cafe2_action(text,jsonb,uuid) to anon,authenticated;

revoke all on function public.cafe2_member_campaign(text,integer,text,integer,text),public.cafe2_guest_campaign_status(text,uuid[]),public.cafe2_guest_submit_discounted(text,uuid,jsonb,bigint,text,text,text,integer,bigint,uuid),
public.cafe2_guest_decide(text,uuid,boolean) from public;
grant execute on function public.cafe2_member_campaign(text,integer,text,integer,text),public.cafe2_guest_campaign_status(text,uuid[]),public.cafe2_guest_submit_discounted(text,uuid,jsonb,bigint,text,text,text,integer,bigint,uuid),
public.cafe2_guest_decide(text,uuid,boolean) to anon,authenticated;
commit;
