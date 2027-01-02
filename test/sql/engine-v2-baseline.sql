-- Minimal disposable schema matching the contracts of the current production
-- functions. No production data, credentials, outbound integrations or network.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema private;
grant usage on schema public,private to service_role;
create table public.pf_test_runs(id uuid primary key,created_by uuid not null,status text not null);
create table public.pf_message_events(external_id text primary key,conversation_id bigint,status text,order_id bigint);
create table private.pf_threads(conversation_id bigint primary key,busy_event text,busy_until timestamptz,busy_test_mode boolean);
create table private.pf_inbox(event_id text primary key,jid text,payload jsonb,status text default 'queued',batch_id text,lease_until timestamptz,result text);
grant select,insert,update,delete on all tables in schema public,private to service_role;

create function private.pf_queue_v1(p_op text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $fixture$
declare b text; j text; ids text[]; entries jsonb; o uuid;
begin
 if p_op='claim' then
  select q.jid into j from private.pf_inbox q where q.status='queued'
  and not exists(select 1 from private.pf_inbox w where w.jid=q.jid and w.status='processing') order by q.event_id limit 1;
  if not found then return jsonb_build_object('status','idle');end if;
  select event_id into b from private.pf_inbox where jid=j and status='queued' order by event_id limit 1;
  select array_agg(event_id),jsonb_agg(payload) into ids,entries from private.pf_inbox where event_id=b;
  update private.pf_inbox set status='processing',batch_id=b,lease_until=now()+interval '4 minutes' where event_id=any(ids);
  return jsonb_build_object('status','ready','batch',b,'entries',entries);
 elsif p_op='complete' then
  b=p_data->>'batch';
  if p_data->>'result'='busy' then update private.pf_inbox set status='queued',batch_id=null,lease_until=null where batch_id=b and status='processing';
  else update private.pf_inbox set status='done',payload=null,lease_until=null where batch_id=b and status='processing';end if;
  return jsonb_build_object('ok',true);
 end if;
 return jsonb_build_object('status','ignored');
end $fixture$;
create function private.pf_service_event(p_operation text,p_data jsonb) returns jsonb language plpgsql security definer set search_path='' as $fixture$
declare d jsonb:=p_data;mode_v text:=p_data->>'mode';
begin
 if d->>'method'='Pix' and d->>'pixTiming' is distinct from 'delivery' then raise exception 'Pix somente na entrega ou retirada';end if;
 return jsonb_build_object('status','ready');
end $fixture$;
insert into public.pf_test_runs values('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','running');
