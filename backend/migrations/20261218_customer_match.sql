begin;
alter table private.cafe2_guest_orders add column customer_fingerprint text;
create table private.cafe2_customer_registry(
 tenant uuid not null references private.cafe2_state(tenant) on delete cascade,
 fingerprint text not null,
 registered_at timestamptz not null default now(),
 primary key(tenant,fingerprint)
);
alter table private.cafe2_customer_registry enable row level security;
revoke all on private.cafe2_customer_registry from public,anon,authenticated;

create function public.cafe2_guest_submit_member(p_key text,p_id uuid,p_items jsonb,p_total bigint,p_first text,p_last text,p_phone text)
returns text language plpgsql security definer set search_path='' as $$
declare t private.cafe2_guest_tables; f text; l text; n text; sig text; existing private.cafe2_guest_orders; result text;
begin
 t:=private.cafe2_guest_context(p_key);
 perform 1 from private.cafe2_state where tenant=t.tenant for update;
 t:=private.cafe2_guest_context(p_key);
 f:=normalize(lower(translate(regexp_replace(btrim(coalesce(p_first,'')),'[[:space:]]+',' ','g'),'İI','iı')));
 l:=normalize(lower(translate(regexp_replace(btrim(coalesce(p_last,'')),'[[:space:]]+',' ','g'),'İI','iı')));
 n:=regexp_replace(coalesce(p_phone,''),'[[:space:]().+-]','','g');
 if n~'^0[0-9]{10}$' then n:='90'||substr(n,2);
 elsif n~'^5[0-9]{9}$' then n:='90'||n; end if;
 if length(f) not between 1 and 60 or length(l) not between 1 and 60 or f~'[[:cntrl:]]' or l~'[[:cntrl:]]' or n!~'^[0-9]{10,15}$' then
  raise exception 'Ad, soyad ve telefon numaranı kontrol et.' using errcode='22023';
 end if;
 sig:=encode(sha256(convert_to(jsonb_build_array(t.tenant,f,l,n)::text,'UTF8')),'hex');
 select * into existing from private.cafe2_guest_orders where tenant=t.tenant and id=p_id;
 if found and existing.customer_fingerprint is distinct from sig then
  raise exception 'Bu siparişin müşteri kaydı değiştirilemez.' using errcode='22023';
 end if;
 result:=public.cafe2_guest_submit(p_key,p_id,p_items,p_total);
 if existing.id is null then
  update private.cafe2_guest_orders set customer_fingerprint=sig where tenant=t.tenant and id=p_id;
 end if;
 return result;
end $$;

alter function public.cafe2_guest_queue(text) set schema private;
alter function public.cafe2_guest_decide(text,uuid,boolean) set schema private;
revoke all on function private.cafe2_guest_queue(text),private.cafe2_guest_decide(text,uuid,boolean) from public,anon,authenticated;

create function public.cafe2_guest_queue(p_token text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor private.cafe2_staff; rows jsonb;
begin
 actor:=private.cafe2_actor(p_token);
 rows:=private.cafe2_guest_queue(p_token);
 return coalesce((select jsonb_agg(r.val||jsonb_build_object('customerMatch',
 case when o.customer_fingerprint is null then null
      when m.fingerprint is not null then 'registered' else 'new' end) order by r.ord)
 from jsonb_array_elements(rows) with ordinality r(val,ord)
 join private.cafe2_guest_orders o on o.tenant=actor.tenant and o.id=(r.val->>'id')::uuid
 left join private.cafe2_customer_registry m on m.tenant=o.tenant and m.fingerprint=o.customer_fingerprint),'[]'::jsonb);
end $$;

create function public.cafe2_guest_decide(p_token text,p_id uuid,p_accept boolean) returns text
language plpgsql security definer set search_path='' as $$
declare actor private.cafe2_staff; result text;
begin
 actor:=private.cafe2_actor(p_token);
 result:=private.cafe2_guest_decide(p_token,p_id,p_accept);
 if result='accepted' then
  insert into private.cafe2_customer_registry(tenant,fingerprint)
  select o.tenant,o.customer_fingerprint from private.cafe2_guest_orders o
  where o.tenant=actor.tenant and o.id=p_id and o.customer_fingerprint is not null
  on conflict(tenant,fingerprint) do nothing;
 end if;
 return result;
end $$;
revoke all on function public.cafe2_guest_submit_member(text,uuid,jsonb,bigint,text,text,text),
 public.cafe2_guest_queue(text),public.cafe2_guest_decide(text,uuid,boolean) from public;
grant execute on function public.cafe2_guest_submit_member(text,uuid,jsonb,bigint,text,text,text),
 public.cafe2_guest_queue(text),public.cafe2_guest_decide(text,uuid,boolean) to anon,authenticated;
commit;
