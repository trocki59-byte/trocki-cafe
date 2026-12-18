-- Remove personnel access/details without breaking historical attribution.
begin;
alter table private.cafe2_staff
 add column if not exists deleted_at timestamptz;
do $guard$
begin
 if not exists(select 1 from pg_constraint where conrelid='private.cafe2_staff'::regclass and conname='cafe2_deleted_staff_inactive') then
  alter table private.cafe2_staff add constraint cafe2_deleted_staff_inactive check (deleted_at is null or not is_active);
 end if;
end $guard$;

create or replace function private.cafe2_protect_deleted_staff() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.deleted_at is not null then raise exception 'Silinmiş personel değiştirilemez.' using errcode='22023'; end if;
 return new;
end $$;
create or replace trigger cafe2_protect_deleted_staff before update on private.cafe2_staff
 for each row execute function private.cafe2_protect_deleted_staff();
revoke all on function private.cafe2_protect_deleted_staff() from public,anon,authenticated;

create or replace function public.cafe2_snapshot(p_token text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p private.cafe2_staff; s jsonb; ms jsonb:='[]'::jsonb; names jsonb:='{}'::jsonb;
begin
 p=private.cafe2_actor(p_token);
 select data into s from private.cafe2_state where tenant=p.tenant;
 if p.role='waiter' then
  s=jsonb_set(s-'companyInfo','{bills}',coalesce((select jsonb_agg(b) from jsonb_array_elements(s->'bills') b where b->>'closedAt' is null),'[]'::jsonb));
 end if;
 if p.role in ('manager','cashier') then
  select coalesce(jsonb_object_agg(u.id::text,u.name),'{}'::jsonb) into names from private.cafe2_staff u where u.tenant=p.tenant;
 end if;
 if p.role='manager' then
  select coalesce(jsonb_agg(jsonb_build_object('id',u.id,'name',u.name,'role',u.role,'active',u.is_active) order by u.name,u.id),'[]') into ms
  from private.cafe2_staff u where u.tenant=p.tenant and u.deleted_at is null;
 end if;
 return s || jsonb_build_object('staff',jsonb_build_object('id',p.id,'name',p.name,'role',p.role),'members',ms,'staffNames',names);
end $$;

create or replace function public.cafe2_read_profile(p_token text,p_member uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p private.cafe2_staff; result jsonb;
begin
 p=private.cafe2_actor(p_token);
 if p.role<>'manager' then raise exception 'Personel bilgilerini yalnızca yönetici görebilir.' using errcode='42501';end if;
 if not exists(select 1 from private.cafe2_staff s where s.tenant=p.tenant and s.id=p_member and deleted_at is null) then
  raise exception 'Personel kaydı bulunamadı.' using errcode='22023';
 end if;
 select jsonb_build_object('address',x.address,'phone',x.phone,'email',x.email,'photo',x.photo)
 into result from private.cafe2_staff_profiles x where x.tenant=p.tenant and x.member=p_member;
 return coalesce(result,jsonb_build_object('address','','phone','','email','','photo',''));
end $$;

create or replace function public.cafe2_delete_staff(p_token text,p_member uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor private.cafe2_staff; target private.cafe2_staff;
begin
 actor=private.cafe2_actor(p_token);
 if actor.role<>'manager' then raise exception 'Bu işlem için yönetici yetkisi gerekiyor.' using errcode='42501'; end if;
 perform 1 from private.cafe2_state where tenant=actor.tenant for update;
 actor=private.cafe2_actor(p_token);
 if actor.role<>'manager' then raise exception 'Bu işlem için yönetici yetkisi gerekiyor.' using errcode='42501'; end if;
 if p_member=actor.id then raise exception 'Kendi personel kaydınızı silemezsiniz.' using errcode='22023'; end if;
 select * into target from private.cafe2_staff where tenant=actor.tenant and id=p_member;
 if not found then raise exception 'Personel bulunamadı.' using errcode='22023'; end if;
 if target.deleted_at is not null then return public.cafe2_snapshot(p_token); end if;
 if target.role='manager' and target.is_active and not exists (
   select 1 from private.cafe2_staff where tenant=actor.tenant and role='manager' and is_active and id<>p_member
 ) then raise exception 'Son yönetici silinemez.' using errcode='22023'; end if;
 update private.cafe2_staff set is_active=false,deleted_at=clock_timestamp()
  where tenant=actor.tenant and id=p_member;
 update private.cafe2_staff_profiles set address='',phone='',email='',photo='' where tenant=actor.tenant and member=p_member;
 update private.cafe2_invites set expires_at=least(expires_at,clock_timestamp()) where tenant=actor.tenant and member=p_member;
 return public.cafe2_snapshot(p_token);
end $$;
revoke all on function public.cafe2_delete_staff(text,uuid) from public;
grant execute on function public.cafe2_delete_staff(text,uuid) to anon, authenticated;
commit;
