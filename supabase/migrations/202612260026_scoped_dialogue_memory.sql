alter table private.pf_threads add column if not exists busy_test_mode boolean;
create or replace function private.pf_dialogue_history(p_history jsonb,p_scope text,p_updated timestamptz) returns jsonb language sql stable set search_path='' as $$
 select case when p_updated is null or p_updated<now()-interval '24 hours' then '[]'::jsonb else coalesce(jsonb_agg(h order by n),'[]'::jsonb) end from jsonb_array_elements(coalesce(p_history,'[]'::jsonb)) with ordinality a(h,n) where h->>'scope'=p_scope and (h->>'at')::timestamptz>now()-interval '24 hours'
$$;
create or replace function private.pf_resume_cart(p_cart jsonb,p_updated timestamptz) returns jsonb language sql stable set search_path='' as $$
 select case when p_updated is null or p_updated<now()-interval '24 hours' then null when p_cart->>'phase'='review' and p_updated<now()-interval '15 minutes' then p_cart||'{"phase":"collect","quote":null,"awaiting":"refreshReview","optionsContext":null}'::jsonb else p_cart end
$$;
revoke all on function private.pf_dialogue_history(jsonb,text,timestamptz),private.pf_resume_cart(jsonb,timestamptz) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION private.pf_service_event(p_operation text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.pf_conversations%rowtype; t private.pf_threads%rowtype; ev text; msg text; d jsonb; item jsonb; v bigint; z public.pf_zones%rowtype; due bigint; names jsonb; lines_v jsonb; hist jsonb; result jsonb; enabled_v boolean; test_v boolean; mode_v text; fee_v integer; change_v integer; job_v bigint; existing_v bigint; memory_v jsonb; pause_hours integer; scoped jsonb; scope_v text;
begin
 -- Only service_role can execute the public wrapper or the private implementation.
 perform pg_advisory_xact_lock(6042501);
 ev=p_data->>'event';msg=left(coalesce(p_data->>'text',''),4000);
 select enabled,test_mode,human_pause_hours into enabled_v,test_v,pause_hours from private.pf_config where id;
 scope_v=case when test_v then 'test' else 'live' end;
 if p_operation='begin' then
  if not enabled_v then return jsonb_build_object('status','disabled');end if;
  if ev is null or ev!~'^[A-Za-z0-9_.:-]{1,160}$' or (p_data->>'jid')!~'^[0-9]{8,16}@s[.]whatsapp[.]net$' then raise exception 'Evento inválido';end if;
  if exists(select 1 from public.pf_message_events where external_id=ev) then return jsonb_build_object('status','duplicate');end if;
  if exists(select 1 from private.pf_threads t2 join public.pf_conversations c2 on c2.id=t2.conversation_id where c2.external_id=p_data->>'jid' and t2.busy_event is not null and t2.busy_until>now()) then return jsonb_build_object('status','busy');end if;
  insert into public.pf_conversations(external_id,customer,last_message) values(p_data->>'jid',left(coalesce(p_data->>'name','Cliente'),100),msg) on conflict(external_id) do update set last_message=excluded.last_message,updated_at=now() returning * into c;
  insert into private.pf_threads(conversation_id) values(c.id) on conflict do nothing;
  select * into t from private.pf_threads where conversation_id=c.id for update;
  if c.paused and t.pause_until is not null and t.pause_until<=now() then update public.pf_conversations set paused=false where id=c.id;update private.pf_threads set pause_until=null where conversation_id=c.id;c.paused=false;end if;
  if t.busy_event is not null and t.busy_until>now() then return jsonb_build_object('status','busy');end if;
  if t.busy_event is not null then
   update public.pf_message_events set status='error',finished_at=now() where external_id=t.busy_event and status='pending';
   update public.pf_conversations set paused=true where id=c.id; c.paused=true;
   update private.pf_threads set busy_event=null,busy_until=null,draft=null,pause_until=now()+make_interval(hours=>pause_hours) where conversation_id=c.id;
   perform private.pf_register_alert(c.id,'Processamento interrompido; confira o pedido antes de retomar.');
  end if;
  insert into public.pf_message_events(external_id,conversation_id,status,finished_at) values(ev,c.id,case when c.paused then 'done' else 'pending' end,case when c.paused then now() else null end);
  if c.paused then
   hist=t.history||jsonb_build_array(jsonb_build_object('role','customer','text',msg,'scope',scope_v,'at',now()));
   update private.pf_threads set history=(select coalesce(jsonb_agg(val order by n),'[]'::jsonb) from (select value val,ordinality n from jsonb_array_elements(hist) with ordinality order by ordinality desc limit 30) sub),draft=null where conversation_id=c.id;
   return jsonb_build_object('status','human','id',c.id);
  end if;
  update private.pf_threads set busy_event=ev,busy_until=now()+interval '3 minutes',busy_test_mode=test_v where conversation_id=c.id;
  select jsonb_build_object('customer',o.customer,'address',case when o.fulfillment='delivery' then o.address end,'zone',case when o.fulfillment='delivery' then o.zone end,'items',(select coalesce(jsonb_agg(jsonb_build_object('product',i.product_id,'qty',i.qty,'size',i.pizza_size,'flavors',to_jsonb(i.flavor_ids),'extras',to_jsonb(i.extra_ids),'note',i.note) order by i.id),'[]'::jsonb) from public.pf_items i where i.order_id=o.id and i.cancelled_at is null)) into memory_v from public.pf_message_events e join public.pf_orders o on o.id=e.order_id where e.conversation_id=c.id and o.source='whatsapp' and o.status not in ('cancelled','failed') and e.received_at>now()-interval '90 days' order by e.received_at desc limit 1;
  return jsonb_build_object('status','ready','id',c.id,'memory',case when test_v then null else memory_v end,'history',private.pf_dialogue_history(t.history,scope_v,case when test_v then t.test_cart_updated_at else t.live_cart_updated_at end),'draft',t.draft,'cart',private.pf_resume_cart(case when test_v then t.test_cart else t.live_cart end,case when test_v then t.test_cart_updated_at else t.live_cart_updated_at end));
 end if;
 select * into c from public.pf_conversations where id=(p_data->>'id')::bigint for update;
 if not found then raise exception 'Conversa inválida';end if;
 select * into t from private.pf_threads where conversation_id=c.id for update;
 if p_operation='human_context' then
  if not c.paused or (t.busy_event is not null and t.busy_until>now()) then raise exception 'Assuma a conversa e aguarde a operação em andamento';end if;
  return jsonb_build_object('jid',c.external_id,'history',t.history);
 elsif p_operation='human_sent' then
  if not c.paused then raise exception 'Conversa não assumida';end if;
  hist=t.history||jsonb_build_array(jsonb_build_object('role','human','text',msg,'scope',scope_v,'at',now()));
  update private.pf_threads set history=(select coalesce(jsonb_agg(val order by n),'[]'::jsonb) from (select value val,ordinality n from jsonb_array_elements(hist) with ordinality order by ordinality desc limit 30) sub),draft=null where conversation_id=c.id;
  update public.pf_conversations set last_message=msg,updated_at=now() where id=c.id;
  update private.pf_threads set pause_until=now()+make_interval(hours=>pause_hours) where conversation_id=c.id;
  return jsonb_build_object('ok',true);
 end if;
 if t.busy_event is distinct from ev or t.busy_until<now() then raise exception 'Evento expirado ou inválido';end if;
 if p_operation='fail' then
  update public.pf_conversations set paused=true,last_message=left(coalesce(p_data->>'reason','Falha de processamento'),200),updated_at=now() where id=c.id;
  update public.pf_message_events set status='error',finished_at=now() where external_id=ev;
  update private.pf_threads set busy_event=null,busy_until=null,draft=null,pause_until=now()+make_interval(hours=>pause_hours) where conversation_id=c.id;
  perform private.pf_register_alert(c.id,left(coalesce(p_data->>'reason','Falha de processamento'),200));
  return jsonb_build_object('ok',true);
 elsif p_operation='finish' then
  if p_data?'cart' and not c.paused and enabled_v and (p_data->>'test_mode')::boolean is not distinct from test_v then
   if jsonb_typeof(p_data->'cart') is distinct from 'object' or octet_length((p_data->'cart')::text)>32768 then raise exception 'Carrinho de teste inválido';end if;
   if test_v then update private.pf_threads set test_cart=p_data->'cart',test_cart_updated_at=now() where conversation_id=c.id; else update private.pf_threads set live_cart=p_data->'cart',live_cart_updated_at=now() where conversation_id=c.id and not exists(select 1 from public.pf_message_events where external_id=ev and order_id is not null); end if;
  end if;
  scope_v=case when coalesce(t.busy_test_mode,test_v) then 'test' else 'live' end;
  -- Start a new dialogue scope on explicit reset or a fresh purchase after a completed order.
  hist=t.history;
  if (p_data?'cart' and p_data->'cart'->>'phase'='collect' and (case when scope_v='test' then t.test_cart->>'phase' else t.live_cart->>'phase' end)='confirmed') or lower(trim(msg))~'^(novo pedido|começar de novo|comecar de novo|cancelar pedido|cancela tudo|cancelar tudo)[.! ]*$' then
   select coalesce(jsonb_agg(h order by n),'[]'::jsonb) into hist from jsonb_array_elements(hist) with ordinality a(h,n) where h->>'scope' is distinct from scope_v;
  end if;
  hist=hist||jsonb_build_array(jsonb_build_object('role','customer','text',msg,'scope',scope_v,'at',now()),jsonb_build_object('role','assistant','text',left(coalesce(p_data->>'reply',''),2000),'scope',scope_v,'at',now()));
  update private.pf_threads set history=(select coalesce(jsonb_agg(val order by n),'[]'::jsonb) from (select value val,ordinality n from jsonb_array_elements(hist) with ordinality order by ordinality desc limit 30) sub),busy_event=null,busy_until=null,busy_test_mode=null where conversation_id=c.id;
  update public.pf_conversations set last_message=msg,updated_at=now() where id=c.id;
  update public.pf_message_events set status='done',finished_at=now() where external_id=ev;
  if nullif(p_data->>'handoff','') is not null then update public.pf_conversations set paused=true where id=c.id;update private.pf_threads set pause_until=now()+make_interval(hours=>pause_hours),draft=null where conversation_id=c.id;perform private.pf_register_alert(c.id,left(p_data->>'handoff',200));end if;
  return jsonb_build_object('ok',true);
 end if;
 if c.paused or not enabled_v or (t.busy_test_mode is not null and t.busy_test_mode is distinct from test_v) then return jsonb_build_object('status','human');end if;
 if p_operation='check' then return jsonb_build_object('status','ready');
 elsif p_operation='draft' then
  if (select test_mode from private.pf_config where id) and p_data->'draft' is not null and p_data->'draft'<>'null'::jsonb then raise exception 'Modo de homologação: propostas reais bloqueadas';end if;
  d=p_data->'draft';
  if d is not null and d<>'null'::jsonb and not private.pf_is_open_at((select hours from private.pf_config where id),now()) then return jsonb_build_object('status','closed');end if;
  if d is not null and d<>'null'::jsonb and ((d->>'code')!~'^[0-9]{6}$' or jsonb_typeof(d->'payload') is distinct from 'object' or octet_length(d::text)>65536) then raise exception 'Proposta inválida';end if;
  update private.pf_threads set draft=case when d is null or d='null'::jsonb then null else d||jsonb_build_object('expiresAt',now()+interval '30 minutes') end where conversation_id=c.id;
  return jsonb_build_object('status','ready');
 elsif p_operation='commit_cart' then
  if test_v then raise exception 'Homologação: pedido bloqueado';end if;
  if (select hours<>'{}'::jsonb and not private.pf_is_open_at(hours,now()) from private.pf_config where id) then return jsonb_build_object('status','closed');end if;
  select order_id into existing_v from public.pf_message_events where external_id=ev and conversation_id=c.id;
  if existing_v is not null then return jsonb_build_object('status','ready','orderId',existing_v);end if;
  d=t.live_cart;
  if t.live_cart_updated_at is null or t.live_cart_updated_at<now()-interval '15 minutes' or d->>'phase' is distinct from 'review' or d->>'awaiting' is distinct from 'review' or lower(regexp_replace(trim(c.last_message),'[.! ]+$','','g')) !~ '^(sim|pode sim|sim pode|sim, pode|sim pode confirmar|sim, pode confirmar|confirmo|confirmar|pode confirmar|pode fechar|isso mesmo|correto|fechado|confirmado|pode fazer|pode mandar|pode finalizar|pode ser)$' then raise exception 'Confirmação inválida';end if;
  if coalesce((d->>'pendingPizza')::boolean,false) or coalesce((d->>'pendingDrink')::boolean,false) or coalesce((d->>'needsReview')::boolean,false) or (d?'correction' and d->'correction'<>'null'::jsonb) then raise exception 'Pedido incompleto';end if;
  mode_v=d->>'mode';
  if mode_v is null or mode_v not in ('delivery','pickup') or nullif(trim(d->>'customer'),'') is null or coalesce(d->>'method','') not in ('Pix','Dinheiro','Cartão') or jsonb_typeof(d->'items') is distinct from 'array' or jsonb_array_length(d->'items') not between 1 and 30 or jsonb_typeof(d->'quote') is distinct from 'object' then raise exception 'Pedido inválido';end if;
  if d->>'method'='Pix' and d->>'pixTiming' is distinct from 'delivery' then raise exception 'Pix somente na entrega ou retirada';end if;
  fee_v=0;change_v=null;
  if mode_v='delivery' then
   select * into z from public.pf_zones where lower(name)=lower(d->>'zone') and active;
   if not found or nullif(trim(d->>'address'),'') is null then raise exception 'Endereço inválido';end if;
   fee_v=z.fee;
   if d->>'method'='Dinheiro' then change_v=(d->>'changeFor')::integer;if change_v is null or change_v<0 then raise exception 'Informe troco';end if;end if;
  end if;
  insert into public.pf_orders(channel,status,source,customer,address,zone,fee,requested_method,fulfillment,requested_change_for)
  values('delivery','confirmed','whatsapp',left(d->>'customer',200),case when mode_v='pickup' then 'Retirada no balcão' else left(d->>'address',400) end,case when mode_v='delivery' then z.name end,fee_v,d->>'method',mode_v,change_v) returning id into v;
  for item in select value from jsonb_array_elements(d->'items') loop
   if exists(select 1 from public.pf_products where id=(item->>'product')::bigint and category='Pizza') and nullif(item->>'size','') is null then raise exception 'Tamanho obrigatório';end if;
   perform private.pf_add_delivery_item(v,item);
  end loop;
  select sum(price::bigint*qty)+fee_v,jsonb_agg(qty||'x '||name||case when note<>'' then ' | '||note else '' end order by id),jsonb_agg(jsonb_build_object('name',name,'qty',qty,'price',price,'note',note) order by id) into due,lines_v,names from public.pf_items where order_id=v;
  if due is distinct from (d->'quote'->>'total')::bigint or names is distinct from d->'quote'->'lines' or fee_v is distinct from (d->'quote'->>'fee')::integer or due<=0 or (change_v>0 and change_v<due) then raise exception 'Cardápio ou preço mudou; recalcule a proposta';end if;
  lines_v=jsonb_build_array('Cliente: '||left(d->>'customer',200),case when mode_v='pickup' then 'RETIRADA NO BALCÃO' else 'Entrega: '||left(d->>'address',400)||' - '||z.name end,'Pagamento: '||(d->>'method'))||lines_v||jsonb_build_array('Total R$ '||to_char(due::numeric/100,'FM999999990.00'));
  if change_v>0 then lines_v=lines_v||jsonb_build_array('Troco para R$ '||to_char(change_v::numeric/100,'FM999999990.00'));end if;
  insert into public.pf_print_jobs(order_id,kind,title,lines) values(v,'kitchen',case when mode_v='pickup' then 'Retirada #' else 'Delivery #' end||v,lines_v) returning id into job_v;
  update public.pf_items set print_job_id=job_v where order_id=v;
  update public.pf_message_events set order_id=v where external_id=ev;
  update private.pf_threads set live_cart=d||jsonb_build_object('phase','confirmed','orderId',v,'awaiting',''),live_cart_updated_at=now() where conversation_id=c.id;
  return jsonb_build_object('status','ready','orderId',v,'amount',due);
 elsif p_operation='confirm' then
  raise exception 'Use confirmação do carrinho comercial';
  if not private.pf_is_open_at((select hours from private.pf_config where id),now()) then return jsonb_build_object('status','closed');end if;
  d=t.draft;
  if d is null or coalesce((d->>'expiresAt')::timestamptz,'-infinity'::timestamptz)<now() or upper(trim(msg))<>('CONFIRMAR '||(d->>'code')) then raise exception 'Confirmação inválida';end if;
  item=d->'payload';
  select * into z from public.pf_zones where name=item->>'zone' and active;
  if not found or nullif(trim(item->>'customer'),'') is null or nullif(trim(item->>'address'),'') is null or jsonb_typeof(item->'items') is distinct from 'array' or jsonb_array_length(item->'items') not between 1 and 30 or item->>'method' not in ('Pix','Dinheiro','Cartão') then raise exception 'Pedido inválido';end if;
  insert into public.pf_orders(channel,status,source,customer,address,zone,fee,requested_method) values('delivery','confirmed','whatsapp',left(item->>'customer',200),left(item->>'address',400),z.name,z.fee,item->>'method') returning id into v;
  for item in select value from jsonb_array_elements(d->'payload'->'items') loop perform private.pf_add_delivery_item(v,item);end loop;
  select sum(price::bigint*qty)+z.fee,jsonb_agg(qty||'x '||name||case when note<>'' then ' | '||note else '' end order by id),jsonb_agg(jsonb_build_object('name',name,'qty',qty,'price',price) order by id) into due,lines_v,names from public.pf_items where order_id=v;
  if due is distinct from (d->>'amount')::bigint or names is distinct from d->'canonical' or z.fee is distinct from (d->>'fee')::integer then raise exception 'Cardápio ou preço mudou; recalcule a proposta';end if;
  insert into public.pf_print_jobs(order_id,kind,title,lines) values(v,'kitchen','Delivery #'||v,lines_v);
  update public.pf_message_events set order_id=v where external_id=ev;
  update private.pf_threads set draft=null where conversation_id=c.id;
  return jsonb_build_object('status','ready','orderId',v,'amount',due);
 end if;
 raise exception 'Operação inválida';
end $function$
;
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
  insert into public.pf_conversations(external_id,customer,last_message,paused) values(j,'Cliente',m,true) on conflict(external_id) do update set paused=true,last_message=excluded.last_message,updated_at=now() returning * into c;
  insert into private.pf_threads(conversation_id,pause_until,history) values(c.id,now()+make_interval(hours=>h),jsonb_build_array(jsonb_build_object('role','human','text',m,'scope',case when (select test_mode from private.pf_config where id) then 'test' else 'live' end,'at',now()))) on conflict(conversation_id) do update set pause_until=excluded.pause_until,history=(select coalesce(jsonb_agg(v order by n),'[]'::jsonb) from (select value v,ordinality n from jsonb_array_elements(private.pf_threads.history||excluded.history) with ordinality order by ordinality desc limit 30) sub),draft=null,
  live_cart=case when private.pf_threads.live_cart->>'phase'='review' then private.pf_threads.live_cart||'{"phase":"collect","quote":null,"awaiting":""}'::jsonb else private.pf_threads.live_cart end;
  return jsonb_build_object('status','human');
 elsif p_op='claim' then
  -- An expired worker is never automatically replayed: it may have sent or committed already.
  for r in select distinct batch_id,jid from private.pf_inbox where status='processing' and lease_until<now() loop
   if exists(select 1 from public.pf_message_events where external_id=r.batch_id and status='done') then
    update private.pf_inbox set status='done',payload=null,result='reconciled',lease_until=null where batch_id=r.batch_id and status='processing';
   else
    update private.pf_inbox set status='uncertain',payload=null,result='worker_expired',lease_until=null where batch_id=r.batch_id and status='processing';
    insert into public.pf_conversations(external_id,customer,last_message,paused) values(r.jid,'Cliente','Processamento interrompido',true) on conflict(external_id) do update set paused=true,updated_at=now() returning * into c;
    insert into private.pf_threads(conversation_id,pause_until) values(c.id,now()+make_interval(hours=>h)) on conflict(conversation_id) do update set pause_until=excluded.pause_until;
    perform private.pf_register_alert(c.id,'Processamento interrompido; confira o pedido antes de retomar.');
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
end $function$
;

CREATE OR REPLACE FUNCTION public.pf_ai_diagnostics()
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object(
  'active_drafts',(select count(*) from private.pf_threads where live_cart->>'phase' in ('collect','review') and live_cart_updated_at>now()-interval '24 hours' and (jsonb_array_length(coalesce(live_cart->'items','[]'::jsonb))>0 or live_cart->>'pendingPizza'='true' or live_cart->>'pendingDrink'='true')),
 'expired_reviews',(select count(*) from private.pf_threads where live_cart->>'phase'='review' and live_cart_updated_at between now()-interval '24 hours' and now()-interval '15 minutes'),
 'live_memories',(select count(distinct e.conversation_id) from public.pf_message_events e join public.pf_orders o on o.id=e.order_id where o.source='whatsapp' and o.status not in ('cancelled','failed') and e.received_at>now()-interval '90 days'),
 'queued',(select count(*) from private.pf_inbox where status='queued'),
  'processing',(select count(*) from private.pf_inbox where status='processing'),
  'uncertain',(select count(*) from private.pf_inbox where status='uncertain' and received_at>now()-interval '7 days'),
  'paused',(select count(*) from public.pf_conversations c join private.pf_threads t on t.conversation_id=c.id where c.paused and (t.pause_until is null or t.pause_until>now())),
  'alerts',(select count(*) from private.pf_alerts where status='pending' and created_at>now()-interval '12 hours'),
  'orders',(select count(*) from public.pf_orders where source='whatsapp'),
  'scheduler',coalesce((select active from cron.job where jobname='pizza-flow-whatsapp-queue'),false),
  'last_status',(select last_webhook_status from private.pf_config where id)
 )
$function$
;
