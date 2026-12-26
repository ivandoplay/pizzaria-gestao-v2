alter table private.pf_threads add column if not exists test_cart jsonb, add column if not exists test_cart_updated_at timestamptz;
CREATE OR REPLACE FUNCTION private.pf_service_event(p_operation text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.pf_conversations%rowtype; t private.pf_threads%rowtype; ev text; msg text; d jsonb; item jsonb; v bigint; z public.pf_zones%rowtype; due bigint; names jsonb; lines_v jsonb; hist jsonb; result jsonb; enabled_v boolean;
begin
 -- Only service_role can execute the public wrapper or the private implementation.
 perform pg_advisory_xact_lock(6042501);
 ev=p_data->>'event';msg=left(coalesce(p_data->>'text',''),4000);
 select enabled into enabled_v from private.pf_config where id;
 if p_operation='begin' then
  if not enabled_v then return jsonb_build_object('status','disabled');end if;
  if ev is null or ev!~'^[A-Za-z0-9_.:-]{1,160}$' or (p_data->>'jid')!~'^[0-9]{8,16}@s[.]whatsapp[.]net$' then raise exception 'Evento inválido';end if;
  if exists(select 1 from public.pf_message_events where external_id=ev) then return jsonb_build_object('status','duplicate');end if;
  insert into public.pf_conversations(external_id,customer,last_message) values(p_data->>'jid',left(coalesce(p_data->>'name','Cliente'),100),msg) on conflict(external_id) do update set last_message=excluded.last_message,updated_at=now() returning * into c;
  insert into private.pf_threads(conversation_id) values(c.id) on conflict do nothing;
  select * into t from private.pf_threads where conversation_id=c.id for update;
  if t.busy_event is not null and t.busy_until>now() then return jsonb_build_object('status','busy');end if;
  if t.busy_event is not null then
   update public.pf_message_events set status='error',finished_at=now() where external_id=t.busy_event and status='pending';
   update public.pf_conversations set paused=true where id=c.id; c.paused=true;
   update private.pf_threads set busy_event=null,busy_until=null,draft=null where conversation_id=c.id;
  end if;
  insert into public.pf_message_events(external_id,conversation_id,status,finished_at) values(ev,c.id,case when c.paused then 'done' else 'pending' end,case when c.paused then now() else null end);
  if c.paused then
   hist=t.history||jsonb_build_array(jsonb_build_object('role','customer','text',msg));
   update private.pf_threads set history=(select coalesce(jsonb_agg(val order by n),'[]'::jsonb) from (select value val,ordinality n from jsonb_array_elements(hist) with ordinality order by ordinality desc limit 30) sub),draft=null where conversation_id=c.id;
   return jsonb_build_object('status','human','id',c.id);
  end if;
  update private.pf_threads set busy_event=ev,busy_until=now()+interval '3 minutes' where conversation_id=c.id;
  return jsonb_build_object('status','ready','id',c.id,'history',t.history,'draft',t.draft,'cart',case when t.test_cart_updated_at>now()-interval '2 hours' then t.test_cart else null end);
 end if;
 select * into c from public.pf_conversations where id=(p_data->>'id')::bigint for update;
 if not found then raise exception 'Conversa inválida';end if;
 select * into t from private.pf_threads where conversation_id=c.id for update;
 if p_operation='human_context' then
  if not c.paused or (t.busy_event is not null and t.busy_until>now()) then raise exception 'Assuma a conversa e aguarde a operação em andamento';end if;
  return jsonb_build_object('jid',c.external_id,'history',t.history);
 elsif p_operation='human_sent' then
  if not c.paused then raise exception 'Conversa não assumida';end if;
  hist=t.history||jsonb_build_array(jsonb_build_object('role','human','text',msg));
  update private.pf_threads set history=(select coalesce(jsonb_agg(val order by n),'[]'::jsonb) from (select value val,ordinality n from jsonb_array_elements(hist) with ordinality order by ordinality desc limit 30) sub),draft=null where conversation_id=c.id;
  update public.pf_conversations set last_message=msg,updated_at=now() where id=c.id;
  return jsonb_build_object('ok',true);
 end if;
 if t.busy_event is distinct from ev or t.busy_until<now() then raise exception 'Evento expirado ou inválido';end if;
 if p_operation='fail' then
  update public.pf_conversations set paused=true,last_message=left(coalesce(p_data->>'reason','Falha de processamento'),200),updated_at=now() where id=c.id;
  update public.pf_message_events set status='error',finished_at=now() where external_id=ev;
  update private.pf_threads set busy_event=null,busy_until=null,draft=null where conversation_id=c.id;
  return jsonb_build_object('ok',true);
 elsif p_operation='finish' then
  if p_data?'cart' and not c.paused and enabled_v and (select test_mode from private.pf_config where id) then
   if jsonb_typeof(p_data->'cart') is distinct from 'object' or octet_length((p_data->'cart')::text)>32768 then raise exception 'Carrinho de teste inválido';end if;
   update private.pf_threads set test_cart=p_data->'cart',test_cart_updated_at=now() where conversation_id=c.id;
  end if;
  hist=t.history||jsonb_build_array(jsonb_build_object('role','customer','text',msg),jsonb_build_object('role','assistant','text',left(coalesce(p_data->>'reply',''),2000)));
  update private.pf_threads set history=(select coalesce(jsonb_agg(val order by n),'[]'::jsonb) from (select value val,ordinality n from jsonb_array_elements(hist) with ordinality order by ordinality desc limit 30) sub),busy_event=null,busy_until=null where conversation_id=c.id;
  update public.pf_conversations set last_message=msg,updated_at=now() where id=c.id;
  update public.pf_message_events set status='done',finished_at=now() where external_id=ev;
  return jsonb_build_object('ok',true);
 end if;
 if c.paused or not enabled_v then return jsonb_build_object('status','human');end if;
 if p_operation='check' then return jsonb_build_object('status','ready');
 elsif p_operation='draft' then
  if (select test_mode from private.pf_config where id) and p_data->'draft' is not null and p_data->'draft'<>'null'::jsonb then raise exception 'Modo de homologação: propostas reais bloqueadas';end if;
  d=p_data->'draft';
  if d is not null and d<>'null'::jsonb and not private.pf_is_open_at((select hours from private.pf_config where id),now()) then return jsonb_build_object('status','closed');end if;
  if d is not null and d<>'null'::jsonb and ((d->>'code')!~'^[0-9]{6}$' or jsonb_typeof(d->'payload') is distinct from 'object' or octet_length(d::text)>65536) then raise exception 'Proposta inválida';end if;
  update private.pf_threads set draft=case when d is null or d='null'::jsonb then null else d||jsonb_build_object('expiresAt',now()+interval '30 minutes') end where conversation_id=c.id;
  return jsonb_build_object('status','ready');
 elsif p_operation='confirm' then
  if (select test_mode from private.pf_config where id) then raise exception 'Modo de homologação: pedidos reais bloqueados';end if;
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
