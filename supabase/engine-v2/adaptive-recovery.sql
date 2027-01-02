-- Additive lab-only upgrade. Existing provider budgets, leases and cooldowns are retained.
begin;
alter table private.pf_engine_provider_gate drop constraint pf_engine_provider_gate_adaptive_ms_check;
alter table private.pf_engine_provider_gate add constraint pf_engine_provider_gate_adaptive_ms_check check(adaptive_ms between 500 and 60000);
alter table private.pf_engine_provider_gate add column last_spacing_ms integer not null default 1000 check(last_spacing_ms between 500 and 60000);
create or replace function public.pf_engine_provider_acquire(p_provider text,p_interval_ms integer,p_scope text,p_model text,p_estimated_tokens integer,p_rpm integer,p_tpm integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare g private.pf_engine_provider_gate%rowtype; t timestamptz; deadline timestamptz; ticket uuid; balance numeric; spacing integer; reason text;
begin
 if p_provider is null or p_provider not in ('nvidia','kilo','openrouter') or p_interval_ms is null or p_interval_ms not between 500 and 60000 or p_scope is null or p_scope not in ('live','lab') or p_model is null or p_model !~ '^[A-Za-z0-9_./:@+-]{1,200}$' or p_estimated_tokens is null or p_estimated_tokens not between 1 and 1000000 or p_rpm is null or p_rpm not between 0 and 10000 or p_tpm is null or p_tpm not between 0 and 100000000 then raise exception 'Invalid provider gate'; end if;
 if p_tpm>0 and p_estimated_tokens>p_tpm then return jsonb_build_object('status','rejected','reason','request_exceeds_token_budget');end if;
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
 update private.pf_engine_provider_gate set lease=ticket,lease_until=t+interval '100 seconds',live_wait_until=case when p_scope='live' then '-infinity'::timestamptz else live_wait_until end,last_spacing_ms=spacing,next_at=t+make_interval(secs=>spacing/1000.0),token_balance=case when p_tpm>0 then balance-p_estimated_tokens end,token_capacity=nullif(p_tpm,0),token_updated_at=t,reserved_tokens=p_estimated_tokens,lease_model=p_model,updated_at=t where provider=p_provider;
 return jsonb_build_object('status','acquired','lease',ticket);
end $$;
create or replace function public.pf_engine_provider_release(p_provider text,p_lease uuid,p_status integer,p_retry_ms integer,p_actual_tokens integer,p_quota_reset_ms integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare g private.pf_engine_provider_gate%rowtype; t timestamptz; pause_ms integer; n integer; adaptive integer; streak integer; balance numeric;
begin
 select * into g from private.pf_engine_provider_gate where provider=p_provider for update;
 if not found or g.lease is distinct from p_lease or p_lease is null then return jsonb_build_object('status','stale');end if;
 t=clock_timestamp();n=g.strikes;adaptive=g.adaptive_ms;streak=g.healthy_streak;
 if p_status is null or p_status not between 0 and 599 or (p_actual_tokens is not null and p_actual_tokens not between 0 and 10000000) then raise exception 'Invalid provider result';end if;
 if p_status=429 then
  n=least(10,n+1);adaptive=least(60000,greatest(15000,g.last_spacing_ms*2,adaptive*2));streak=0;pause_ms=greatest(least(86400000,greatest(0,coalesce(p_retry_ms,0))),least(900000,60000*power(2,least(n-1,4))::integer));
 elsif p_status between 500 and 599 or p_status=0 then
  n=least(10,n+1);streak=0;pause_ms=least(60000,2000*power(2,least(n-1,5))::integer);
 else
  n=0;pause_ms=0;
  if p_status between 200 and 299 then streak=streak+1;if streak>=20 then adaptive=greatest(500,ceil(adaptive*0.9)::integer);streak=0;end if;else streak=0;end if;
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
commit;
