-- Engine V2 installation candidate. Apply ONLY in staging after review.
-- Existing operational tables, functions, orders and queues are not replaced.
begin;
create table private.pf_engine_provider_gate (
 provider text primary key check(provider in ('nvidia','kilo','openrouter')),
 next_at timestamptz not null default '-infinity',
 blocked_until timestamptz not null default '-infinity',
 live_wait_until timestamptz not null default '-infinity',
 strikes integer not null default 0 check(strikes between 0 and 10),
 adaptive_ms integer not null default 500 check(adaptive_ms between 500 and 10000),
 healthy_streak integer not null default 0 check(healthy_streak between 0 and 20),
 token_balance numeric, token_capacity integer, token_updated_at timestamptz,
 reserved_tokens integer not null default 0, lease_model text,
 lease uuid, lease_until timestamptz,
 last_status integer, updated_at timestamptz not null default now()
);
alter table private.pf_engine_provider_gate enable row level security;
revoke all on private.pf_engine_provider_gate from public,anon,authenticated;
grant select,insert,update on private.pf_engine_provider_gate to service_role;
-- Conservative shared gate per provider/account: one upstream request at a time.
-- Lease fencing ensures a late response cannot unlock a newer request.
create function public.pf_engine_provider_acquire(p_provider text,p_interval_ms integer,p_scope text,p_model text,p_estimated_tokens integer,p_rpm integer,p_tpm integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare g private.pf_engine_provider_gate%rowtype; t timestamptz; deadline timestamptz; ticket uuid; balance numeric; spacing integer; reason text;
begin
 if p_provider is null or p_provider not in ('nvidia','kilo','openrouter') or p_interval_ms is null or p_interval_ms not between 500 and 60000 or p_scope is null or p_scope not in ('live','lab') or p_model is null or p_model !~ '^[A-Za-z0-9_./:@+-]{1,200}
 insert into private.pf_engine_provider_gate(provider) values(p_provider) on conflict do nothing;
 select * into g from private.pf_engine_provider_gate where provider=p_provider for update;
 t=clock_timestamp();
 spacing=greatest(p_interval_ms,g.adaptive_ms,case when p_rpm>0 then ceil(60000.0/p_rpm)::integer else 500 end);
 deadline=greatest(g.next_at,g.blocked_until,coalesce(g.lease_until,'-infinity'::timestamptz));
 reason=case when g.blocked_until>t then 'cooldown' when g.lease_until>t then 'capacity' else 'spacing' end;
 if p_scope='lab' and g.live_wait_until>deadline then deadline=g.live_wait_until;reason='live_priority';end if;
 if p_tpm>0 then
  balance=case when g.token_capacity is distinct from p_tpm or g.token_updated_at is null then p_tpm else least(p_tpm,g.token_balance+greatest(0,extract(epoch from t-g.token_updated_at))*p_tpm/60.0) end;
  if balance<p_estimated_tokens then
   if t+make_interval(secs=>((p_estimated_tokens-balance)*60.0/p_tpm)::double precision)>deadline then
    deadline=t+make_interval(secs=>((p_estimated_tokens-balance)*60.0/p_tpm)::double precision);reason='token_budget';
   end if;
  end if;
 else balance=null;end if;
 if deadline>t then
  if p_scope='live' then update private.pf_engine_provider_gate set live_wait_until=t+interval '45 seconds',updated_at=t where provider=p_provider;end if;
  return jsonb_build_object('status','deferred','retryMs',greatest(1,ceil(extract(epoch from deadline-t)*1000)),'reason',reason);
 end if;
 ticket=gen_random_uuid();
 update private.pf_engine_provider_gate set lease=ticket,lease_until=t+interval '100 seconds',live_wait_until=case when p_scope='live' then '-infinity'::timestamptz else live_wait_until end,next_at=t+make_interval(secs=>spacing/1000.0),token_balance=case when p_tpm>0 then balance-p_estimated_tokens end,token_capacity=nullif(p_tpm,0),token_updated_at=t,reserved_tokens=p_estimated_tokens,lease_model=p_model,updated_at=t where provider=p_provider;
 return jsonb_build_object('status','acquired','lease',ticket);
end $$;
create table private.pf_engine_model_usage (
 provider text not null, model text not null, requests bigint not null default 0, successful bigint not null default 0, throttled bigint not null default 0, measured_tokens bigint not null default 0, updated_at timestamptz not null default now(),primary key(provider,model)
);
alter table private.pf_engine_model_usage enable row level security;
revoke all on private.pf_engine_model_usage from public,anon,authenticated;
grant select,insert,update on private.pf_engine_model_usage to service_role;
create function public.pf_engine_provider_release(p_provider text,p_lease uuid,p_status integer,p_retry_ms integer,p_actual_tokens integer,p_quota_reset_ms integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare g private.pf_engine_provider_gate%rowtype; t timestamptz; pause_ms integer; n integer; adaptive integer; streak integer; balance numeric;
begin
 select * into g from private.pf_engine_provider_gate where provider=p_provider for update;
 if not found or g.lease is distinct from p_lease or p_lease is null then return jsonb_build_object('status','stale');end if;
 t=clock_timestamp();n=g.strikes;adaptive=g.adaptive_ms;streak=g.healthy_streak;
 if p_status is null or p_status not between 0 and 599 or (p_actual_tokens is not null and p_actual_tokens not between 0 and 10000000) then raise exception 'Invalid provider result';end if;
 if p_status=429 then
  n=least(10,n+1);adaptive=least(10000,greatest(1000,adaptive*2));streak=0;pause_ms=greatest(least(86400000,greatest(0,coalesce(p_retry_ms,0))),least(900000,60000*power(2,least(n-1,4))::integer));
 elsif p_status between 500 and 599 or p_status=0 then
  n=least(10,n+1);streak=0;pause_ms=least(60000,2000*power(2,least(n-1,5))::integer);
 else
  n=0;pause_ms=0;
  if p_status between 200 and 299 then streak=streak+1;if streak>=10 then adaptive=greatest(500,ceil(adaptive*0.8)::integer);streak=0;end if;else streak=0;end if;
 end if;
 pause_ms=greatest(pause_ms,least(86400000,greatest(0,coalesce(p_quota_reset_ms,0))));
 balance=g.token_balance;
 if g.token_capacity is not null and p_actual_tokens is not null then
  balance=least(g.token_capacity,g.token_balance+greatest(0,extract(epoch from t-g.token_updated_at))*g.token_capacity/60.0+g.reserved_tokens-p_actual_tokens);
 end if;
 insert into private.pf_engine_model_usage(provider,model,requests,successful,throttled,measured_tokens,updated_at) values(p_provider,g.lease_model,1,case when p_status between 200 and 299 then 1 else 0 end,case when p_status=429 then 1 else 0 end,coalesce(p_actual_tokens,0),t)
 on conflict(provider,model) do update set requests=private.pf_engine_model_usage.requests+1,successful=private.pf_engine_model_usage.successful+excluded.successful,throttled=private.pf_engine_model_usage.throttled+excluded.throttled,measured_tokens=private.pf_engine_model_usage.measured_tokens+excluded.measured_tokens,updated_at=t;
 update private.pf_engine_provider_gate set lease=null,lease_until=null,strikes=n,adaptive_ms=adaptive,healthy_streak=streak,token_balance=balance,token_updated_at=case when g.token_capacity is not null and p_actual_tokens is not null then t else g.token_updated_at end,reserved_tokens=0,lease_model=null,last_status=p_status,blocked_until=greatest(blocked_until,t+make_interval(secs=>pause_ms/1000.0)),updated_at=t where provider=p_provider;
 return jsonb_build_object('status','released','cooldownMs',pause_ms,'intervalMs',adaptive);
end $$;
revoke all on function public.pf_engine_provider_acquire(text,integer,text,text,integer,integer,integer),public.pf_engine_provider_release(text,uuid,integer,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.pf_engine_provider_acquire(text,integer,text,text,integer,integer,integer),public.pf_engine_provider_release(text,uuid,integer,integer,integer,integer) to service_role;

create table private.pf_engine_lab_turn (
 run_id uuid not null references public.pf_test_runs(id) on delete cascade,
 scenario_id text not null check(scenario_id ~ '^[a-z0-9_]{1,80}$'),
 next_turn integer not null default 0 check(next_turn between 0 and 14),
 checkpoint jsonb, last_result jsonb, lease uuid, lease_until timestamptz,
 updated_at timestamptz not null default now(),
 primary key(run_id,scenario_id),
 check(checkpoint is null or (jsonb_typeof(checkpoint)='object' and octet_length(checkpoint::text)<=262144))
);
alter table private.pf_engine_lab_turn enable row level security;
revoke all on private.pf_engine_lab_turn from public,anon,authenticated;
grant select,insert,update on private.pf_engine_lab_turn to service_role;
grant usage on schema private to service_role;
create function public.pf_engine_lab_claim(p_run uuid,p_actor uuid,p_scenario text,p_turn integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j private.pf_engine_lab_turn%rowtype; t timestamptz; ticket uuid;
begin
 if p_turn is null or p_turn not between 0 and 13 then raise exception 'Invalid turn';end if;
 if not exists(select 1 from public.pf_test_runs where id=p_run and created_by=p_actor and status='running') then raise exception 'Invalid run';end if;
 insert into private.pf_engine_lab_turn(run_id,scenario_id) values(p_run,p_scenario) on conflict do nothing;
 select * into j from private.pf_engine_lab_turn where run_id=p_run and scenario_id=p_scenario for update;
 t=clock_timestamp();
 if j.next_turn=p_turn+1 and j.last_result is not null then return jsonb_build_object('status','cached','session',j.last_result);end if;
 if j.next_turn<>p_turn then return jsonb_build_object('status','conflict','nextTurn',j.next_turn);end if;
 if j.lease_until>t then return jsonb_build_object('status','busy','retryMs',ceil(extract(epoch from j.lease_until-t)*1000));end if;
 if coalesce((j.checkpoint->>'done')::boolean,false) then return jsonb_build_object('status','conflict','nextTurn',j.next_turn);end if;
 ticket=gen_random_uuid();
 update private.pf_engine_lab_turn set lease=ticket,lease_until=t+interval '150 seconds',updated_at=t where run_id=p_run and scenario_id=p_scenario;
 return jsonb_build_object('status','acquired','lease',ticket,'session',j.checkpoint);
end $$;
create function public.pf_engine_lab_checkpoint(p_run uuid,p_actor uuid,p_scenario text,p_turn integer,p_lease uuid,p_session jsonb,p_complete boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if not exists(select 1 from public.pf_test_runs where id=p_run and created_by=p_actor and status='running') then raise exception 'Invalid run';end if;
 if p_complete is null or p_session is null and p_complete then raise exception 'Invalid checkpoint';end if;
 update private.pf_engine_lab_turn set checkpoint=coalesce(p_session,checkpoint),last_result=case when p_complete then p_session else last_result end,next_turn=next_turn+case when p_complete then 1 else 0 end,lease=null,lease_until=null,updated_at=clock_timestamp()
 where run_id=p_run and scenario_id=p_scenario and next_turn=p_turn and lease=p_lease and lease_until>clock_timestamp();
 get diagnostics n=row_count;
 return jsonb_build_object('status',case when n=1 then 'saved' else 'stale' end);
end $$;
revoke all on function public.pf_engine_lab_claim(uuid,uuid,text,integer),public.pf_engine_lab_checkpoint(uuid,uuid,text,integer,uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.pf_engine_lab_claim(uuid,uuid,text,integer),public.pf_engine_lab_checkpoint(uuid,uuid,text,integer,uuid,jsonb,boolean) to service_role;
-- Save the generated customer message before calling the attendant, without
-- releasing the current lease or advancing the turn.
create function public.pf_engine_lab_stage(p_run uuid,p_actor uuid,p_scenario text,p_turn integer,p_lease uuid,p_session jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $
declare n integer;
begin
 if not exists(select 1 from public.pf_test_runs where id=p_run and created_by=p_actor and status='running') then raise exception 'Invalid run';end if;
 if p_session is null or jsonb_typeof(p_session->'pendingCustomer') is distinct from 'object' then raise exception 'Invalid pending message';end if;
 update private.pf_engine_lab_turn set checkpoint=p_session,updated_at=clock_timestamp()
 where run_id=p_run and scenario_id=p_scenario and next_turn=p_turn and lease=p_lease and lease_until>clock_timestamp();
 get diagnostics n=row_count;
 return jsonb_build_object('status',case when n=1 then 'saved' else 'stale' end);
end $;
revoke all on function public.pf_engine_lab_stage(uuid,uuid,text,integer,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.pf_engine_lab_stage(uuid,uuid,text,integer,uuid,jsonb) to service_role;
create function public.pf_engine_lab_read(p_run uuid,p_actor uuid,p_scenario text)
returns jsonb language sql security invoker set search_path='' as $
 select j.last_result from private.pf_engine_lab_turn j join public.pf_test_runs r on r.id=j.run_id where j.run_id=p_run and r.created_by=p_actor and r.status='running' and j.scenario_id=p_scenario
$;
revoke all on function public.pf_engine_lab_read(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.pf_engine_lab_read(uuid,uuid,text) to service_role;
commit;
 or p_estimated_tokens is null or p_estimated_tokens not between 1 and 1000000 or p_rpm is null or p_rpm not between 0 and 10000 or p_tpm is null or p_tpm not between 0 and 100000000 then raise exception 'Invalid provider gate'; end if;
 if p_tpm>0 and p_estimated_tokens>p_tpm then return jsonb_build_object('status','rejected','reason','request_exceeds_token_budget');end if;
 insert into private.pf_engine_provider_gate(provider) values(p_provider) on conflict do nothing;
 select * into g from private.pf_engine_provider_gate where provider=p_provider for update;
 t=clock_timestamp();
 deadline=greatest(g.next_at,g.blocked_until,coalesce(g.lease_until,'-infinity'::timestamptz));
 if p_scope='lab' then deadline=greatest(deadline,g.live_wait_until);end if;
 if deadline>t then
  if p_scope='live' then update private.pf_engine_provider_gate set live_wait_until=t+interval '45 seconds',updated_at=t where provider=p_provider;end if;
  return jsonb_build_object('status','deferred','retryMs',greatest(1,ceil(extract(epoch from deadline-t)*1000)),'reason',case when g.blocked_until>t then 'cooldown' when p_scope='lab' and g.live_wait_until>t then 'live_priority' else 'capacity' end);
 end if;
 ticket=gen_random_uuid();
 update private.pf_engine_provider_gate set lease=ticket,lease_until=t+interval '100 seconds',live_wait_until=case when p_scope='live' then '-infinity'::timestamptz else live_wait_until end,next_at=t+make_interval(secs=>p_interval_ms/1000.0),updated_at=t where provider=p_provider;
 return jsonb_build_object('status','acquired','lease',ticket);
end $$;
create function public.pf_engine_provider_release(p_provider text,p_lease uuid,p_status integer,p_retry_ms integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare g private.pf_engine_provider_gate%rowtype; t timestamptz; pause_ms integer; n integer;
begin
 select * into g from private.pf_engine_provider_gate where provider=p_provider for update;
 if not found or g.lease is distinct from p_lease or p_lease is null then return jsonb_build_object('status','stale');end if;
 t=clock_timestamp();n=g.strikes;
 if p_status=429 then
  n=least(10,n+1);pause_ms=greatest(least(86400000,greatest(0,coalesce(p_retry_ms,0))),least(900000,60000*power(2,least(n-1,4))::integer));
 elsif p_status between 500 and 599 or p_status=0 then
  n=least(10,n+1);pause_ms=least(60000,2000*power(2,least(n-1,5))::integer);
 else
  n=0;pause_ms=0;
 end if;
 update private.pf_engine_provider_gate set lease=null,lease_until=null,strikes=n,last_status=p_status,blocked_until=greatest(blocked_until,t+make_interval(secs=>pause_ms/1000.0)),updated_at=t where provider=p_provider;
 return jsonb_build_object('status','released','cooldownMs',pause_ms);
end $$;
revoke all on function public.pf_engine_provider_acquire(text,integer,text,text,integer,integer,integer),public.pf_engine_provider_release(text,uuid,integer,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.pf_engine_provider_acquire(text,integer,text,text,integer,integer,integer),public.pf_engine_provider_release(text,uuid,integer,integer,integer,integer) to service_role;

create table private.pf_engine_lab_turn (
 run_id uuid not null references public.pf_test_runs(id) on delete cascade,
 scenario_id text not null check(scenario_id ~ '^[a-z0-9_]{1,80}$'),
 next_turn integer not null default 0 check(next_turn between 0 and 14),
 checkpoint jsonb, last_result jsonb, lease uuid, lease_until timestamptz,
 updated_at timestamptz not null default now(),
 primary key(run_id,scenario_id),
 check(checkpoint is null or (jsonb_typeof(checkpoint)='object' and octet_length(checkpoint::text)<=262144))
);
alter table private.pf_engine_lab_turn enable row level security;
revoke all on private.pf_engine_lab_turn from public,anon,authenticated;
grant select,insert,update on private.pf_engine_lab_turn to service_role;
grant usage on schema private to service_role;
create function public.pf_engine_lab_claim(p_run uuid,p_actor uuid,p_scenario text,p_turn integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j private.pf_engine_lab_turn%rowtype; t timestamptz; ticket uuid;
begin
 if p_turn is null or p_turn not between 0 and 13 then raise exception 'Invalid turn';end if;
 if not exists(select 1 from public.pf_test_runs where id=p_run and created_by=p_actor and status='running') then raise exception 'Invalid run';end if;
 insert into private.pf_engine_lab_turn(run_id,scenario_id) values(p_run,p_scenario) on conflict do nothing;
 select * into j from private.pf_engine_lab_turn where run_id=p_run and scenario_id=p_scenario for update;
 t=clock_timestamp();
 if j.next_turn=p_turn+1 and j.last_result is not null then return jsonb_build_object('status','cached','session',j.last_result);end if;
 if j.next_turn<>p_turn then return jsonb_build_object('status','conflict','nextTurn',j.next_turn);end if;
 if j.lease_until>t then return jsonb_build_object('status','busy','retryMs',ceil(extract(epoch from j.lease_until-t)*1000));end if;
 if coalesce((j.checkpoint->>'done')::boolean,false) then return jsonb_build_object('status','conflict','nextTurn',j.next_turn);end if;
 ticket=gen_random_uuid();
 update private.pf_engine_lab_turn set lease=ticket,lease_until=t+interval '150 seconds',updated_at=t where run_id=p_run and scenario_id=p_scenario;
 return jsonb_build_object('status','acquired','lease',ticket,'session',j.checkpoint);
end $$;
create function public.pf_engine_lab_checkpoint(p_run uuid,p_actor uuid,p_scenario text,p_turn integer,p_lease uuid,p_session jsonb,p_complete boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if not exists(select 1 from public.pf_test_runs where id=p_run and created_by=p_actor and status='running') then raise exception 'Invalid run';end if;
 if p_complete is null or p_session is null and p_complete then raise exception 'Invalid checkpoint';end if;
 update private.pf_engine_lab_turn set checkpoint=coalesce(p_session,checkpoint),last_result=case when p_complete then p_session else last_result end,next_turn=next_turn+case when p_complete then 1 else 0 end,lease=null,lease_until=null,updated_at=clock_timestamp()
 where run_id=p_run and scenario_id=p_scenario and next_turn=p_turn and lease=p_lease and lease_until>clock_timestamp();
 get diagnostics n=row_count;
 return jsonb_build_object('status',case when n=1 then 'saved' else 'stale' end);
end $$;
revoke all on function public.pf_engine_lab_claim(uuid,uuid,text,integer),public.pf_engine_lab_checkpoint(uuid,uuid,text,integer,uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.pf_engine_lab_claim(uuid,uuid,text,integer),public.pf_engine_lab_checkpoint(uuid,uuid,text,integer,uuid,jsonb,boolean) to service_role;
-- Save the generated customer message before calling the attendant, without
-- releasing the current lease or advancing the turn.
create function public.pf_engine_lab_stage(p_run uuid,p_actor uuid,p_scenario text,p_turn integer,p_lease uuid,p_session jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $
declare n integer;
begin
 if not exists(select 1 from public.pf_test_runs where id=p_run and created_by=p_actor and status='running') then raise exception 'Invalid run';end if;
 if p_session is null or jsonb_typeof(p_session->'pendingCustomer') is distinct from 'object' then raise exception 'Invalid pending message';end if;
 update private.pf_engine_lab_turn set checkpoint=p_session,updated_at=clock_timestamp()
 where run_id=p_run and scenario_id=p_scenario and next_turn=p_turn and lease=p_lease and lease_until>clock_timestamp();
 get diagnostics n=row_count;
 return jsonb_build_object('status',case when n=1 then 'saved' else 'stale' end);
end $;
revoke all on function public.pf_engine_lab_stage(uuid,uuid,text,integer,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.pf_engine_lab_stage(uuid,uuid,text,integer,uuid,jsonb) to service_role;
create function public.pf_engine_lab_read(p_run uuid,p_actor uuid,p_scenario text)
returns jsonb language sql security invoker set search_path='' as $
 select j.last_result from private.pf_engine_lab_turn j join public.pf_test_runs r on r.id=j.run_id where j.run_id=p_run and r.created_by=p_actor and r.status='running' and j.scenario_id=p_scenario
$;
revoke all on function public.pf_engine_lab_read(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.pf_engine_lab_read(uuid,uuid,text) to service_role;
commit;
