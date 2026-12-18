begin;
create table private.cafe2_register_seen (
 tenant uuid primary key references private.cafe2_state(tenant) on delete cascade,
 seen_at timestamptz not null
);
alter table private.cafe2_register_seen enable row level security;
revoke all on private.cafe2_register_seen from public,anon,authenticated;

create function public.cafe2_register_presence(p_token text) returns boolean
language plpgsql security definer set search_path='' as $$
declare actor private.cafe2_staff;
begin
 actor:=private.cafe2_actor(p_token);
 if actor.role not in ('manager','cashier') then raise exception 'Kasa yetkisi gerekiyor.' using errcode='42501'; end if;
 insert into private.cafe2_register_seen values(actor.tenant,clock_timestamp())
 on conflict(tenant) do update set seen_at=excluded.seen_at
 where private.cafe2_register_seen.seen_at<excluded.seen_at-interval '6 seconds';
 return true;
end $$;

create function private.cafe2_register_ready(t uuid) returns boolean
language sql stable set search_path='' as $$
 select coalesce((select seen_at>=now()-interval '25 seconds' from private.cafe2_register_seen where tenant=t),true)
$$;
revoke all on function private.cafe2_register_ready(uuid) from public,anon,authenticated;

alter function public.cafe2_guest_menu(text) set schema private;
alter function public.cafe2_guest_submit(text,uuid,jsonb,bigint) set schema private;
revoke all on function private.cafe2_guest_menu(text),private.cafe2_guest_submit(text,uuid,jsonb,bigint) from public,anon,authenticated;

create function public.cafe2_guest_menu(p_key text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare t private.cafe2_guest_tables;
begin
 t:=private.cafe2_guest_context(p_key);
 return private.cafe2_guest_menu(p_key)||jsonb_build_object('acceptingOrders',private.cafe2_register_ready(t.tenant));
end $$;

create function public.cafe2_guest_submit(p_key text,p_id uuid,p_items jsonb,p_total bigint) returns text
language plpgsql security definer set search_path='' as $$
declare t private.cafe2_guest_tables;
begin
 t:=private.cafe2_guest_context(p_key);
 perform 1 from private.cafe2_state where tenant=t.tenant for update;
 t:=private.cafe2_guest_context(p_key);
 if not private.cafe2_register_ready(t.tenant)
 and not exists(select 1 from private.cafe2_guest_orders where tenant=t.tenant and id=p_id) then
  raise exception 'Kasa şu an bağlantıda değil. Sipariş için lütfen görevliye danışın.' using errcode='55000';
 end if;
 return private.cafe2_guest_submit(p_key,p_id,p_items,p_total);
end $$;

create function public.cafe2_offline_cash_sale(p_token text,a jsonb,request_id uuid,p_recorded_at timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor private.cafe2_staff; stamp text; position int; result jsonb; existed boolean;
begin
 actor:=private.cafe2_actor(p_token);
 if actor.role not in ('manager','cashier') then raise exception 'Kasa yetkisi gerekiyor.' using errcode='42501'; end if;
 if a->>'method' is distinct from 'cash' or p_recorded_at is null or not isfinite(p_recorded_at)
    or p_recorded_at>clock_timestamp()+interval '5 minutes' then
  raise exception 'Yalnızca geçerli tarihli nakit kayıt aktarılabilir.' using errcode='22023';
 end if;
 perform 1 from private.cafe2_state where tenant=actor.tenant for update;
 select exists(select 1 from private.cafe2_requests r where r.tenant=actor.tenant and r.id=request_id) into existed;
 if not existed and p_recorded_at<clock_timestamp()-interval '2 days' then
  raise exception 'Satış iki günden eski; yerel kaydı yöneticiyle karşılaştırın.' using errcode='22023';
 end if;
 stamp:=to_char(p_recorded_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
 result:=public.cafe2_counter_sale(p_token,a||jsonb_build_object('offlineRecordedAt',stamp),request_id);
 if existed then return result; end if;
 select (o-1)::int into position from private.cafe2_state s cross join lateral
 jsonb_array_elements(s.data->'bills') with ordinality b(val,o)
 where s.tenant=actor.tenant and val->>'id'=request_id::text;
 if position is null then raise exception 'Nakit kayıt oluşturulamadı.'; end if;
 update private.cafe2_state set data=jsonb_set(jsonb_set(jsonb_set(data,
 array['bills',position::text,'openedAt'],to_jsonb(stamp)),
 array['bills',position::text,'closedAt'],to_jsonb(stamp)),
 array['bills',position::text,'payments','0','at'],to_jsonb(stamp))
 where tenant=actor.tenant;
 return public.cafe2_snapshot(p_token);
end $$;
revoke all on function public.cafe2_register_presence(text),public.cafe2_offline_cash_sale(text,jsonb,uuid,timestamptz),
public.cafe2_guest_menu(text),public.cafe2_guest_submit(text,uuid,jsonb,bigint) from public;
grant execute on function public.cafe2_register_presence(text),public.cafe2_offline_cash_sale(text,jsonb,uuid,timestamptz),
public.cafe2_guest_menu(text),public.cafe2_guest_submit(text,uuid,jsonb,bigint) to anon,authenticated;
commit;
