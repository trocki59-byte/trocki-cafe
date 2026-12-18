begin;
create table if not exists private.cafe2_company_logos (
 tenant uuid primary key references private.cafe2_state(tenant) on delete cascade,
 logo text not null
);
alter table private.cafe2_company_logos enable row level security;
revoke all on private.cafe2_company_logos from public,anon,authenticated;

create or replace function private.cafe2_validate_company_logo(p_logo text) returns void
language plpgsql immutable set search_path='' as $$
begin
 if p_logo is null or octet_length(p_logo)>174000 or
    (p_logo<>'' and p_logo !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+={0,2}$') then
  raise exception 'Amblem için geçerli bir JPEG veya PNG seçin.' using errcode='22023';
 end if;
end $$;

create or replace function private.cafe2_write_company_logo(p_tenant uuid,p_logo text) returns void
language plpgsql set search_path='' as $$
begin
 perform private.cafe2_validate_company_logo(p_logo);
 insert into private.cafe2_company_logos(tenant,logo) values(p_tenant,p_logo)
  on conflict(tenant) do update set logo=excluded.logo;
 update private.cafe2_state set data=jsonb_set(data,'{companyLogoVersion}',to_jsonb(case when p_logo='' then 'none' else private.cafe2_hash(p_logo) end))
  where tenant=p_tenant;
end $$;
revoke all on function private.cafe2_validate_company_logo(text),private.cafe2_write_company_logo(uuid,text) from public,anon,authenticated;

create or replace function public.cafe2_company_logo(p_token text) returns text
language plpgsql stable security definer set search_path='' as $$
declare staff private.cafe2_staff;
begin
 staff=private.cafe2_actor(p_token);
 return coalesce((select logo from private.cafe2_company_logos where tenant=staff.tenant),'');
end $$;

create or replace function public.cafe2_setup_with_logo(p_license text,p_info jsonb,p_manager text,p_staff jsonb,p_logo text) returns text
language plpgsql security definer set search_path='' as $$
declare k text; staff private.cafe2_staff;
begin
 perform private.cafe2_validate_company_logo(p_logo);
 k=public.cafe2_setup(p_license,p_info,p_manager,p_staff);
 if p_logo<>'' then staff=private.cafe2_actor(k);perform private.cafe2_write_company_logo(staff.tenant,p_logo);end if;
 return k;
end $$;

create or replace function public.cafe2_update_company_logo(p_token text,a jsonb,request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare staff private.cafe2_staff; previous boolean; photo text:=a->>'logo';
begin
 staff=private.cafe2_actor(p_token);
 if staff.role<>'manager' then raise exception 'Yönetici yetkisi gerekiyor.' using errcode='42501';end if;
 perform 1 from private.cafe2_state where tenant=staff.tenant for update;
 staff=private.cafe2_actor(p_token);
 if staff.role<>'manager' then raise exception 'Yönetici yetkisi gerekiyor.' using errcode='42501';end if;
 if a->>'type' is distinct from 'set_company_details' then raise exception 'Şirket bilgileri geçersiz.' using errcode='22023';end if;
 perform private.cafe2_validate_company_logo(photo);
 select exists(select 1 from private.cafe2_requests where tenant=staff.tenant and id=request_id) into previous;
 perform public.cafe2_action(p_token,a-'logo'||jsonb_build_object('logoHash',private.cafe2_hash(photo)),request_id);
 if not previous then perform private.cafe2_write_company_logo(staff.tenant,photo);end if;
 return public.cafe2_snapshot(p_token);
end $$;
revoke all on function public.cafe2_company_logo(text),public.cafe2_setup_with_logo(text,jsonb,text,jsonb,text),public.cafe2_update_company_logo(text,jsonb,uuid) from public;
grant execute on function public.cafe2_company_logo(text),public.cafe2_setup_with_logo(text,jsonb,text,jsonb,text),public.cafe2_update_company_logo(text,jsonb,uuid) to anon,authenticated;
commit;
