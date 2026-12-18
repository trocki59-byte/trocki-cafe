begin;
create table private.cafe2_pickup_push_config(
 singleton boolean primary key default true check(singleton),
 worker_key text not null default private.cafe2_key(),
 public_key text, private_key text,
 check ((public_key is null)=(private_key is null))
);
insert into private.cafe2_pickup_push_config default values;
create table private.cafe2_pickup_push(
 tenant uuid not null, order_id uuid not null, endpoint text not null,
 p256dh text not null, auth text not null, job_tag uuid not null default gen_random_uuid(),
 available_at timestamptz, attempts integer not null default 0,
 lease uuid, sent_at timestamptz,
 created_at timestamptz not null default now(),
 primary key(tenant,order_id,endpoint),
 foreign key(tenant,order_id) references private.cafe2_pickup_orders(tenant,id) on delete cascade
);
create index cafe2_pickup_push_due on private.cafe2_pickup_push(available_at) where available_at is not null and sent_at is null;
alter table private.cafe2_pickup_push enable row level security;
alter table private.cafe2_pickup_push_config enable row level security;
revoke all on private.cafe2_pickup_push,private.cafe2_pickup_push_config from public,anon,authenticated;

create function public.cafe2_pickup_push_vapid(p_public text default null,p_private text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if p_public ~ '^[A-Za-z0-9_-]{87}$' and p_private ~ '^[A-Za-z0-9_-]{43}$' then
  update private.cafe2_pickup_push_config set public_key=p_public,private_key=p_private where singleton and public_key is null;
 end if;
 return (select jsonb_build_object('publicKey',public_key,'privateKey',private_key) from private.cafe2_pickup_push_config where singleton and public_key is not null);
end $$;

create function public.cafe2_pickup_push_subscribe(p_shop text,p_orders uuid[],p_endpoint text,p_p256dh text,p_auth text)
returns integer language plpgsql security definer set search_path='' as $$
declare t uuid; o private.cafe2_pickup_orders; n integer:=0; due timestamptz;
begin
 if coalesce(cardinality(p_orders),0) not between 1 and 12 or coalesce(length(p_endpoint),0) not between 1 and 2048
   or coalesce(p_p256dh,'') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(p_auth,'') !~ '^[A-Za-z0-9_-]{22}$' then return 0; end if;
 select tenant into t from private.cafe2_pickup_channels where key=p_shop;
 if t is null then return 0;end if;
 for o in select * from private.cafe2_pickup_orders where tenant=t and id=any(p_orders)
   and status in ('waiting','preparing','ready')
   and created_at>now()-interval '2 hours' order by id for update loop
  due:=case when o.status='ready' then now() end;
  if (select count(*) from private.cafe2_pickup_push where tenant=t and order_id=o.id and endpoint<>p_endpoint)<3 then
   insert into private.cafe2_pickup_push(tenant,order_id,endpoint,p256dh,auth,available_at)
    values(t,o.id,p_endpoint,p_p256dh,p_auth,due)
    on conflict(tenant,order_id,endpoint) do nothing;
   n:=n+1;
  end if;
 end loop;
 return n;
end $$;

create function public.cafe2_pickup_push_unsubscribe(p_endpoint text,p_auth text) returns void
language sql security definer set search_path='' as $$
 delete from private.cafe2_pickup_push where endpoint=p_endpoint and auth=p_auth
$$;

create function private.cafe2_pickup_push_ready() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='ready' and old.status is distinct from new.status then
  update private.cafe2_pickup_push set available_at=now()
   where tenant=new.tenant and order_id=new.id and available_at is null and sent_at is null;
 elsif new.status in ('delivered','cancelled') and old.status is distinct from new.status then
  delete from private.cafe2_pickup_push where tenant=new.tenant and order_id=new.id;
 end if;
 return new;
end $$;
create trigger cafe2_pickup_push_ready after update of status on private.cafe2_pickup_orders
for each row execute function private.cafe2_pickup_push_ready();

create function public.cafe2_pickup_push_claim(p_worker text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare jobs jsonb;
begin
 if not exists(select 1 from private.cafe2_pickup_push_config where singleton and worker_key=p_worker) then
  raise exception 'Unauthorized' using errcode='42501';
 end if;
 with due as (
  select p.tenant,p.order_id,p.endpoint,c.key
  from private.cafe2_pickup_push p
  join private.cafe2_pickup_orders o on (o.tenant,o.id)=(p.tenant,p.order_id)
  join private.cafe2_pickup_channels c on c.tenant=p.tenant
  where p.available_at<=now() and p.sent_at is null and p.attempts<6 and o.status='ready'
   and p.created_at>now()-interval '2 hours'
  order by p.available_at limit 16 for update of p skip locked
 ), claimed as (
  update private.cafe2_pickup_push p
   set lease=gen_random_uuid(),attempts=p.attempts+1,available_at=now()+interval '2 minutes'
   from due d where (p.tenant,p.order_id,p.endpoint)=(d.tenant,d.order_id,d.endpoint)
   returning p.lease,p.job_tag,p.endpoint,p.p256dh,p.auth,d.key
 ) select coalesce(jsonb_agg(jsonb_build_object('lease',lease,'tag',job_tag,'endpoint',endpoint,'p256dh',p256dh,'auth',auth,'shop',key)),'[]'::jsonb) into jobs from claimed;
 return jobs;
end $$;
create function public.cafe2_pickup_push_finish(p_lease uuid,p_result text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_result='sent' then
  update private.cafe2_pickup_push set sent_at=now(),available_at=null,lease=null where lease=p_lease;
 elsif p_result='retry' then
  update private.cafe2_pickup_push set available_at=now()+interval '45 seconds',lease=null where lease=p_lease;
 elsif p_result='discard' then
  delete from private.cafe2_pickup_push where lease=p_lease;
 end if;
end $$;
revoke all on function private.cafe2_pickup_push_ready() from public,anon,authenticated;
revoke all on function public.cafe2_pickup_push_vapid(text,text),public.cafe2_pickup_push_subscribe(text,uuid[],text,text,text),
 public.cafe2_pickup_push_unsubscribe(text,text),public.cafe2_pickup_push_claim(text),public.cafe2_pickup_push_finish(uuid,text) from public,anon,authenticated;
grant execute on function public.cafe2_pickup_push_vapid(text,text),public.cafe2_pickup_push_subscribe(text,uuid[],text,text,text),
 public.cafe2_pickup_push_unsubscribe(text,text),public.cafe2_pickup_push_claim(text),public.cafe2_pickup_push_finish(uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
