begin;
alter table private.cafe2_devices add column if not exists cashier_only boolean not null default false;
create or replace function private.cafe2_actor(p_token text) returns private.cafe2_staff language plpgsql stable security definer set search_path='' as $$
declare p private.cafe2_staff;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' then raise exception 'Bu cihaz bağlı değil.' using errcode='42501';end if;
 select s.* into p from private.cafe2_staff s join private.cafe2_devices d on d.tenant=s.tenant and d.member=s.id
 where d.digest=private.cafe2_hash(p_token) and s.is_active and (not d.cashier_only or s.role='cashier');
 if p.id is null then raise exception 'Cihazın bağlantısı yok; yöneticiden yeni kod alın.' using errcode='42501';end if;
 return p;
end $$;

create or replace function public.cafe2_join_cashier_terminal(p_code text,p_token text default null) returns text
language plpgsql security definer set search_path='' as $$
declare t uuid; target uuid; current_staff private.cafe2_staff; k text;
begin
 if p_code is null or p_code !~ '^[0-9a-f]{64}$' then raise exception 'Kasiyer cihaz kodu geçersiz.' using errcode='22023';end if;
 if p_token is not null then
  current_staff=private.cafe2_actor(p_token);
  if current_staff.role<>'cashier' then raise exception 'Yalnız kasiyer oturumu destekleniyor.' using errcode='42501';end if;
 end if;
 select i.tenant into t from private.cafe2_invites i where i.digest=private.cafe2_hash(p_code) and i.expires_at>now();
 if t is null then raise exception 'Kasiyer cihaz kodu kullanılmış veya süresi dolmuş.' using errcode='22023';end if;
 if p_token is not null and current_staff.tenant<>t then raise exception 'Bu kod başka bir işletmeye ait.' using errcode='22023';end if;
 perform 1 from private.cafe2_state where tenant=t for update;
 if p_token is not null then
  current_staff=private.cafe2_actor(p_token);
  if current_staff.role<>'cashier' or current_staff.tenant<>t then raise exception 'Kasa bağlantısı değişti.' using errcode='42501';end if;
 end if;
 delete from private.cafe2_invites i using private.cafe2_staff s
 where i.tenant=t and i.tenant=s.tenant and i.member=s.id and s.is_active and s.role='cashier'
   and i.digest=private.cafe2_hash(p_code) and i.expires_at>now() returning i.member into target;
 if target is null then raise exception 'Aktif kasiyer için geçerli bir cihaz kodu girin.' using errcode='22023';end if;
 k=private.cafe2_key();
 insert into private.cafe2_devices(digest,tenant,member,cashier_only) values(private.cafe2_hash(k),t,target,true);
 return k;
end $$;
revoke all on function public.cafe2_join_cashier_terminal(text,text) from public;
grant execute on function public.cafe2_join_cashier_terminal(text,text) to anon,authenticated;
commit;
