-- Align the live AI motor with the autonomous multi-provider runtime.
-- Preserve existing orders, carts, conversation history, and fulfillment rules.
begin;
alter table private.pf_config drop constraint if exists pf_ai_policy_valid;
update private.pf_config set ai_policy=ai_policy-'handoff_after' where ai_policy ? 'handoff_after';
alter table private.pf_config alter column ai_policy set default
 '{"semantic":true,"knowledge":true,"recommendations":true,"memory":false,"provider_attempts":3}'::jsonb;
alter table private.pf_config add constraint pf_ai_policy_valid check (
 jsonb_typeof(ai_policy)='object'
 and ai_policy ?& array['semantic','knowledge','recommendations','memory','provider_attempts']
 and (ai_policy - array['semantic','knowledge','recommendations','memory','provider_attempts'])='{}'::jsonb
 and jsonb_typeof(ai_policy->'semantic')='boolean'
 and jsonb_typeof(ai_policy->'knowledge')='boolean'
 and jsonb_typeof(ai_policy->'recommendations')='boolean'
 and jsonb_typeof(ai_policy->'memory')='boolean'
 and ai_policy->'provider_attempts' in ('1'::jsonb,'2'::jsonb,'3'::jsonb)
 and ai_policy_version>=1
);

alter table private.pf_config drop constraint if exists pf_config_provider_check;
alter table private.pf_config drop constraint if exists pf_config_fallback_check;
update private.pf_config set
 provider=case when provider in ('nvidia','kilo','openrouter') then provider else 'nvidia' end,
 fallback=case when provider='nvidia' then 'kilo' when provider='kilo' then 'nvidia' else 'nvidia' end,
 fallback_routes='{}'::jsonb
where id;
alter table private.pf_config add constraint pf_config_provider_check check (provider in ('nvidia','kilo','openrouter'));
alter table private.pf_config add constraint pf_config_fallback_check check (fallback in ('','nvidia','kilo','openrouter') and (fallback='' or fallback<>provider));
alter table private.pf_config alter column provider set default 'nvidia';
alter table private.pf_config alter column fallback set default '';
alter table private.pf_config alter column fallback_routes set default '{}'::jsonb;

do $migration$
declare
 d text:=pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
 old_provider text:=$old$if coalesce(p_payload->>'provider','') not in ('gemini','nvidia','groq','openrouter','kilo') or coalesce(p_payload->>'fallback','') not in ('none','gemini','nvidia','groq','openrouter','kilo') then raise exception 'Provedor inválido';end if;$old$;
 new_provider text:=$new$if coalesce(p_payload->>'provider','') not in ('nvidia','kilo','openrouter') or coalesce(p_payload->>'fallback','') not in ('','nvidia','kilo','openrouter') or (coalesce(p_payload->>'fallback','')<>'' and p_payload->>'fallback'=p_payload->>'provider') then raise exception 'Provedor inválido';end if;$new$;
 old_routes text:=$old$if p_payload?'fallback_routes' and (jsonb_typeof(p_payload->'fallback_routes') is distinct from 'object' or coalesce(p_payload->'fallback_routes'->>'gemini','') not in ('nvidia','groq') or coalesce(p_payload->'fallback_routes'->>'nvidia','') not in ('gemini','groq') or coalesce(p_payload->'fallback_routes'->>'groq','') not in ('gemini','nvidia')) then raise exception 'Contingência inválida';end if;$old$;
 new_routes text:=$new$if p_payload?'fallback_routes' and (jsonb_typeof(p_payload->'fallback_routes') is distinct from 'object' or exists(select 1 from jsonb_each_text(p_payload->'fallback_routes') r where r.key not in ('nvidia','kilo','openrouter') or r.value not in ('','nvidia','kilo','openrouter') or r.key=r.value)) then raise exception 'Contingência inválida';end if;$new$;
 old_handoff text:=$old$when 'handoffSettings' then perform private.require_role('admin'); if (p_payload->>'hours')::integer not between 1 and 48 then raise exception 'Pausa inválida';end if; update private.pf_config set alert_recipient=left(coalesce(p_payload->>'recipient',''),40),human_pause_hours=(p_payload->>'hours')::integer where id;$old$;
 new_handoff text:=$new$when 'handoffSettings' then raise exception 'Atendimento manual desativado';$new$;
