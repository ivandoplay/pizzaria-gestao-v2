create extension if not exists pg_cron;
create extension if not exists pg_net;
-- The queue scheduler is called only by the database scheduler, never the public API.
create or replace function private.pf_queue_tick() returns void language plpgsql security definer set search_path='' as $$
declare k text; cfg jsonb;
begin
 if not exists(select 1 from private.pf_inbox where status='queued' or (status='processing' and lease_until<now())) and not exists(select 1 from private.pf_alerts where (status='pending' and created_at>now()-interval '12 hours' and (select alert_recipient<>'' from private.pf_config where id)) or (status='sending' and lease_until<now())) then return;end if;
 cfg=private.pf_service_config();k=cfg->>'WEBHOOK_SECRET';
 if length(k)<32 then return;end if;
 perform net.http_post(url:='https://zazwnxzwfnsetkfzbual.supabase.co/functions/v1/pizza-flow-whatsapp',body:='{"instance":"pizzaflow","event":"pf.queue.drain"}'::jsonb,headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||k),timeout_milliseconds:=100000);
end $$;
revoke all on function private.pf_queue_tick() from public,anon,authenticated;
revoke all on net.http_request_queue,net._http_response from public,anon,authenticated;
select cron.schedule('pizza-flow-whatsapp-queue','* * * * *','select private.pf_queue_tick()');
