-- Return photo only; contact details remain manager-only on their existing RPC.
begin;
create or replace function public.cafe2_staff_avatars(p_token text,p_members uuid[]) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p private.cafe2_staff; avatars jsonb;
begin
 p=private.cafe2_actor(p_token);
 if p_members is null or coalesce(cardinality(p_members),0)>12 then raise exception 'En fazla 12 personel fotoğrafı istenebilir.' using errcode='22023';end if;
 select coalesce(jsonb_object_agg(x.member::text,x.photo),'{}'::jsonb) into avatars
 from private.cafe2_staff_profiles x
 join private.cafe2_staff s on s.tenant=x.tenant and s.id=x.member
 where x.tenant=p.tenant and s.is_active and x.photo<>'' and x.member=any(p_members)
 and (x.member=p.id or p.role in ('manager','cashier'));
 return avatars;
end $$;
revoke all on function public.cafe2_staff_avatars(text,uuid[]) from public;
grant execute on function public.cafe2_staff_avatars(text,uuid[]) to anon,authenticated;
commit;
