-- Optional catalog attributes. No assumptions or backfill of unverified food information.
-- Apply BEFORE deploying the catalog reader/frontend. Existing RPC permissions and stock/order behavior are preserved.
alter table public.pf_pizza_sizes
 add column slices integer check (slices between 1 and 64),
 add column diameter_cm numeric(5,2) check (diameter_cm between 1 and 200),
 add column serves_min integer check (serves_min between 1 and 100),
 add column serves_max integer check (serves_max between 1 and 100),
 add constraint pf_sizes_serving_pair check ((serves_min is null and serves_max is null) or (serves_min is not null and serves_max is not null and serves_min<=serves_max));
alter table public.pf_products
 add column ingredients text[] check (cardinality(ingredients) between 1 and 40 and length(array_to_string(ingredients,','))<=4840);

CREATE OR REPLACE FUNCTION private.pf_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.pf_role; uid uuid; a jsonb; data jsonb; settings jsonb; provider_status jsonb; models jsonb;
begin
 uid=auth.uid();r=private.role_of();
 if uid is null or r is null or r='print_agent' then raise exception 'Acesso não permitido' using errcode='42501';end if;
 select to_jsonb(p) into a from public.pf_profiles p where id=uid;
 select jsonb_build_object(
 'version',4,
 'users',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'role',p.role,'active',p.active,'login',case when r='admin' or p.id=uid then case when lower(u.email) like '%@login.pizzaflow.example.com' then split_part(lower(u.email),'@',1) else u.email end else null end) order by p.name) from public.pf_profiles p left join auth.users u on u.id=p.id where r='admin' or p.id=uid or (r='cash' and p.role='driver' and p.active)),'[]'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'category',p.category,'price',p.price,'prices',p.size_prices,'ingredients',p.ingredients,'stock',p.stock,'min',p.min_stock,'active',p.active) order by p.id) from public.pf_products p where r in ('admin','cash','waiter') and (r='admin' or p.active)),'[]'::jsonb),
 'pizzaSizes',coalesce((select jsonb_agg(jsonb_build_object('code',z.code,'name',z.name,'maxFlavors',z.max_flavors,'slices',z.slices,'diameterCm',z.diameter_cm,'servesMin',z.serves_min,'servesMax',z.serves_max,'active',z.active) order by z.max_flavors,z.code) from public.pf_pizza_sizes z where r in ('admin','cash','waiter') and (r='admin' or z.active)),'[]'::jsonb),
 'shiftOpen',exists(select 1 from public.pf_shifts where closed_at is null),
 'tables',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'orderId',o.id,'items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'qty',i.qty,'price',i.price,'note',i.note,'sent',i.sent_at is not null,'printStatus',(select j.status from public.pf_print_jobs j where j.id=i.print_job_id)) order by i.id) from public.pf_items i where i.order_id=o.id and i.cancelled_at is null),'[]'::jsonb)) order by t.id) from public.pf_tables t left join public.pf_orders o on o.table_id=t.id and o.status='open' and o.channel='salon' where t.active and r in ('admin','cash','waiter')),'[]'::jsonb),
 'sales',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'shift',pp.shift_id,'amount',pp.amount,'payments',pp.payments,'channel',case when o.channel='salon' then 'salão' else 'delivery' end,'ref',case when o.channel='salon' then coalesce(o.table_name_at_order,t.name,'Mesa') else '#'||o.id end,'driver',case when r='admin' then to_jsonb(o.driver_id) when o.driver_id is not null then 'true'::jsonb else null end,'at',pp.at,'remittedAt',o.remitted_at) order by o.id) from public.pf_orders o left join public.pf_tables t on t.id=o.table_id join lateral(select min(p.shift_id) shift_id,sum(p.amount) amount,jsonb_agg(jsonb_build_object('method',p.method,'value',p.amount,'actor',p.actor) order by p.id) payments,min(p.created_at) at from public.pf_payments p where p.order_id=o.id having count(*)>0) pp on true where r in ('admin','cash') and o.status='paid'),'[]'::jsonb),
 'shift',(select jsonb_build_object('id',sh.id,'initial',sh.initial,'at',sh.opened_at) from public.pf_shifts sh where sh.closed_at is null and r in ('admin','cash')),
 'shifts',coalesce((select jsonb_agg(jsonb_build_object('id',sh.id,'initial',sh.initial,'at',sh.opened_at,'counted',sh.counted,'difference',sh.difference,'closed',sh.closed_at) order by sh.id) from public.pf_shifts sh where sh.closed_at is not null and r in ('admin','cash')),'[]'::jsonb),
 'moves',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'shift',m.shift_id,'kind',m.kind,'value',m.amount,'reason',m.reason,'at',m.created_at) order by m.id) from public.pf_cash_moves m where r in ('admin','cash')),'[]'::jsonb),
 'stockLog',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'product',p.name,'qty',m.delta,'balance',m.balance,'why',m.reason,'at',m.created_at,'actor',coalesce(u.name,'WhatsApp IA')) order by m.id) from public.pf_stock_log m join public.pf_products p on p.id=m.product_id left join public.pf_profiles u on u.id=m.actor where r='admin'),'[]'::jsonb),
 'jobs',coalesce((select jsonb_agg(jsonb_build_object('id',j.id,'title',j.title,'kind',j.kind,'lines',j.lines,'status',j.status,'at',j.created_at,'detail',j.detail) order by j.id) from public.pf_print_jobs j where r in ('admin','cash')),'[]'::jsonb),
 'deliveries',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'customer',o.customer,'address',o.address,'zone',o.zone,'fee',o.fee,'fulfillment',o.fulfillment,'requestedChangeFor',o.requested_change_for,'source',o.source,'amount',coalesce((select sum(i.price::bigint*i.qty) from public.pf_items i where i.order_id=o.id and i.cancelled_at is null),0)+o.fee,'status',case when o.status='paid' then 'delivered' else o.status end,'driver',o.driver_id,'method',coalesce((select p.method from public.pf_payments p where p.order_id=o.id order by p.id limit 1),o.requested_method),'received',o.received,'change',o.change_amount,'reason',o.failure_reason,'items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'qty',i.qty,'price',i.price,'note',i.note) order by i.id) from public.pf_items i where i.order_id=o.id and i.cancelled_at is null),'[]'::jsonb)) order by o.id) from public.pf_orders o where o.channel='delivery' and (r in ('admin','cash') or (r='driver' and o.driver_id=uid))),'[]'::jsonb),
 'zones',coalesce((select jsonb_agg(jsonb_build_object('name',z.name,'fee',z.fee) order by z.name) from public.pf_zones z where z.active and r in ('admin','cash')),'[]'::jsonb),
 'conversations',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'customer',c.customer,'jid',c.external_id,'message',c.last_message,'paused',c.paused,'at',c.updated_at,'history',coalesce((select t.history from private.pf_threads t where t.conversation_id=c.id),'[]'::jsonb)) order by c.id) from public.pf_conversations c where r='admin'),'[]'::jsonb),
 'audit',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'action',case when x.action='cancel_item' then 'cancel' else x.action end,'actor',u.name,'at',x.created_at,'detail',case when x.action='cancel_item' then x.detail||jsonb_build_object('name',i.name) else x.detail end) order by x.id) from (select * from public.pf_audit where r='admin' and action<>'cancel' order by id desc limit 300) x join public.pf_profiles u on u.id=x.actor left join public.pf_items i on x.action='cancel_item' and i.id=x.entity),'[]'::jsonb),
 'settings',case when r='admin' then (select (to_jsonb(c)-'id')||jsonb_build_object('audio','groq') from private.pf_config c where id) else '{}'::jsonb end
 ) into data;
 if r='admin' then
 select jsonb_build_object('gemini',exists(select 1 from private.pf_secret_links where key='GEMINI_API_KEY'),'nvidia',exists(select 1 from private.pf_secret_links where key='NVIDIA_API_KEY'),'groq',exists(select 1 from private.pf_secret_links where key='GROQ_API_KEY'),'evolution',exists(select 1 from private.pf_secret_links where key='EVOLUTION_API_KEY'),'webhook',exists(select 1 from private.pf_secret_links where key='WEBHOOK_SECRET')) into provider_status;
 else provider_status='{}'::jsonb;end if;
 if r='admin' then select coalesce(jsonb_object_agg(case l.key when 'GROQ_AUDIO_MODEL' then 'audio' else lower(replace(l.key,'_MODEL','')) end,d.decrypted_secret),'{}'::jsonb) into models from private.pf_secret_links l join vault.decrypted_secrets d on d.id=l.secret_id where l.key in ('GEMINI_MODEL','NVIDIA_MODEL','GROQ_MODEL','GROQ_AUDIO_MODEL');else models='{}'::jsonb;end if;
 return jsonb_build_object('state',data,'actor',a,'revision',md5(data::text||provider_status::text||models::text),'live',true,'vaultAvailable',r='admin','providers',provider_status,'models',models,'aiEnabled',coalesce((data->'settings'->>'enabled')::boolean,false));
