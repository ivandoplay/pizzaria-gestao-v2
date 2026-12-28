-- Keep multi-part explicit confirmation phrases consistent with the application parser.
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
  if t.live_cart_updated_at is null or t.live_cart_updated_at<now()-interval '15 minutes' or d->>'phase' is distinct from 'review' or d->>'awaiting' is distinct from 'review' or translate(lower(regexp_replace(trim(c.last_message),'[.! ]+$','','g')),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc') !~ '^((sim|si{2,4}m{1,3}|sim{2,4}|pode sim|sim pode|sim, pode|sim pode confirmar|sim, pode confirmar|confirmo|confirmar|comfirmar|quero confirmar|quero confirmar o pedido|confirmar pedido|pode confirmar|pode fechar|pode finalizar|pode seguir|isso mesmo|correto|fechado|confirmado|pode fazer|pode mandar|pode ser)|((sim[, ]+)?(esta tudo certo|ta tudo certo|tudo certo|esta correto|ta correto|esta tudo correto|tudo correto|esta tudo certinho|ta tudo certinho|tudo certinho)([, ]+(pode confirmar|pode fechar))?))$' then raise exception 'Confirmação inválida';end if;
  if coalesce((d->>'pendingPizza')::boolean,false) or coalesce((d->>'pendingDrink')::boolean,false) or coalesce((d->>'needsReview')::boolean,false) or (d?'correction' and d->'correction'<>'null'::jsonb) then raise exception 'Pedido incompleto';end if;
  mode_v=d->>'mode';
  if mode_v is null or mode_v not in ('delivery','pickup','dine_in') or nullif(trim(d->>'customer'),'') is null or (mode_v='delivery' and coalesce(d->>'method','') not in ('Pix','Dinheiro','Cartão')) or (mode_v<>'delivery' and coalesce(d->>'method','') not in ('','Pix','Dinheiro','Cartão')) or jsonb_typeof(d->'items') is distinct from 'array' or jsonb_array_length(d->'items') not between 1 and 30 or jsonb_typeof(d->'quote') is distinct from 'object' then raise exception 'Pedido inválido';end if;
  if d->>'method'='Pix' and d->>'pixTiming' is distinct from 'delivery' then raise exception 'Pix somente na entrega ou retirada';end if;
  fee_v=0;change_v=null;
  if mode_v='delivery' then
   select * into z from public.pf_zones where lower(name)=lower(d->>'zone') and active;
   if not found or nullif(trim(d->>'address'),'') is null then raise exception 'Endereço inválido';end if;
   fee_v=z.fee;
   if d->>'method'='Dinheiro' then change_v=(d->>'changeFor')::integer;if change_v is null or change_v<0 then raise exception 'Informe troco';end if;end if;
  end if;
  insert into public.pf_orders(channel,status,source,customer,address,zone,fee,requested_method,fulfillment,requested_change_for)
  values('delivery','confirmed','whatsapp',left(d->>'customer',200),case when mode_v='pickup' then 'Retirada no balcão' when mode_v='dine_in' then 'Consumo no local' else left(d->>'address',400) end,case when mode_v='delivery' then z.name end,fee_v,nullif(d->>'method',''),mode_v,change_v) returning id into v;
  for item in select value from jsonb_array_elements(d->'items') loop
   if exists(select 1 from public.pf_products where id=(item->>'product')::bigint and category='Pizza') and nullif(item->>'size','') is null then raise exception 'Tamanho obrigatório';end if;
   perform private.pf_add_delivery_item(v,item);
  end loop;
  select sum(price::bigint*qty)+fee_v,jsonb_agg(qty||'x '||name||case when note<>'' then ' | '||note else '' end order by id),jsonb_agg(jsonb_build_object('name',name,'qty',qty,'price',price,'note',note) order by id) into due,lines_v,names from public.pf_items where order_id=v;
  if due is distinct from (d->'quote'->>'total')::bigint or names is distinct from d->'quote'->'lines' or fee_v is distinct from (d->'quote'->>'fee')::integer or due<=0 or (change_v>0 and change_v<due) then raise exception 'Cardápio ou preço mudou; recalcule a proposta';end if;
  lines_v=jsonb_build_array('Cliente: '||left(d->>'customer',200),case when mode_v='pickup' then 'RETIRADA NO BALCÃO' when mode_v='dine_in' then 'CONSUMO NO LOCAL' else 'Entrega: '||left(d->>'address',400)||' - '||z.name end,case when mode_v='delivery' then 'Pagamento: '||(d->>'method') else 'Pagamento no estabelecimento'||case when nullif(d->>'method','') is not null then ' (preferência: '||(d->>'method')||')' else '' end end)||lines_v||jsonb_build_array('Total R$ '||to_char(due::numeric/100,'FM999999990.00'));
  if change_v>0 then lines_v=lines_v||jsonb_build_array('Troco para R$ '||to_char(change_v::numeric/100,'FM999999990.00'));end if;
  insert into public.pf_print_jobs(order_id,kind,title,lines) values(v,'kitchen',case when mode_v='pickup' then 'Retirada #' when mode_v='dine_in' then 'Consumo local #' else 'Delivery #' end||v,lines_v) returning id into job_v;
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