begin
 if position(old_provider in d)=0 then raise exception 'Provider guard drift';end if;
 if position(old_routes in d)=0 then raise exception 'Fallback guard drift';end if;
 if position(old_handoff in d)=0 then raise exception 'Legacy handoff settings drift';end if;
 d:=replace(d,old_provider,new_provider);
 d:=replace(d,old_routes,new_routes);
 d:=replace(d,old_handoff,new_handoff);
 execute d;
end
$migration$;

do $migration$
declare
 d text:=pg_get_functiondef('private.pf_service_event(text,jsonb)'::regprocedure);
 old_stale text:=$old$   update public.pf_message_events set status='error',finished_at=now() where external_id=t.busy_event and status='pending';
   update public.pf_conversations set paused=true where id=c.id; c.paused=true;
   update private.pf_threads set busy_event=null,busy_until=null,draft=null,pause_until=now()+make_interval(hours=>pause_hours) where conversation_id=c.id;
   perform private.pf_register_alert(c.id,'Processamento interrompido; confira o pedido antes de retomar.');$old$;
 new_stale text:=$new$   update public.pf_message_events set status='error',finished_at=now() where external_id=t.busy_event and status='pending';
   update private.pf_threads set busy_event=null,busy_until=null,busy_test_mode=null where conversation_id=c.id;$new$;
 old_humans text:=$old$ if p_operation='human_context' then
  if not c.paused or (t.busy_event is not null and t.busy_until>now()) then raise exception 'Assuma a conversa e aguarde a operação em andamento';end if;
  return jsonb_build_object('jid',c.external_id,'history',t.history);
 elsif p_operation='human_sent' then
  if not c.paused then raise exception 'Conversa não assumida';end if;
  hist=t.history||jsonb_build_array(jsonb_build_object('role','human','text',msg,'scope',scope_v,'at',now()));
  update private.pf_threads set history=(select coalesce(jsonb_agg(val order by n),'[]'::jsonb) from (select value val,ordinality n from jsonb_array_elements(hist) with ordinality order by ordinality desc limit 30) sub),draft=null where conversation_id=c.id;
  update public.pf_conversations set last_message=msg,updated_at=now() where id=c.id;
  update private.pf_threads set pause_until=now()+make_interval(hours=>pause_hours) where conversation_id=c.id;
  return jsonb_build_object('ok',true);
 end if;$old$;
 new_humans text:=$new$ if p_operation in ('human_context','human_sent') then
  raise exception 'Atendimento manual desativado';
 end if;$new$;
 old_fail text:=$old$ if p_operation='fail' then
  update public.pf_conversations set paused=true,last_message=left(coalesce(p_data->>'reason','Falha de processamento'),200),updated_at=now() where id=c.id;
  update public.pf_message_events set status='error',finished_at=now() where external_id=ev;
  update private.pf_threads set busy_event=null,busy_until=null,draft=null,pause_until=now()+make_interval(hours=>pause_hours) where conversation_id=c.id;
  perform private.pf_register_alert(c.id,left(coalesce(p_data->>'reason','Falha de processamento'),200));
  return jsonb_build_object('ok',true);$old$;
 new_fail text:=$new$ if p_operation='fail' then
  update public.pf_message_events set status='error',finished_at=now() where external_id=ev;
  update private.pf_threads set busy_event=null,busy_until=null,busy_test_mode=null where conversation_id=c.id;
  update public.pf_conversations set last_message='Atendimento recuperável após instabilidade',updated_at=now() where id=c.id;
  return jsonb_build_object('ok',true);$new$;
 old_handoff text:=$old$  if nullif(p_data->>'handoff','') is not null then update public.pf_conversations set paused=true where id=c.id;update private.pf_threads set pause_until=now()+make_interval(hours=>pause_hours),draft=null where conversation_id=c.id;perform private.pf_register_alert(c.id,left(p_data->>'handoff',200));end if;$old$;
 new_handoff text:=$new$  if nullif(p_data->>'handoff','') is not null then raise exception 'Atendimento manual desativado';end if;$new$;
 old_paused text:=$old$ if c.paused or not enabled_v or (t.busy_test_mode is not null and t.busy_test_mode is distinct from test_v) then return jsonb_build_object('status','human');end if;$old$;
 new_paused text:=$new$ if c.paused then return jsonb_build_object('status','paused');end if;
 if not enabled_v then return jsonb_build_object('status','disabled');end if;
 if t.busy_test_mode is not null and t.busy_test_mode is distinct from test_v then return jsonb_build_object('status','mode_changed');end if;$new$;
 old_begin_paused text:=$old$return jsonb_build_object('status','human','id',c.id);$old$;
 new_begin_paused text:=$new$return jsonb_build_object('status','paused','id',c.id);$new$;
