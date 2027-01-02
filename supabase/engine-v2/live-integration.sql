-- Engine V2 live integration candidate. Requires install.sql, staging only.
-- Keep the existing queue and order transaction. No message replay after send
-- or order commit; defer only before any external side effect.
begin;
alter table private.pf_inbox add column not_before timestamptz not null default '-infinity';
alter table private.pf_inbox add column engine_lease uuid;
alter table private.pf_inbox add column engine_deferrals integer not null default 0 check(engine_deferrals between 0 and 6);
create index pf_inbox_engine_ready_idx on private.pf_inbox(jid,not_before) where status='queued';

-- Guard against applying this patch to an unexpected baseline.
do $patch$
declare definition text; old_text text; new_text text;
begin
 definition=pg_get_functiondef('private.pf_queue_v1(text,jsonb)'::regprocedure);
 old_text=$old$and not exists(select 1 from private.pf_inbox w where w.jid=q.jid and w.status='processing')$old$;
 new_text=old_text||$new$
   and not exists(select 1 from private.pf_inbox w where w.jid=q.jid and w.status='queued' and w.not_before>clock_timestamp())$new$;
 if position(old_text in definition)=0 or position('w.not_before>clock_timestamp()' in definition)>0 then raise exception 'Unexpected queue baseline';end if;
 execute replace(definition,old_text,new_text);
end $patch$;

-- Fence newly claimed V2 batches, preserving old workers during rollout.
do $patch$
declare definition text; old_text text; new_text text;
begin
 definition=pg_get_functiondef('private.pf_queue_v1(text,jsonb)'::regprocedure);
 old_text=$old$update private.pf_inbox set status='processing',batch_id=b,lease_until=now()+interval '4 minutes' where event_id=any(ids);$old$;
 new_text=$new$o=case when p_data->>'engine_v2'='true' then gen_random_uuid() else null end;
  update private.pf_inbox set status='processing',batch_id=b,lease_until=now()+interval '4 minutes',engine_lease=o where event_id=any(ids);$new$;
 if position(old_text in definition)=0 then raise exception 'Unexpected queue claim baseline';end if;
 definition=replace(definition,old_text,new_text);
 old_text=$old$return jsonb_build_object('status','ready','batch',b,'entries',entries);$old$;
 new_text=$new$return jsonb_build_object('status','ready','batch',b,'entries',entries,'lease',o);$new$;
 if position(old_text in definition)=0 then raise exception 'Unexpected queue result baseline';end if;
 definition=replace(definition,old_text,new_text);
 old_text=$old$where batch_id=b and status='processing';$old$;
 new_text=$new$where batch_id=b and status='processing' and (engine_lease::text=p_data->>'lease' or (engine_lease is null and p_data->>'lease' is null));$new$;
 if position(old_text in definition)=0 then raise exception 'Unexpected queue completion baseline';end if;
 execute replace(definition,old_text,new_text);
end $patch$;

create function private.pf_engine_live_defer(p_id bigint,p_event text,p_retry_ms integer,p_lease uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare n integer; wait_ms integer;
begin
 perform pg_advisory_xact_lock(6042501);
 if p_lease is null or p_retry_ms is null or p_retry_ms<0 then raise exception 'Invalid defer interval';end if;
 if not exists(select 1 from private.pf_threads where conversation_id=p_id and busy_event=p_event and busy_until>now())
 or not exists(select 1 from public.pf_message_events where external_id=p_event and conversation_id=p_id and status='pending' and order_id is null)
 or not exists(select 1 from private.pf_inbox where batch_id=p_event and status='processing' and engine_lease=p_lease and payload is not null and lease_until>now()) then
  return jsonb_build_object('status','unsafe');
 end if;
 if exists(select 1 from private.pf_inbox where batch_id=p_event and status='processing' and engine_deferrals>=6) then return jsonb_build_object('status','exhausted');end if;
 wait_ms=greatest(1000,least(86400000,p_retry_ms));
 -- No customer-visible reply, stock mutation or order has occurred at this point.
 -- Clear only this reserved pending event so begin() can acquire it again.
 delete from public.pf_message_events where external_id=p_event and conversation_id=p_id and status='pending' and order_id is null;
 get diagnostics n=row_count;
 if n<>1 then raise exception 'Pending event changed';end if;
 update private.pf_threads set busy_event=null,busy_until=null,busy_test_mode=null where conversation_id=p_id and busy_event=p_event;
 update private.pf_inbox set status='queued',batch_id=null,lease_until=null,engine_lease=null,not_before=clock_timestamp()+make_interval(secs=>wait_ms/1000.0),engine_deferrals=engine_deferrals+1,result='provider_deferred' where batch_id=p_event and status='processing' and engine_lease=p_lease;
 return jsonb_build_object('status','deferred','retryMs',wait_ms);
end $$;
revoke all on function private.pf_engine_live_defer(bigint,text,integer,uuid) from public,anon,authenticated;
grant execute on function private.pf_engine_live_defer(bigint,text,integer,uuid) to service_role;
create function public.pf_engine_live_defer(p_id bigint,p_event text,p_retry_ms integer,p_lease uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select private.pf_engine_live_defer(p_id,p_event,p_retry_ms,p_lease)
$$;
revoke all on function public.pf_engine_live_defer(bigint,text,integer,uuid) from public,anon,authenticated;
grant execute on function public.pf_engine_live_defer(bigint,text,integer,uuid) to service_role;

-- Preserve all existing server-side approval, catalog and transaction checks.
-- Fix only the contradictory Pix timing guard.
do $patch$
declare definition text; old_text text; new_text text;
begin
 definition=pg_get_functiondef('private.pf_service_event(text,jsonb)'::regprocedure);
 old_text=$old$if d->>'method'='Pix' and d->>'pixTiming' is distinct from 'delivery' then raise exception 'Pix somente na entrega ou retirada';end if;$old$;
 new_text=$new$if d->>'method'='Pix' and d->>'pixTiming' is distinct from (case mode_v when 'delivery' then 'delivery' when 'pickup' then 'pickup' when 'dine_in' then 'establishment' end) then raise exception 'Pix somente na entrega ou no estabelecimento';end if;$new$;
 if position(old_text in definition)=0 then raise exception 'Unexpected confirmation baseline';end if;
 execute replace(definition,old_text,new_text);
end $patch$;
commit;
