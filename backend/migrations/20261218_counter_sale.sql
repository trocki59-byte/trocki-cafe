-- Record a paid walk-up sale atomically, without occupying a table.
begin;
create or replace function public.cafe2_counter_sale(p_token text,a jsonb,request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 person private.cafe2_staff; s jsonb; previous private.cafe2_requests;
 entry jsonb; product jsonb; items jsonb:='[]'::jsonb; bill jsonb;
 sale_total bigint:=0; stamp text; method text:=a->>'method';
begin
 person=private.cafe2_actor(p_token);
 if person.role not in ('manager','cashier') then raise exception 'Tezgâh satışı için Kasiyer veya Yönetici yetkisi gerekli.' using errcode='42501'; end if;
 select data into s from private.cafe2_state where tenant=person.tenant for update;
 person=private.cafe2_actor(p_token);
 if person.role not in ('manager','cashier') then raise exception 'Tezgâh satışı için Kasiyer veya Yönetici yetkisi gerekli.' using errcode='42501'; end if;
 if request_id is null or a->>'type' is distinct from 'counter_sale'
    or octet_length(a::text)>45000 or coalesce(method,'') not in ('cash','card')
    or jsonb_typeof(a->'items') is distinct from 'array' then
  raise exception 'Satış bilgilerini kontrol edin.' using errcode='22023';
 end if;
 if jsonb_array_length(a->'items') not between 1 and 100 then
  raise exception 'Satış sepeti boş veya çok büyük.' using errcode='22023';
 end if;
 select * into previous from private.cafe2_requests where tenant=person.tenant and id=request_id;
 if found then
  if previous.actor<>person.id or previous.action<>a then raise exception 'İşlem kimliği başka işlemde kullanıldı.' using errcode='22023'; end if;
  return public.cafe2_snapshot(p_token);
 end if;
 for entry in select value from jsonb_array_elements(a->'items') loop
  select value into product from jsonb_array_elements(s->'products')
   where value->>'id'=entry->>'productId' and (value->>'active')::boolean;
  if product is null or not private.valid_int(entry->'qty',1,99) or length(coalesce(entry->>'note',''))>300 then
   raise exception 'Ürün, adet veya not geçersiz.' using errcode='22023';
  end if;
  s=private.cafe2_stock_delta(s,product->>'id',-(entry->>'qty')::int);
  sale_total=sale_total+(product->>'price')::bigint*(entry->>'qty')::bigint;
  items=items||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'productId',product->>'id','name',product->>'name','price',product->'price','qty',entry->'qty','note',btrim(coalesce(entry->>'note','')),'createdBy',person.id,'createdByName',person.name));
 end loop;
 if sale_total<1 or not private.valid_int(a->'expectedTotal',sale_total,sale_total) then
  raise exception 'Tutar değişti. Sepeti yeniden kontrol edin.' using errcode='22023';
 end if;
 stamp=to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
 bill=jsonb_build_object('id',request_id,'table',null,'items',items,'openedAt',stamp,'closedAt',stamp,
  'payments',jsonb_build_array(jsonb_build_object('id',request_id,'amount',sale_total,'method',method,'at',stamp,'createdBy',person.id,'createdByName',person.name)));
 update private.cafe2_state set data=jsonb_set(s,'{bills}',(s->'bills')||jsonb_build_array(bill)) where tenant=person.tenant;
 insert into private.cafe2_requests(tenant,id,actor,action) values(person.tenant,request_id,person.id,a);
 return public.cafe2_snapshot(p_token);
end $$;
revoke all on function public.cafe2_counter_sale(text,jsonb,uuid) from public;
grant execute on function public.cafe2_counter_sale(text,jsonb,uuid) to anon,authenticated;
commit;
