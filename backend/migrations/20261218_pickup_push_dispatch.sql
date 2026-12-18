begin;
create extension if not exists pg_cron;
create extension if not exists pg_net;
create function private.cafe2_pickup_push_kick() returns void language plpgsql security definer set search_path='' as $$
declare secret text;
begin
 if exists(select 1 from private.cafe2_pickup_push
  where available_at<=now() and sent_at is null and attempts<6 and created_at>now()-interval '2 hours') then
  select worker_key into secret from private.cafe2_pickup_push_config where singleton;
  perform net.http_post(
   url:='https://stpusxgkmfdgczjmzxgw.supabase.co/functions/v1/cafe-pickup-push',
   body:=jsonb_build_object('action','dispatch'),
   headers:=jsonb_build_object('Content-Type','application/json','X-Cafe-Push-Worker',secret),
   timeout_milliseconds:=15000
  );
 end if;
end $$;
revoke all on function private.cafe2_pickup_push_kick() from public,anon,authenticated;

-- pg_net starts the HTTPS request after the transaction commits. A transport
-- problem must never prevent the cashier from marking a pickup ready.
create function private.cafe2_pickup_push_wake() returns trigger language plpgsql security definer set search_path='' as $$
begin
 begin
  perform private.cafe2_pickup_push_kick();
 exception when others then
  raise warning 'Pickup notification wake deferred; scheduled retry remains available';
 end;
 return null;
end $$;
revoke all on function private.cafe2_pickup_push_wake() from public,anon,authenticated;
create trigger cafe2_pickup_push_z_wake after update of status on private.cafe2_pickup_orders
for each row when(new.status='ready' and old.status is distinct from new.status)
execute function private.cafe2_pickup_push_wake();
create trigger cafe2_pickup_push_wake after insert on private.cafe2_pickup_push
for each row when(new.available_at is not null)
execute function private.cafe2_pickup_push_wake();
select cron.schedule('cafe2-pickup-push-delivery','* * * * *','select private.cafe2_pickup_push_kick()');
select cron.schedule('cafe2-pickup-push-cleanup','23 3 * * *','delete from private.cafe2_pickup_push where created_at < now()-interval ''1 day''');
commit;
