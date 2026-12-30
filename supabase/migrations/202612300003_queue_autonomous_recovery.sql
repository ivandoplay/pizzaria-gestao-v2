-- Pizza Flow: remove the remaining queue-level manual takeover paths.
begin;
CREATE OR REPLACE FUNCTION private.pf_queue(p_op text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare j text:=p_data->>'jid'; e text:=p_data->>'id'; m text:=left(coalesce(p_data->>'text',''),4000); b text; ids text[]; entries jsonb; o uuid; c public.pf_conversations%rowtype; h int; dest text; aid bigint; ar record; res text; r record;
begin
 perform pg_advisory_xact_lock(6042501);
 select human_pause_hours,alert_recipient into h,dest from private.pf_config where id;
 if p_op='enqueue' then
  if j!~'^[0-9]{8,16}@s[.]whatsapp[.]net$' or e!~'^[A-Za-z0-9_.:-]{1,160}$' or j is null or e is null or octet_length(p_data::text)>20000 then raise exception 'Evento inválido';end if;
  if not (select enabled from private.pf_config where id) then return jsonb_build_object('status','disabled');end if;
  insert into private.pf_inbox(event_id,jid,payload) values(e,j,p_data) on conflict do nothing;
  return jsonb_build_object('status',case when found then 'queued' else 'duplicate' end);
 elsif p_op='reserve' then
  if j is null or j!~'^([0-9]{8,16}@s[.]whatsapp[.]net|[0-9-]{8,32}@g[.]us)$' or length(m)=0 then raise exception 'Saída inválida';end if;
  insert into private.pf_outgoing(jid,body) values(j,m) returning id into o;return jsonb_build_object('id',o);
 elsif p_op='sent' then
  update private.pf_outgoing set external_id=coalesce(nullif(e,''),external_id) where id=(p_data->>'reservation')::uuid;return jsonb_build_object('ok',true);
 elsif p_op='outbound' then
  if j is null or j!~'^[0-9]{8,16}@s[.]whatsapp[.]net$' or e is null or e!~'^[A-Za-z0-9_.:-]{1,160}$' then return jsonb_build_object('status','ignored');end if;
  if exists(select 1 from private.pf_outgoing_seen where event_id=e) then return jsonb_build_object('status','duplicate');end if;
  insert into private.pf_outgoing_seen(event_id) values(e);
  select id into o from private.pf_outgoing where jid=j and (external_id=e or (external_id is null and body=m and created_at>now()-interval '2 minutes')) order by (external_id=e) desc nulls last,created_at limit 1;
  if found then update private.pf_outgoing set external_id=e where id=o;return jsonb_build_object('status','bot');end if;
  -- Ignore messages sent manually from the linked WhatsApp device; this product
  -- does not provide a human takeover path or let manual messages pause the AI.
  return jsonb_build_object('status','ignored_manual_outbound');
 elsif p_op='claim' then
  -- An expired worker is never automatically replayed: it may have sent or committed already.
  for r in select distinct batch_id,jid from private.pf_inbox where status='processing' and lease_until<now() loop
   if exists(select 1 from public.pf_message_events where external_id=r.batch_id and status='done') then
    update private.pf_inbox set status='done',payload=null,result='reconciled',lease_until=null where batch_id=r.batch_id and status='processing';
   else
    -- Preserve the uncertain batch for diagnostics, but never pause or alert a human.
    update private.pf_inbox set status='uncertain',payload=null,result='worker_expired',lease_until=null where batch_id=r.batch_id and status='processing';
   end if;
  end loop;
  if not (select enabled from private.pf_config where id) then return jsonb_build_object('status','disabled');end if;
  select q.jid into j from private.pf_inbox q where q.status='queued' and (p_data->>'jid' is null or q.jid=p_data->>'jid')
   and not exists(select 1 from private.pf_inbox w where w.jid=q.jid and w.status='processing')
   and not exists(select 1 from private.pf_threads t join public.pf_conversations c2 on c2.id=t.conversation_id where c2.external_id=q.jid and t.busy_event is not null and t.busy_until>now())
   group by q.jid having max(q.received_at)<clock_timestamp()-interval '2 seconds' or min(q.received_at)<clock_timestamp()-interval '8 seconds' order by min(q.received_at) limit 1;
  if not found then return jsonb_build_object('status','idle');end if;
  -- Audio and media are separate turns. Contiguous text fragments are grouped, maximum eight.
  select q.event_id into b from private.pf_inbox q where q.jid=j and q.status='queued' order by q.received_at,q.event_id limit 1;
  with numbered as (select q.event_id,q.payload,q.received_at,row_number() over(order by q.received_at,q.event_id) rn,
   sum(length(coalesce(q.payload->>'text',''))+1) over(order by q.received_at,q.event_id) chars,
   sum(case when coalesce((q.payload->>'audio')::boolean,false) or coalesce((q.payload->>'media')::boolean,false) then 1 else 0 end) over(order by q.received_at,q.event_id) special
   from private.pf_inbox q where q.jid=j and q.status='queued')
  select array_agg(event_id order by rn),jsonb_agg(payload order by rn) into ids,entries from numbered where rn=1 or (rn<=8 and chars<=4000 and special=0);
  update private.pf_inbox set status='processing',batch_id=b,lease_until=now()+interval '4 minutes' where event_id=any(ids);
  return jsonb_build_object('status','ready','batch',b,'entries',entries);
 elsif p_op='complete' then
  b=p_data->>'batch';res=p_data->>'result';
  if res='busy' then update private.pf_inbox set status='queued',batch_id=null,lease_until=null where batch_id=b and status='processing';
  else update private.pf_inbox set status=case when res in ('uncertain','error') then 'uncertain' else 'done' end,payload=null,lease_until=null,result=left(res,50) where batch_id=b and status='processing';end if;
  return jsonb_build_object('ok',true);
 elsif p_op='alert_claim' then
  update private.pf_alerts set status='uncertain',lease_until=null where status='sending' and lease_until<now();
  if dest='' then return jsonb_build_object('status','unconfigured');end if;
  select a.id,a.reason,c2.external_id,c2.customer into ar from private.pf_alerts a join public.pf_conversations c2 on c2.id=a.conversation_id where a.status='pending' and a.created_at>now()-interval '12 hours' order by a.id limit 1;
  if not found then return jsonb_build_object('status','idle');end if;
  update private.pf_alerts set status='sending',lease_until=now()+interval '2 minutes' where id=ar.id;
  return jsonb_build_object('status','ready','id',ar.id,'destination',dest,'jid',ar.external_id,'reason',ar.reason);
 elsif p_op='alert_complete' then
  update private.pf_alerts set status=case when p_data->>'result'='sent' then 'sent' else 'uncertain' end,lease_until=null where id=(p_data->>'id')::bigint and status='sending';return jsonb_build_object('ok',true);
 end if;
 raise exception 'Operação inválida';
end $function$;
commit;
