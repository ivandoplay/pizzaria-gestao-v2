-- Execute after install.sql and live-integration.sql in disposable PostgreSQL.
set role service_role;
do $test$
declare a jsonb;b jsonb;c jsonb; lease uuid; old_lease uuid; run_id uuid:='10000000-0000-4000-8000-000000000001'; actor_id uuid:='20000000-0000-4000-8000-000000000001';
begin
 if (public.pf_engine_lab_ready()->>'schemaVersion')::int<>2 then raise exception 'readiness';end if;
 a=public.pf_engine_provider_acquire('nvidia',500,'lab','test/model',100,0,1000);
 if a->>'status'<>'acquired' then raise exception 'initial claim %',a;end if;
 lease=(a->>'lease')::uuid;old_lease=lease;
 b=public.pf_engine_provider_acquire('nvidia',500,'lab','test/model',100,0,1000);
 if b->>'status'<>'deferred' or b->>'reason'<>'capacity' then raise exception 'lease overlap %',b;end if;
 b=public.pf_engine_provider_release('nvidia',lease,429,90000,null,0);
 if (b->>'cooldownMs')::int<90000 or (b->>'intervalMs')::int<>15000 then raise exception 'rate limit %',b;end if;
 b=public.pf_engine_provider_acquire('nvidia',500,'lab','test/model',100,0,1000);
 if b->>'reason'<>'cooldown' then raise exception 'cooldown %',b;end if;
 a=public.pf_engine_provider_acquire('kilo',500,'lab','test/model',100,0,1000);
 if a->>'status'<>'acquired' then raise exception 'isolated provider %',a;end if;
 lease=(a->>'lease')::uuid;
 if public.pf_engine_provider_release('kilo',old_lease,200,0,80,0)->>'status'<>'stale' then raise exception 'stale lease';end if;
 b=public.pf_engine_provider_release('kilo',lease,200,0,80,0);
 if b->>'status'<>'released' then raise exception 'release %',b;end if;
 if not exists(select 1 from private.pf_engine_model_usage where provider='kilo' and model='test/model' and requests=1 and measured_tokens=80) then raise exception 'usage reconciliation';end if;
 b=public.pf_engine_provider_acquire('openrouter',500,'lab','test/model',1001,0,1000);
 if b->>'status'<>'rejected' then raise exception 'oversized token budget %',b;end if;
 a=public.pf_engine_lab_claim(run_id,actor_id,'checkout',0);
 if a->>'status'<>'acquired' then raise exception 'turn claim %',a;end if;
 lease=(a->>'lease')::uuid;
 if public.pf_engine_lab_claim(run_id,actor_id,'checkout',0)->>'status'<>'busy' then raise exception 'turn overlap';end if;
 b=public.pf_engine_lab_stage(run_id,actor_id,'checkout',0,lease,'{"pendingCustomer":{"reply":"Teste"}}');
 if b->>'status'<>'saved' then raise exception 'stage %',b;end if;
 b=public.pf_engine_lab_checkpoint(run_id,actor_id,'checkout',0,lease,null,false,'{"customer":1}');
 if b->>'status'<>'saved' then raise exception 'defer checkpoint %',b;end if;
 a=public.pf_engine_lab_claim(run_id,actor_id,'checkout',0);
 if a->'session'->'pendingCustomer'->>'reply'<>'Teste' then raise exception 'pending message lost %',a;end if;
 lease=(a->>'lease')::uuid;
 b=public.pf_engine_lab_checkpoint(run_id,actor_id,'checkout',0,lease,'{"done":true,"cart":{"phase":"confirmed"}}',true,'{"attendant":1}');
 if b->>'status'<>'saved' then raise exception 'complete checkpoint %',b;end if;
 b=public.pf_engine_lab_claim(run_id,actor_id,'checkout',0);
 if b->>'status'<>'cached' or b->'session'->'cart'->>'phase'<>'confirmed' then raise exception 'cached result %',b;end if;
 c=public.pf_engine_lab_progress(run_id,actor_id,'checkout');
 if (c->>'nextTurn')::int<>1 or (c->'calls'->>'customer')::int<>1 or (c->'calls'->>'attendant')::int<>1 then raise exception 'progress %',c;end if;
 if public.pf_engine_lab_progress(run_id,'20000000-0000-4000-8000-000000000002','checkout') is not null then raise exception 'cross actor progress';end if;
end $test$;
reset role;
do $test$
declare a jsonb;b jsonb;lease uuid;old_lease uuid;
begin
 if has_function_privilege('anon','public.pf_engine_lab_ready()','execute') or has_function_privilege('authenticated','public.pf_engine_provider_acquire(text,integer,text,text,integer,integer,integer)','execute') then raise exception 'public RPC exposed';end if;
 insert into private.pf_inbox(event_id,jid,payload) values('event-one','test-jid','{"text":"Teste"}');
 a=private.pf_queue_v1('claim','{"engine_v2":true}');lease=(a->>'lease')::uuid;old_lease=lease;
 if lease is null then raise exception 'missing queue fence';end if;
 insert into private.pf_threads values(1,'event-one',now()+interval '3 minutes',false);
 insert into public.pf_message_events values('event-one',1,'pending',null);
 b=private.pf_engine_live_defer(1,'event-one',1000,gen_random_uuid());
 if b->>'status'<>'unsafe' then raise exception 'unfenced defer %',b;end if;
 b=private.pf_engine_live_defer(1,'event-one',1000,lease);
 if b->>'status'<>'deferred' then raise exception 'defer %',b;end if;
 if exists(select 1 from public.pf_message_events where external_id='event-one') then raise exception 'pending event not released';end if;
 if private.pf_queue_v1('claim','{"engine_v2":true}')->>'status'<>'idle' then raise exception 'not_before ignored';end if;
 update private.pf_inbox set not_before=clock_timestamp()-interval '1 second' where event_id='event-one';
 a=private.pf_queue_v1('claim','{"engine_v2":true}');lease=(a->>'lease')::uuid;
 if lease is null or lease=old_lease then raise exception 'lease not rotated';end if;
 perform private.pf_queue_v1('complete',jsonb_build_object('batch','event-one','result','done','lease',old_lease));
 if not exists(select 1 from private.pf_inbox where event_id='event-one' and status='processing') then raise exception 'stale complete mutated queue';end if;
 perform private.pf_queue_v1('complete',jsonb_build_object('batch','event-one','result','done','lease',lease));
 if not exists(select 1 from private.pf_inbox where event_id='event-one' and status='done') then raise exception 'valid complete failed';end if;
 if private.pf_service_event('commit_cart','{"method":"Pix","mode":"pickup","pixTiming":"pickup"}')->>'status'<>'ready' then raise exception 'pickup Pix';end if;
 if private.pf_service_event('commit_cart','{"method":"Pix","mode":"dine_in","pixTiming":"establishment"}')->>'status'<>'ready' then raise exception 'dine-in Pix';end if;
 begin
  perform private.pf_service_event('commit_cart','{"method":"Pix","mode":"pickup","pixTiming":"delivery"}');
  raise exception 'wrong Pix accepted';
 exception when raise_exception then
  if SQLERRM='wrong Pix accepted' then raise;end if;
 end;
end $test$;
select 'Engine V2 SQL contracts passed' result;
