-- Public table menus; only verified staff can move an order onto the bill.
begin;
create table private.cafe2_guest_tables (
 tenant uuid not null references private.cafe2_state(tenant) on delete cascade,
 table_no integer not null check(table_no between 1 and 100),
 qr_key text not null unique,
 primary key(tenant,table_no)
);
create table private.cafe2_guest_orders (
 tenant uuid not null references private.cafe2_state(tenant) on delete cascade,
 id uuid not null, apply_request uuid not null default gen_random_uuid(), table_no integer not null check(table_no between 1 and 100),
 items jsonb not null, display_items jsonb not null,
 total bigint not null,
 status text not null default 'waiting' check(status in ('waiting','accepted','rejected')),
 created_at timestamptz not null default now(), decided_at timestamptz,
 primary key(tenant,id)
);
create index cafe2_guest_orders_recent on private.cafe2_guest_orders(tenant,table_no,created_at desc);
create index cafe2_guest_orders_waiting on private.cafe2_guest_orders(tenant,created_at) where status='waiting';
alter table private.cafe2_guest_tables enable row level security;
alter table private.cafe2_guest_orders enable row level security;
revoke all on private.cafe2_guest_tables,private.cafe2_guest_orders from public,anon,authenticated;

create function private.cafe2_guest_context(p_key text) returns private.cafe2_guest_tables
language plpgsql stable set search_path='' as $$
declare r private.cafe2_guest_tables;
begin
 if coalesce(p_key,'') !~ '^[a-f0-9]{64}$' then raise exception 'Geçerli bir masa QR kodu okutun.' using errcode='22023'; end if;
 select t.* into r from private.cafe2_guest_tables t join private.cafe2_state s on s.tenant=t.tenant
 where t.qr_key=p_key and t.table_no<=(s.data->>'tableCount')::integer;
 if r.tenant is null then raise exception 'Bu masa QR kodu artık geçerli değil.' using errcode='22023'; end if;
 return r;
end $$;
revoke all on function private.cafe2_guest_context(text) from public,anon,authenticated;

create function public.cafe2_guest_qr(p_token text,p_table integer,p_rotate boolean default false) returns text
language plpgsql security definer set search_path='' as $$
declare actor private.cafe2_staff; i integer; code text;
begin
 actor=private.cafe2_actor(p_token);
 if actor.role<>'manager' then raise exception 'Yönetici yetkisi gerekiyor.' using errcode='42501'; end if;
 select (data->>'tableCount')::integer into i from private.cafe2_state where tenant=actor.tenant for update;
 actor=private.cafe2_actor(p_token);
 if actor.role<>'manager' then raise exception 'Yönetici yetkisi gerekiyor.' using errcode='42501'; end if;
 if p_table is null or p_table not between 1 and i then raise exception 'Masa geçersiz.' using errcode='22023'; end if;
 select qr_key into code from private.cafe2_guest_tables where tenant=actor.tenant and table_no=p_table;
 if code is not null and not coalesce(p_rotate,false) then return code; end if;
 code=private.cafe2_key();
 insert into private.cafe2_guest_tables values(actor.tenant,p_table,code) on conflict(tenant,table_no) do update set qr_key=excluded.qr_key;
 return code;
end $$;