begin
 if position(old_stale in d)=0 then raise exception 'Stale lease recovery drift';end if;
 if position(old_humans in d)=0 then raise exception 'Human operation branch drift';end if;
 if position(old_fail in d)=0 then raise exception 'Failure recovery drift';end if;
 if position(old_handoff in d)=0 then raise exception 'Finish handoff drift';end if;
 if position(old_paused in d)=0 then raise exception 'Paused state drift';end if;
 if position(old_begin_paused in d)=0 then raise exception 'Begin paused state drift';end if;
 d:=replace(d,old_stale,new_stale);
 d:=replace(d,old_humans,new_humans);
 d:=replace(d,old_fail,new_fail);
 d:=replace(d,old_handoff,new_handoff);
 d:=replace(d,old_paused,new_paused);
 d:=replace(d,old_begin_paused,new_begin_paused);
 execute d;
end
$migration$;

do $migration$
declare
 d text:=pg_get_functiondef('private.pf_queue_v1(text,jsonb)'::regprocedure);
 old_manual text:=$old$  insert into public.pf_conversations(external_id,customer,last_message,paused) values(j,'Cliente',m,true) on conflict(external_id) do update set paused=true,last_message=excluded.last_message,updated_at=now() returning * into c;
  insert into private.pf_threads(conversation_id,pause_until,history) values(c.id,now()+make_interval(hours=>h),jsonb_build_array(jsonb_build_object('role','human','text',m,'scope',case when (select test_mode from private.pf_config where id) then 'test' else 'live' end,'at',now()))) on conflict(conversation_id) do update set pause_until=excluded.pause_until,history=(select coalesce(jsonb_agg(v order by n),'[]'::jsonb) from (select value v,ordinality n from jsonb_array_elements(private.pf_threads.history||excluded.history) with ordinality order by ordinality desc limit 30) sub),draft=null,
  live_cart=case when private.pf_threads.live_cart->>'phase'='review' then private.pf_threads.live_cart||'{"phase":"collect","quote":null,"awaiting":""}'::jsonb else private.pf_threads.live_cart end;
  return jsonb_build_object('status','human');$old$;
 new_manual text:=$new$return jsonb_build_object('status','ignored_manual_outbound');$new$;
 old_expired text:=$old$    insert into public.pf_conversations(external_id,customer,last_message,paused) values(r.jid,'Cliente','Processamento interrompido',true) on conflict(external_id) do update set paused=true,updated_at=now() returning * into c;
    insert into private.pf_threads(conversation_id,pause_until) values(c.id,now()+make_interval(hours=>h)) on conflict(conversation_id) do update set pause_until=excluded.pause_until;
    perform private.pf_register_alert(c.id,'Processamento interrompido; confira o pedido antes de retomar.');$old$;
 old_alerts text:=$old$ elsif p_op='alert_claim' then
  update private.pf_alerts set status='uncertain',lease_until=null where status='sending' and lease_until<now();
  if dest='' then return jsonb_build_object('status','unconfigured');end if;
  select a.id,a.reason,c2.external_id,c2.customer into ar from private.pf_alerts a join public.pf_conversations c2 on c2.id=a.conversation_id where a.status='pending' and a.created_at>now()-interval '12 hours' order by a.id limit 1;
  if not found then return jsonb_build_object('status','idle');end if;
  update private.pf_alerts set status='sending',lease_until=now()+interval '2 minutes' where id=ar.id;
  return jsonb_build_object('status','ready','id',ar.id,'destination',dest,'jid',ar.external_id,'reason',ar.reason);
 elsif p_op='alert_complete' then
  update private.pf_alerts set status=case when p_data->>'result'='sent' then 'sent' else 'uncertain' end,lease_until=null where id=(p_data->>'id')::bigint and status='sending';return jsonb_build_object('ok',true);$old$;
 new_alerts text:=$new$ elsif p_op='alert_claim' then
  return jsonb_build_object('status','disabled');
 elsif p_op='alert_complete' then
  return jsonb_build_object('ok',true);$new$;
begin
 if position(old_manual in d)=0 then raise exception 'Manual outbound path drift';end if;
 if position(old_expired in d)=0 then raise exception 'Queue lease recovery drift';end if;
 if position(old_alerts in d)=0 then raise exception 'Legacy alert path drift';end if;
 d:=replace(d,old_manual,new_manual);
 d:=replace(d,old_expired,'');
 d:=replace(d,old_alerts,new_alerts);
 execute d;
end
$migration$;
commit;