end $function$;

CREATE OR REPLACE FUNCTION private.pf_action(p_action text, p_payload jsonb, p_request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.pf_role; uid uuid; o public.pf_orders%rowtype; sh public.pf_shifts%rowtype; x public.pf_products%rowtype; item jsonb; v bigint; due bigint; received_v integer; method_v text; lines_v jsonb; z public.pf_zones%rowtype; old_req private.pf_requests%rowtype; item_row public.pf_items%rowtype; extra bigint;
begin
 uid=auth.uid();r=private.role_of();
 if uid is null or r is null or r='print_agent' or p_request is null or jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>65536 then raise exception 'Acesso ou operação inválida' using errcode='42501';end if;
 perform pg_advisory_xact_lock(6042501);
 select * into old_req from private.pf_requests where actor=uid and request_id=p_request;
 if found then
  if old_req.action<>p_action or old_req.payload<>p_payload then raise exception 'Identificador de solicitação reutilizado';end if;
  return jsonb_build_object('ok',true,'duplicate',true);
 end if;
 if p_action in ('add','send','bill','pay','sendBatch') then
  select id into v from public.pf_orders where table_id=(p_payload->>'table')::bigint and channel='salon' and status='open';
  if not(p_payload?'orderId') or v is distinct from (p_payload->>'orderId')::bigint then raise exception 'A comanda mudou em outro dispositivo; atualize a tela';end if;
 end if;
 case p_action
 when 'table' then perform private.pf_create_table(p_payload->>'name');
 when 'tableEdit' then
  perform private.require_role('admin','cash','waiter');
  if length(trim(coalesce(p_payload->>'name',''))) not between 1 and 60 then raise exception 'Identificação inválida';end if;
  update public.pf_tables set name=trim(p_payload->>'name') where id=(p_payload->>'table')::bigint and active and name=p_payload->>'previousName';
  if not found then raise exception 'Mesa alterada em outro dispositivo; atualize a tela';end if;
 when 'tableDelete' then
  perform private.require_role('admin','cash','waiter');
  perform 1 from public.pf_tables where id=(p_payload->>'table')::bigint and active and name=p_payload->>'previousName' for update;
  if not found then raise exception 'Mesa alterada em outro dispositivo; atualize a tela';end if;
  if exists(select 1 from public.pf_orders where table_id=(p_payload->>'table')::bigint and status='open') then raise exception 'Não é possível excluir uma mesa com comanda aberta';end if;
  update public.pf_tables set active=false where id=(p_payload->>'table')::bigint;
 when 'add' then perform private.pf_add_item((p_payload->>'table')::bigint,(p_payload->>'product')::bigint,(p_payload->>'qty')::integer,coalesce(p_payload->>'size','M'),(p_payload->>'second')::bigint,array(select value::bigint from jsonb_array_elements_text(coalesce(p_payload->'extras','[]'::jsonb))),coalesce(p_payload->>'note',''));
 when 'sendBatch' then
  perform private.require_role('admin','cash','waiter');
  if jsonb_typeof(p_payload->'items') is distinct from 'array' or jsonb_array_length(p_payload->'items') not between 1 and 30 then raise exception 'Carrinho inválido';end if;
  perform 1 from public.pf_tables where id=(p_payload->>'table')::bigint and active for update;
  if not found then raise exception 'Mesa inválida';end if;
  if v is null then insert into public.pf_orders(channel,table_id,created_by) values('salon',(p_payload->>'table')::bigint,uid) returning id into v;end if;
  if exists(select 1 from public.pf_items where order_id=v and cancelled_at is null and sent_at is null) then raise exception 'Envie ou cancele os itens antigos pendentes antes de enviar novo lote';end if;
  for item in select value from jsonb_array_elements(p_payload->'items') loop
   if not(item?'expectedPrice') then raise exception 'Preço esperado obrigatório';end if;
   perform private.pf_add_catalog_item(v,item,false);
  end loop;
  perform private.pf_send_order(v);
 when 'send' then
  select id into v from public.pf_orders where table_id=(p_payload->>'table')::bigint and status='open';perform private.pf_send_order(v);
 when 'cancel' then
  if not exists(select 1 from public.pf_items i join public.pf_orders o2 on o2.id=i.order_id where i.id=(p_payload->>'item')::bigint and o2.table_id=(p_payload->>'table')::bigint and o2.status='open') then raise exception 'Item não pertence à comanda';end if;
  perform private.pf_cancel_item((p_payload->>'item')::bigint,coalesce(p_payload->>'reason',''));
 when 'bill' then
  perform private.require_role('admin','cash','waiter');
  select * into o from public.pf_orders where table_id=(p_payload->>'table')::bigint and status='open' for update;
  if not found then raise exception 'Comanda vazia';end if;
  select jsonb_agg(qty||'x '||name||' · R$ '||to_char(price::numeric*qty/100,'FM999999990.00') order by id),sum(price::bigint*qty) into lines_v,due from public.pf_items where order_id=o.id and cancelled_at is null;
  if due is null then raise exception 'Comanda vazia';end if;
  insert into public.pf_print_jobs(order_id,kind,title,lines) select o.id,'bill',t.name,lines_v||jsonb_build_array('TOTAL R$ '||to_char(due::numeric/100,'FM999999990.00')) from public.pf_tables t where id=o.table_id;
 when 'pay' then
  select id into v from public.pf_orders where table_id=(p_payload->>'table')::bigint and status='open';
  perform private.pf_pay_order_v2(v,(select jsonb_agg(jsonb_build_object('method',value->>'method','amount',value->'value')) from jsonb_array_elements(p_payload->'payments')),coalesce((p_payload->>'print')::boolean,true));
 when 'open' then perform private.pf_open_shift((p_payload->>'initial')::integer);
 when 'move' then perform private.pf_cash_move(p_payload->>'kind',(p_payload->>'value')::integer,p_payload->>'reason');
 when 'close' then
  perform private.require_role('admin','cash');
  select * into sh from public.pf_shifts where closed_at is null for update;
  if not found then raise exception 'Caixa fechado';end if;
  if exists(select 1 from public.pf_orders o2 join public.pf_payments p2 on p2.order_id=o2.id where p2.shift_id=sh.id and o2.channel='delivery' and o2.fulfillment='delivery' and p2.method='Dinheiro' and o2.remitted_at is null) then raise exception 'Há dinheiro de entregadores sem repasse confirmado';end if;
  perform private.pf_close_shift((p_payload->>'counted')::integer);
 when 'pizzaSize' then
  perform private.require_role('admin');
  insert into public.pf_pizza_sizes(code,name,max_flavors,active) values(upper(trim(p_payload->>'code')),trim(p_payload->>'name'),(p_payload->>'maxFlavors')::integer,coalesce((p_payload->>'active')::boolean,true))
  on conflict(code) do update set name=excluded.name,max_flavors=excluded.max_flavors,active=excluded.active;
  -- Only explicitly supplied metadata is changed. Older clients preserve the facts.
  update public.pf_pizza_sizes set
   slices=case when p_payload?'slices' then (p_payload->>'slices')::integer else slices end,
   diameter_cm=case when p_payload?'diameterCm' then (p_payload->>'diameterCm')::numeric else diameter_cm end,
   serves_min=case when p_payload?'servesMin' then (p_payload->>'servesMin')::integer else serves_min end,
   serves_max=case when p_payload?'servesMax' then (p_payload->>'servesMax')::integer else serves_max end
  where code=upper(trim(p_payload->>'code'));

 when 'product' then
  perform private.require_role('admin');
  p_payload=p_payload-'cost';
  if nullif(trim(p_payload->>'name'),'') is null then raise exception 'Nome obrigatório';end if;
  v=nullif(p_payload->>'id','0')::bigint;
  if v is null then insert into public.pf_products(name,category,price,cost,min_stock,stock) values(trim(p_payload->>'name'),p_payload->>'category',(p_payload->>'price')::integer,0,(p_payload->>'min')::integer,case when (p_payload->>'control')::boolean then 0 else null end) returning id into v;
  else update public.pf_products set name=trim(p_payload->>'name'),category=p_payload->>'category',price=(p_payload->>'price')::integer,min_stock=(p_payload->>'min')::integer,active=(p_payload->>'active')::boolean where id=v;if not found then raise exception 'Produto inválido';end if;end if;
 if p_payload?'prices' then
  if jsonb_typeof(p_payload->'prices') is distinct from 'object' then raise exception 'Tabela de preços inválida';end if;
  if exists(select 1 from jsonb_each_text(p_payload->'prices') as kv(k,val) left join public.pf_pizza_sizes sz2 on sz2.code=kv.k where sz2.code is null or kv.val is null or kv.val !~ '^[1-9][0-9]{0,7}$') then raise exception 'Preço ou tamanho inválido';end if;
  update public.pf_products set size_prices=case when category='Pizza' then p_payload->'prices' else '{}'::jsonb end where id=v;
  end if;
  if p_payload?'ingredients' then
   if jsonb_typeof(p_payload->'ingredients')='null' then
    update public.pf_products set ingredients=null where id=v;
   else
    if jsonb_typeof(p_payload->'ingredients') is distinct from 'array' then raise exception 'Ingredientes inválidos';end if;
    if jsonb_array_length(p_payload->'ingredients')>40 or exists(select 1 from jsonb_array_elements(p_payload->'ingredients') e where jsonb_typeof(e) is distinct from 'string' or length(trim(e#>>'{}')) not between 1 and 120) then raise exception 'Ingredientes inválidos';end if;
    update public.pf_products set ingredients=case when jsonb_array_length(p_payload->'ingredients')=0 then null else array(select trim(e#>>'{}') from jsonb_array_elements(p_payload->'ingredients') e) end where id=v;
   end if;
  end if;
 when 'stock' then
  perform private.require_role('admin');
  p_payload=p_payload-'cost';v=(p_payload->>'product')::bigint;
  select * into x from public.pf_products where id=v and stock is not null for update;
  if not found or coalesce((p_payload->>'qty')::integer,0)=0 or nullif(trim(p_payload->>'reason'),'') is null then raise exception 'Movimentação inválida';end if;
  if p_payload?'expectedStock' and (p_payload->>'expectedStock')::integer is distinct from x.stock then raise exception 'Saldo alterado em outro dispositivo; atualize antes de ajustar';end if;
  if x.category='Pizza' and (p_payload->>'price') is not null then raise exception 'Altere preços de pizza por tamanho no cardápio';end if;
  perform private.stock_delta(v,(p_payload->>'qty')::integer,p_payload->>'reason');
  update public.pf_products set price=coalesce((p_payload->>'price')::integer,price) where id=v;
 when 'userEdit' then
  perform private.require_role('admin');
  if length(trim(coalesce(p_payload->>'name',''))) not between 1 and 120 or coalesce(p_payload->>'role','') not in ('cash','waiter','driver','print_agent') then raise exception 'Dados de acesso inválidos';end if;
  update public.pf_profiles set name=trim(p_payload->>'name'),role=(p_payload->>'role')::public.pf_role
   where id=(p_payload->>'id')::uuid and id<>uid and role<>'admin'
   and name=p_payload->>'previousName' and role::text=p_payload->>'previousRole'
   and (role::text=p_payload->>'role' or (role<>'print_agent' and p_payload->>'role'<>'print_agent'
   and not exists(select 1 from public.pf_orders od where od.driver_id=pf_profiles.id and od.status='out')));
  if not found then raise exception 'Acesso protegido, alterado ou com entrega em andamento';end if;
 when 'toggleUser' then
  perform private.require_role('admin');
  update public.pf_profiles set active=not active where id=(p_payload->>'id')::uuid and role<>'admin' and id<>uid and not exists(select 1 from public.pf_orders o2 where o2.driver_id=pf_profiles.id and o2.status='out');
  if not found then raise exception 'Usuário protegido ou inexistente';end if;
 when 'zone' then
  perform private.require_role('admin');
  if nullif(trim(p_payload->>'name'),'') is null then raise exception 'Bairro obrigatório';end if;
  insert into public.pf_zones(name,fee) values(trim(p_payload->>'name'),(p_payload->>'fee')::integer) on conflict(name) do update set fee=excluded.fee,active=true;
 when 'delivery' then
  perform private.require_role('admin','cash');
  select * into z from public.pf_zones where lower(name)=lower(trim(p_payload->>'zone')) and active order by name limit 1;
  if not found or nullif(trim(p_payload->>'customer'),'') is null or nullif(trim(p_payload->>'address'),'') is null or coalesce(jsonb_typeof(p_payload->'items'),'null')<>'array' or jsonb_array_length(p_payload->'items') not between 1 and 30 then raise exception 'Pedido inválido';end if;
  insert into public.pf_orders(channel,status,created_by,customer,address,zone,fee,requested_method) values('delivery','confirmed',uid,left(p_payload->>'customer',200),left(p_payload->>'address',400),z.name,z.fee,p_payload->>'method') returning id into v;
  for item in select value from jsonb_array_elements(p_payload->'items') loop perform private.pf_add_delivery_item(v,item);end loop;
  select jsonb_agg(qty||'x '||name||case when note<>'' then ' | '||note else '' end order by id) into lines_v from public.pf_items where order_id=v;
  insert into public.pf_print_jobs(order_id,kind,title,lines) values(v,'kitchen','Delivery #'||v,lines_v);
 when 'cancelDelivery' then
  perform private.require_role('admin','cash');
  select * into o from public.pf_orders where id=(p_payload->>'id')::bigint and channel='delivery' and status in ('confirmed','failed') for update;
  if not found or nullif(trim(p_payload->>'reason'),'') is null then raise exception 'Pedido não pode ser cancelado; informe motivo';end if;
  for item_row in select * from public.pf_items where order_id=o.id and cancelled_at is null loop
   if cardinality(item_row.flavor_ids)>0 then foreach extra in array item_row.flavor_ids loop perform private.stock_delta(extra,item_row.qty,'Cancelamento delivery');end loop;else perform private.stock_delta(item_row.product_id,item_row.qty,'Cancelamento delivery');if item_row.second_id is not null and item_row.second_id<>item_row.product_id then perform private.stock_delta(item_row.second_id,item_row.qty,'Cancelamento delivery');end if;end if;
   foreach extra in array item_row.extra_ids loop perform private.stock_delta(extra,item_row.qty,'Cancelamento delivery');end loop;
  end loop;
  update public.pf_items set cancelled_at=now(),cancelled_by=uid,cancel_reason=left(p_payload->>'reason',400) where order_id=o.id and cancelled_at is null;
  update public.pf_orders set status='cancelled',failure_reason=left(p_payload->>'reason',400) where id=o.id;
 when 'dispatch' then
  perform private.require_role('admin','cash');
  if not exists(select 1 from public.pf_shifts where closed_at is null) or not exists(select 1 from public.pf_profiles where id=(p_payload->>'driver')::uuid and active and role='driver') then raise exception 'Abra o caixa e selecione entregador ativo';end if;
  update public.pf_orders set status='out',driver_id=(p_payload->>'driver')::uuid,failure_reason=null where id=(p_payload->>'id')::bigint and channel='delivery' and fulfillment='delivery' and status in ('confirmed','failed');
  if not found then raise exception 'Entrega inválida';end if;
 when 'pickupPay' then
  perform private.require_role('admin','cash');
  select * into sh from public.pf_shifts where closed_at is null for update;
  if not found then raise exception 'Caixa fechado';end if;
  select * into o from public.pf_orders where id=(p_payload->>'id')::bigint and channel='delivery' and fulfillment='pickup' and status='confirmed' for update;
  if not found then raise exception 'Retirada inválida';end if;
  select coalesce(sum(price::bigint*qty),0) into due from public.pf_items where order_id=o.id and cancelled_at is null;
  method_v=p_payload->>'method';
  if method_v is null or method_v not in ('Pix','Dinheiro','Cartão') or due<=0 then raise exception 'Pagamento inválido';end if;
  insert into public.pf_payments(order_id,shift_id,method,amount,actor) values(o.id,sh.id,method_v,due,uid);
  update public.pf_orders set status='paid',received=due,change_amount=0 where id=o.id;
  if coalesce((p_payload->>'print')::boolean,true) then insert into public.pf_print_jobs(order_id,kind,title,lines) values(o.id,'receipt','Retirada #'||o.id,jsonb_build_array('Total R$ '||to_char(due::numeric/100,'FM999999990.00'),method_v));end if;
 when 'delivered' then
  perform private.require_role('driver');
  select * into sh from public.pf_shifts where closed_at is null for update;
  if not found then raise exception 'Caixa fechado';end if;
  select * into o from public.pf_orders where id=(p_payload->>'id')::bigint and channel='delivery' and status='out' and driver_id=uid for update;
  if not found then raise exception 'Entrega inválida';end if;
  select coalesce(sum(price::bigint*qty),0)+o.fee into due from public.pf_items where order_id=o.id and cancelled_at is null;
  method_v=p_payload->>'method';received_v=case when method_v='Dinheiro' then (p_payload->>'received')::integer else due::integer end;
  if method_v is null or method_v not in ('Pix','Dinheiro','Cartão') or received_v is null or received_v<due or due<=0 then raise exception 'Pagamento inválido';end if;
  insert into public.pf_payments(order_id,shift_id,method,amount,actor) values(o.id,sh.id,method_v,due,uid);
  update public.pf_orders set status='paid',received=received_v,change_amount=received_v-due where id=o.id;
 when 'failed' then
  perform private.require_role('driver');
  if nullif(trim(p_payload->>'reason'),'') is null then raise exception 'Informe motivo';end if;
  update public.pf_orders set status='failed',failure_reason=left(p_payload->>'reason',400) where id=(p_payload->>'id')::bigint and channel='delivery' and status='out' and driver_id=uid;
  if not found then raise exception 'Entrega inválida';end if;
 when 'remit' then
  perform private.require_role('admin');
  update public.pf_orders set remitted_at=now(),remitted_by=uid where id=(p_payload->>'id')::bigint and channel='delivery' and fulfillment='delivery' and status='paid' and remitted_at is null and exists(select 1 from public.pf_payments p2 join public.pf_shifts sh2 on sh2.id=p2.shift_id where p2.order_id=pf_orders.id and sh2.closed_at is null and p2.method='Dinheiro');
  if not found then raise exception 'Repasse inválido';end if;
 when 'pause' then
  perform private.require_role('admin');update public.pf_conversations set paused=not paused where id=(p_payload->>'id')::bigint;
  if not found then raise exception 'Conversa inválida';end if;
  update private.pf_threads t set pause_until=case when c.paused then now()+make_interval(hours=>(select human_pause_hours from private.pf_config where id)) else null end from public.pf_conversations c where c.id=t.conversation_id and c.id=(p_payload->>'id')::bigint;
 when 'handoffSettings' then
  perform private.require_role('admin');
  if coalesce(p_payload->>'recipient','')<>'' and (p_payload->>'recipient')!~'^(\d{8,16}|[0-9-]{8,32}@g[.]us)$' then raise exception 'Destino inválido';end if;
  if coalesce(p_payload->>'hours','')!~'^[0-9]{1,2}$' or (p_payload->>'hours')::int not between 1 and 48 then raise exception 'Pausa inválida';end if;
  update private.pf_config set alert_recipient=coalesce(p_payload->>'recipient',''),human_pause_hours=(p_payload->>'hours')::int where id;
 when 'hours' then
  perform private.require_role('admin');
  if jsonb_typeof(p_payload->'hours') is distinct from 'object' then raise exception 'Horários inválidos';end if;
  if exists(select 1 from jsonb_each(p_payload->'hours') as h(k,val) where k not in ('0','1','2','3','4','5','6') or jsonb_typeof(val) is distinct from 'object' or coalesce(val->>'open','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(val->>'close','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or val->>'open'=val->>'close') then raise exception 'Horários inválidos';end if;
  update private.pf_config set hours=p_payload->'hours' where id;
 when 'training' then
  perform private.require_role('admin');
  if jsonb_typeof(p_payload->'value') is distinct from 'object' or jsonb_typeof(p_payload->'value'->'about') is distinct from 'string' or length(p_payload->'value'->>'about')>1500 or jsonb_typeof(p_payload->'value'->'faq') is distinct from 'array' then raise exception 'Treinamento inválido';end if;
  if jsonb_array_length(p_payload->'value'->'faq')>20 or octet_length((p_payload->'value')::text)>16000 then raise exception 'Base de treinamento excede o limite';end if;
  if exists(select 1 from jsonb_array_elements(p_payload->'value'->'faq') f where jsonb_typeof(f) is distinct from 'object' or jsonb_typeof(f->'q') is distinct from 'string' or jsonb_typeof(f->'a') is distinct from 'string' or length(trim(f->>'q')) not between 1 and 180 or length(trim(f->>'a')) not between 1 and 600) then raise exception 'Pergunta ou resposta inválida';end if;
  if exists(select 1 from jsonb_array_elements(p_payload->'value'->'faq') f group by lower(trim(f->>'q')) having count(*)>1) then raise exception 'Pergunta duplicada';end if;
  update private.pf_config set training=p_payload->'value' where id and training is not distinct from p_payload->'expected';
  if not found then raise exception 'Treinamento alterado; atualize o painel e revise';end if;
 when 'settings' then
  perform private.require_role('admin');
  if coalesce(p_payload->>'provider','') not in ('gemini','nvidia','groq') or coalesce(p_payload->>'fallback','') not in ('gemini','nvidia','groq') then raise exception 'Provedor inválido';end if;
  if p_payload?'fallback_routes' and (jsonb_typeof(p_payload->'fallback_routes') is distinct from 'object' or coalesce(p_payload->'fallback_routes'->>'gemini','') not in ('nvidia','groq') or coalesce(p_payload->'fallback_routes'->>'nvidia','') not in ('gemini','groq') or coalesce(p_payload->'fallback_routes'->>'groq','') not in ('gemini','nvidia')) then raise exception 'Contingência inválida';end if;
  update private.pf_config set provider=p_payload->>'provider',fallback=p_payload->>'fallback',model=left(coalesce(p_payload->>'model',''),150),instructions=left(coalesce(p_payload->>'instructions',''),4000),fallback_routes=coalesce(p_payload->'fallback_routes',fallback_routes),attendant_name=left(coalesce(p_payload->>'attendant_name',attendant_name),80),tone=left(coalesce(p_payload->>'tone',tone),40),emoji=coalesce((p_payload->>'emoji')::boolean,emoji),upsell=coalesce((p_payload->>'upsell')::boolean,upsell),enabled=false where id;
 when 'aiEdit' then
  perform private.require_role('admin');
  if p_payload->>'kind'='instructions' then
   if jsonb_typeof(p_payload->'value') is distinct from 'string' or length(p_payload->>'value') not between 1 and 4000 then raise exception 'Instruções inválidas';end if;
   update private.pf_config set instructions=p_payload->>'value',enabled=false where id and instructions is not distinct from p_payload->>'expected';
   if not found then raise exception 'Instruções alteradas; gere nova proposta';end if;
  elsif p_payload->>'kind'='new_product' then
   item=p_payload->'value';
   if jsonb_typeof(item) is distinct from 'object' or exists(select 1 from jsonb_object_keys(item) k where k not in ('name','category','price','prices','control','min','active')) or p_payload->'expected' is distinct from 'null'::jsonb or length(trim(coalesce(item->>'name',''))) not between 1 and 120 or coalesce(item->>'category','') not in ('Pizza','Bebida','Porção','Adicional') or coalesce(item->>'price','') !~ '^[1-9][0-9]{0,7}$' or jsonb_typeof(item->'prices') is distinct from 'object' or item->'active' is distinct from 'true'::jsonb or item->'min' is distinct from '0'::jsonb or item->'control' is distinct from to_jsonb(item->>'category'='Bebida') then raise exception 'Novo produto inválido';end if;
   if exists(select 1 from public.pf_products where lower(trim(name))=lower(trim(item->>'name'))) then raise exception 'Produto já cadastrado; atualize a proposta';end if;
   if item->>'category'='Pizza' then
    if item->'prices'='{}'::jsonb or exists(select 1 from jsonb_each_text(item->'prices') kv(k,val) left join public.pf_pizza_sizes sz on sz.code=kv.k and sz.active where sz.code is null or val is null or val !~ '^[1-9][0-9]{0,7}$') or not exists(select 1 from jsonb_each_text(item->'prices') kv(k,val) where val=item->>'price') then raise exception 'Preço ou tamanho inválido';end if;
   elsif item->'prices'<>'{}'::jsonb then raise exception 'Tabela não permitida';end if;
   insert into public.pf_products(name,category,price,cost,min_stock,stock,active,size_prices) values(trim(item->>'name'),item->>'category',(item->>'price')::integer,0,0,case when item->>'category'='Bebida' then 0 else null end,true,item->'prices');
  elsif p_payload->>'kind'='zone' then
   if jsonb_typeof(p_payload->'value') is distinct from 'object' or exists(select 1 from jsonb_object_keys(p_payload->'value') k where k<>'fee') or coalesce(p_payload->'value'->>'fee','')!~'^[0-9]{1,8}$' then raise exception 'Taxa inválida';end if;
   update public.pf_zones set fee=(p_payload->'value'->>'fee')::integer where name=p_payload->>'name' and active and jsonb_build_object('fee',fee)=p_payload->'expected';
   if not found then raise exception 'Taxa alterada; gere nova proposta';end if;
  elsif p_payload->>'kind'='hours' then
   if coalesce(p_payload->>'day','')!~'^[0-6]$' or not (p_payload?'value') then raise exception 'Dia inválido';end if;
   item=p_payload->'value';
   if item<>'null'::jsonb and (jsonb_typeof(item) is distinct from 'object' or exists(select 1 from jsonb_object_keys(item) k where k not in ('open','close')) or coalesce(item->>'open','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(item->>'close','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or item->>'open'=item->>'close') then raise exception 'Horário inválido';end if;
   if item='null'::jsonb and exists(select 1 from private.pf_config where id and hours ? (p_payload->>'day') and (hours-(p_payload->>'day'))='{}'::jsonb) then raise exception 'Remover o último horário deixaria o atendimento sem restrição; use o botão de desligar IA';end if;
   update private.pf_config set hours=case when item='null'::jsonb then hours-(p_payload->>'day') else jsonb_set(hours,array[p_payload->>'day'],item,true) end where id and coalesce(hours->(p_payload->>'day'),'null'::jsonb)=p_payload->'expected';
   if not found then raise exception 'Horário alterado; gere nova proposta';end if;
  elsif p_payload->>'kind'='faq' then
   item=p_payload->'value';
   if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'about') is distinct from 'string' or jsonb_typeof(item->'faq') is distinct from 'array' or length(item->>'about')>1500 or octet_length(item::text)>16000 then raise exception 'Treinamento inválido';end if;
   if jsonb_array_length(item->'faq')>20 or exists(select 1 from jsonb_array_elements(item->'faq') f where jsonb_typeof(f) is distinct from 'object' or jsonb_typeof(f->'q') is distinct from 'string' or jsonb_typeof(f->'a') is distinct from 'string' or length(trim(f->>'q')) not between 1 and 180 or length(trim(f->>'a')) not between 1 and 600) or exists(select 1 from jsonb_array_elements(item->'faq') f group by lower(trim(f->>'q')) having count(*)>1) then raise exception 'FAQ inválida';end if;
   update private.pf_config set training=item where id and training=p_payload->'expected' and training->'about'=item->'about';
   if not found then raise exception 'Treinamento alterado; gere nova proposta';end if;
  elsif p_payload->>'kind'='product' then
   v=(p_payload->>'id')::bigint;
   select * into x from public.pf_products where id=v for update;
   if not found or jsonb_build_object('name',x.name,'price',x.price,'prices',x.size_prices,'active',x.active) is distinct from p_payload->'expected' then raise exception 'Produto alterado; gere nova proposta';end if;
   if jsonb_typeof(p_payload->'value') is distinct from 'object' or exists(select 1 from jsonb_object_keys(p_payload->'value') k where k not in ('name','price','prices','active')) then raise exception 'Alteração não permitida';end if;
   if p_payload->'value'?'name' and (jsonb_typeof(p_payload->'value'->'name') is distinct from 'string' or length(trim(p_payload->'value'->>'name')) not between 1 and 120) then raise exception 'Nome inválido';end if;
   if p_payload->'value'?'active' and jsonb_typeof(p_payload->'value'->'active') is distinct from 'boolean' then raise exception 'Situação inválida';end if;
   if p_payload->'value'?'price' and (x.category='Pizza' or coalesce(p_payload->'value'->>'price','') !~ '^[1-9][0-9]{0,7}$') then raise exception 'Preço inválido';end if;
   if p_payload->'value'?'prices' then
    if x.category<>'Pizza' or jsonb_typeof(p_payload->'value'->'prices') is distinct from 'object' then raise exception 'Tabela de preços inválida';end if;
    if exists(select 1 from jsonb_each_text(p_payload->'value'->'prices') kv(k,val) left join public.pf_pizza_sizes z3 on z3.code=kv.k where z3.code is null or kv.val is null or kv.val !~ '^[1-9][0-9]{0,7}$') then raise exception 'Preço ou tamanho inválido';end if;
   end if;
   update public.pf_products set name=coalesce(trim(p_payload->'value'->>'name'),name),price=coalesce((p_payload->'value'->>'price')::integer,price),size_prices=case when p_payload->'value'?'prices' then size_prices||(p_payload->'value'->'prices') else size_prices end,active=coalesce((p_payload->'value'->>'active')::boolean,active) where id=v;
  else raise exception 'Tipo de alteração não permitido';end if;
 when 'reprint' then
  perform private.require_role('admin','cash');
  if nullif(trim(p_payload->>'reason'),'') is null then raise exception 'Informe motivo da reimpressão';end if;
  insert into public.pf_print_jobs(order_id,kind,title,lines)
   select order_id,kind,title,jsonb_build_array('2ª VIA — '||left(p_payload->>'reason',120))||lines from public.pf_print_jobs where id=(p_payload->>'id')::bigint and status in ('uncertain','spooled','manual');
  if not found then raise exception 'Aguarde o agente; job ainda pendente ou em processamento';end if;
 when 'print' then
  perform private.require_role('admin','cash');
  update public.pf_print_jobs set status='manual',completed_at=now(),detail='Confirmado pelo operador' where id=(p_payload->>'id')::bigint and status='pending';
  if not found then raise exception 'Job indisponível; confira a fila';end if;
 else raise exception 'Operação não permitida';
 end case;
 insert into private.pf_requests(actor,request_id,action,payload) values(uid,p_request,p_action,p_payload);
 insert into public.pf_audit(actor,action,detail) values(uid,p_action,jsonb_build_object('request',p_request,'profile',case when p_action in ('userEdit','toggleUser') then p_payload->>'id' else null end,'role',case when p_action='userEdit' then p_payload->>'role' else null end,'previousRole',case when p_action='userEdit' then p_payload->>'previousRole' else null end,'table',case when p_action in ('tableEdit','tableDelete') then p_payload->'table' else null end,'previousName',case when p_action in ('tableEdit','tableDelete') then p_payload->>'previousName' else null end,'name',case when p_action in ('table','tableEdit') then p_payload->>'name' else null end,'reason',case when p_action in ('cancelDelivery','reprint') then left(p_payload->>'reason',400) else null end));
 return jsonb_build_object('ok',true);
end $function$;