create function public.cafe2_guest_menu(p_key text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare t private.cafe2_guest_tables; d jsonb; menu jsonb;
begin
 t=private.cafe2_guest_context(p_key);
 select data into d from private.cafe2_state where tenant=t.tenant;
 select coalesce(jsonb_agg(jsonb_build_object('id',p->>'id','name',p->>'name','price',p->'price','category',p->>'category','icon',p->>'icon',
  'available',coalesce((p->>'stock')::int,1)>0) order by ord),'[]'::jsonb) into menu
 from jsonb_array_elements(d->'products') with ordinality a(p,ord) where (p->>'active')::boolean;
 return jsonb_build_object('name',coalesce(d->>'companyName','Troçki Kafe'),'table',t.table_no,'products',menu);
end $$;

create function public.cafe2_guest_submit(p_key text,p_id uuid,p_items jsonb,p_total bigint) returns text
language plpgsql security definer set search_path='' as $$
declare t private.cafe2_guest_tables; d jsonb; old private.cafe2_guest_orders;
 row jsonb; product jsonb; seen text[]:=array[]::text[]; show_items jsonb:='[]'::jsonb; amount bigint:=0; qty integer;
begin
 t=private.cafe2_guest_context(p_key);
 select data into d from private.cafe2_state where tenant=t.tenant for update;
 t=private.cafe2_guest_context(p_key);
 if p_id is null or jsonb_typeof(p_items) is distinct from 'array' or octet_length(p_items::text)>10000 then
  raise exception 'Sipariş içeriği geçersiz.' using errcode='22023';
 end if;
 if jsonb_array_length(p_items) not between 1 and 25 then raise exception 'Sepette 1–25 farklı ürün olabilir.' using errcode='22023'; end if;
 select * into old from private.cafe2_guest_orders where tenant=t.tenant and id=p_id;
 if found then
  if old.table_no<>t.table_no or old.items<>p_items or p_total is distinct from old.total then
   raise exception 'Sipariş kimliği başka işlemde kullanıldı.' using errcode='22023';
  end if;
  return case when old.status='waiting' and old.created_at<=now()-interval '20 minutes' then 'expired' else old.status end;
 end if;
 if (select count(*) from private.cafe2_guest_orders where tenant=t.tenant and table_no=t.table_no and created_at>now()-interval '1 minute')>=4
 or (select count(*) from private.cafe2_guest_orders where tenant=t.tenant and table_no=t.table_no and status='waiting' and created_at>now()-interval '20 minutes')>=6
 or (select count(*) from private.cafe2_guest_orders where tenant=t.tenant and status='waiting' and created_at>now()-interval '20 minutes')>=100 then
  raise exception 'Kasada bekleyen siparişler var. Biraz sonra yeniden deneyin.' using errcode='22023';
 end if;
 for row in select value from jsonb_array_elements(p_items) loop
  if jsonb_typeof(row) is distinct from 'object' or not private.valid_int(row->'qty',1,20)
    or coalesce(row->>'productId','')='' or (row->>'productId')=any(seen)
    or length(coalesce(row->>'note',''))>180 or coalesce(row->>'note','') ~ '[[:cntrl:]]' then
   raise exception 'Ürün adedi veya notu geçersiz.' using errcode='22023';
  end if;
  select p into product from jsonb_array_elements(d->'products') p where p->>'id'=row->>'productId' and (p->>'active')::boolean;
  qty=(row->>'qty')::integer;
  if product is null or coalesce((product->>'stock')::integer,qty)<qty then raise exception 'Ürün satışa kapalı veya stok yetersiz.' using errcode='22023'; end if;
  seen=array_append(seen,row->>'productId');
  amount=amount+(product->>'price')::bigint*qty;
  show_items=show_items||jsonb_build_array(jsonb_build_object('name',product->>'name','qty',qty,'note',btrim(coalesce(row->>'note',''))));
 end loop;
 if amount is distinct from p_total then raise exception 'Fiyat değişti. Menüyü yenileyin.' using errcode='22023'; end if;
 insert into private.cafe2_guest_orders(tenant,id,table_no,items,display_items,total) values(t.tenant,p_id,t.table_no,p_items,show_items,amount);
 return 'waiting';
end $$;

create function public.cafe2_guest_status(p_key text,p_id uuid) returns text
language plpgsql stable security definer set search_path='' as $$
declare t private.cafe2_guest_tables;
begin
 t=private.cafe2_guest_context(p_key);
 return (select case when status='waiting' and created_at<=now()-interval '20 minutes' then 'expired' else status end
 from private.cafe2_guest_orders where tenant=t.tenant and table_no=t.table_no and id=p_id);
end $$;

create function public.cafe2_guest_queue(p_token text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare actor private.cafe2_staff;
begin
 actor=private.cafe2_actor(p_token);
 if actor.role not in ('manager','cashier') then raise exception 'Kasa yetkisi gerekiyor.' using errcode='42501'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',id,'table',table_no,'items',display_items,'total',total,'createdAt',created_at) order by created_at)
 from private.cafe2_guest_orders where tenant=actor.tenant and status='waiting' and created_at>now()-interval '20 minutes'),'[]'::jsonb);
end $$;

create function public.cafe2_guest_decide(p_token text,p_id uuid,p_accept boolean) returns text
language plpgsql security definer set search_path='' as $$
declare actor private.cafe2_staff; ord private.cafe2_guest_orders; d jsonb; current_total bigint; not_for_sale integer; items_count integer; safe_items jsonb;
begin
 actor=private.cafe2_actor(p_token);
 if actor.role not in ('manager','cashier') then raise exception 'Kasa yetkisi gerekiyor.' using errcode='42501'; end if;
 select data into d from private.cafe2_state where tenant=actor.tenant for update;
 actor=private.cafe2_actor(p_token);
 if actor.role not in ('manager','cashier') then raise exception 'Kasa yetkisi gerekiyor.' using errcode='42501'; end if;
 select * into ord from private.cafe2_guest_orders where tenant=actor.tenant and id=p_id;
 if not found then raise exception 'Sipariş bulunamadı.' using errcode='22023'; end if;
 if ord.status<>'waiting' then return ord.status; end if;
 if ord.created_at<=now()-interval '20 minutes' then return 'expired'; end if;
 if coalesce(p_accept,false) then
  select count(*),coalesce(sum((p->>'price')::bigint*(i->>'qty')::integer),0),
     count(*) filter(where not coalesce((p->>'active')::boolean,false)),
     jsonb_agg(jsonb_build_object('productId',i->>'productId','qty',i->'qty','note',left('QR siparişi' || case when btrim(coalesce(i->>'note',''))<>'' then ': '||btrim(i->>'note') else '' end,300)))
   into items_count,current_total,not_for_sale,safe_items
   from jsonb_array_elements(ord.items) i join jsonb_array_elements(d->'products') p on p->>'id'=i->>'productId';
  if not_for_sale>0 or items_count<>jsonb_array_length(ord.items) or current_total<>ord.total then
   raise exception 'Ürün veya fiyat değişti. Siparişi reddedip müşteriden yeniden göndermesini isteyin.' using errcode='22023';
  end if;
  perform public.cafe2_action(p_token,jsonb_build_object('type','add_order','table',ord.table_no,'items',safe_items),ord.apply_request);
 end if;
 update private.cafe2_guest_orders set status=case when p_accept then 'accepted' else 'rejected' end,decided_at=now()
 where tenant=actor.tenant and id=p_id returning status into ord.status;
 return ord.status;
end $$;
revoke all on function public.cafe2_guest_qr(text,integer,boolean),public.cafe2_guest_menu(text),public.cafe2_guest_submit(text,uuid,jsonb,bigint),public.cafe2_guest_status(text,uuid),public.cafe2_guest_queue(text),public.cafe2_guest_decide(text,uuid,boolean) from public;
grant execute on function public.cafe2_guest_qr(text,integer,boolean),public.cafe2_guest_menu(text),public.cafe2_guest_submit(text,uuid,jsonb,bigint),public.cafe2_guest_status(text,uuid),public.cafe2_guest_queue(text),public.cafe2_guest_decide(text,uuid,boolean) to anon,authenticated;
commit;
