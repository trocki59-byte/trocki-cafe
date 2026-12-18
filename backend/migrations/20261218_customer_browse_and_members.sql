begin;

-- The locally remembered browsing link carries no table/order authority.
alter table private.cafe2_guest_tables
 add column browse_key text not null default private.cafe2_key(),
 add unique (browse_key);

create function public.cafe2_customer_browse(p_browse text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare qr text;
begin
 if coalesce(p_browse,'') ~ '^[a-f0-9]{64}$' then
  select g.qr_key into qr from private.cafe2_guest_tables g
   join private.cafe2_state s on s.tenant=g.tenant
   where g.browse_key=p_browse and g.table_no<=(s.data->>'tableCount')::integer;
 end if;
 if qr is null then raise exception 'Menü bağlantısı artık geçerli değil.' using errcode='22023'; end if;
 return private.cafe2_guest_menu(qr)-'table';
end $$;
revoke all on function public.cafe2_customer_browse(text) from public,anon,authenticated;
grant execute on function public.cafe2_customer_browse(text) to anon,authenticated;

alter function public.cafe2_guest_menu(text) rename to cafe2_guest_menu_with_campaign;
revoke all on function public.cafe2_guest_menu_with_campaign(text) from public,anon,authenticated;
create function public.cafe2_guest_menu(p_key text) returns jsonb
language sql stable security definer set search_path='' as $$
 select public.cafe2_guest_menu_with_campaign(p_key) ||
  jsonb_build_object('browseKey',(private.cafe2_guest_context(p_key)).browse_key);
$$;
revoke all on function public.cafe2_guest_menu(text) from public,anon,authenticated;
grant execute on function public.cafe2_guest_menu(text) to anon,authenticated;

-- Keep the implementation callable by the owner of the validated member RPC only.
revoke all on function public.cafe2_guest_submit(text,uuid,jsonb,bigint) from public,anon,authenticated;
notify pgrst, 'reload schema';

commit;
