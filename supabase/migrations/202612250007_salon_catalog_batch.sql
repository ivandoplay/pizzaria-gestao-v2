-- Pizza Flow 0.6: catálogo explícito, pedidos em lote e recebimento no salão.
-- Valores iniciais preservam o catálogo legado; revisar preços antes de operar.
create table public.pf_pizza_sizes (
 code text primary key check(code ~ '^[A-Z0-9_-]{1,16}$'),
 name text not null check(length(trim(name)) between 1 and 60),
 max_flavors integer not null check(max_flavors between 1 and 8),
 active boolean not null default true
);
alter table public.pf_pizza_sizes enable row level security;
revoke all on public.pf_pizza_sizes from public,anon,authenticated;
grant select on public.pf_pizza_sizes to service_role;
insert into public.pf_pizza_sizes(code,name,max_flavors) values ('P','Pequena',1),('M','Média',2),('G','Grande',3);
alter table public.pf_products add column size_prices jsonb not null default '{}'::jsonb check(jsonb_typeof(size_prices)='object');
update public.pf_products set size_prices=jsonb_build_object('P',round(price::numeric*0.8)::integer,'M',price,'G',round(price::numeric*1.2)::integer) where category='Pizza';
alter table public.pf_items add column flavor_ids bigint[] not null default '{}'::bigint[], add column pizza_size text, add column print_job_id bigint references public.pf_print_jobs(id);
create index pf_items_print_job_idx on public.pf_items(print_job_id);
create function private.pf_add_catalog_item(p_order bigint,spec jsonb,p_sent boolean) returns bigint
language plpgsql security definer set search_path='' as $$
declare x public.pf_products%rowtype; e public.pf_products%rowtype; z public.pf_pizza_sizes%rowtype; ids bigint[]; ex bigint[]; f bigint; q integer; sz text; price_v integer; sum_v bigint:=0; label_v text; product_v bigint; result bigint; v text;
begin
 q=(spec->>'qty')::integer; sz=coalesce(spec->>'size','M'); product_v=(spec->>'product')::bigint;
 if q is null or q not between 1 and 99 or length(coalesce(spec->>'note',''))>200 then raise exception 'Quantidade ou observação inválida'; end if;
 ex=array(select value::bigint from jsonb_array_elements_text(coalesce(spec->'extras','[]'::jsonb)));
 if cardinality(ex)>1 or array_position(ex,null) is not null then raise exception 'Selecione somente uma borda'; end if;
 select * into x from public.pf_products where id=product_v and active for update;
 if not found or x.category='Adicional' then raise exception 'Produto indisponível'; end if;
 label_v=x.name;price_v=x.price;
 if x.category='Pizza' then
  select * into z from public.pf_pizza_sizes where code=sz and active;
  if not found then raise exception 'Tamanho indisponível'; end if;
  ids=case when spec?'flavors' then array(select value::bigint from jsonb_array_elements_text(spec->'flavors')) else array_remove(array[product_v,(spec->>'second')::bigint],null) end;
  if cardinality(ids) not between 1 and z.max_flavors or ids[1] is distinct from product_v or array_position(ids,null) is not null or (select count(distinct i) from unnest(ids) i)<>cardinality(ids) then raise exception 'Quantidade ou combinação de sabores inválida';end if;
  label_v='';
  foreach f in array ids loop
   select * into x from public.pf_products where id=f and active and category='Pizza' for update;
   if not found then raise exception 'Sabor indisponível';end if;
   v=x.size_prices->>sz;
   if v is null or v !~ '^[0-9]{1,8}$' or v::integer<=0 then raise exception 'Sabor sem preço para o tamanho selecionado';end if;
   sum_v=sum_v+v::integer;label_v=concat_ws(' + ',nullif(label_v,''),x.name);
   perform private.stock_delta(f,-q,'Reserva pizza');
  end loop;
  price_v=round(sum_v::numeric/cardinality(ids))::integer;label_v=label_v||' · '||z.name;
  foreach f in array ex loop
   select * into e from public.pf_products where id=f and active and category='Adicional' for update;
   if not found then raise exception 'Borda indisponível';end if;
   price_v=price_v+e.price;label_v=label_v||' · '||e.name;perform private.stock_delta(f,-q,'Reserva borda');
  end loop;
 else
  if spec?'flavors' or (spec->>'second') is not null or cardinality(ex)>0 then raise exception 'Sabores e bordas somente para pizzas';end if;
  ids='{}';sz=null;perform private.stock_delta(product_v,-q,'Reserva produto');
 end if;
 if spec?'expectedPrice' and (spec->>'expectedPrice')::integer is distinct from price_v then raise exception 'Preço atualizado; confira novamente o carrinho';end if;
 insert into public.pf_items(order_id,product_id,second_id,extra_ids,flavor_ids,pizza_size,name,price,qty,note,sent_at)
 values(p_order,product_v,ids[2],ex,ids,sz,label_v,price_v,q,coalesce(spec->>'note',''),case when p_sent then now() end) returning id into result;
 return result;
end $$;
revoke all on function private.pf_add_catalog_item(bigint,jsonb,boolean) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION private.pf_add_item(p_table bigint, p_product bigint, p_qty integer, p_size text DEFAULT 'M'::text, p_second bigint DEFAULT NULL::bigint, p_extras bigint[] DEFAULT '{}'::bigint[], p_note text DEFAULT ''::text)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o bigint;
begin
 perform private.require_role('admin','cash','waiter');
 perform 1 from public.pf_tables where id=p_table and active for update;
 if not found then raise exception 'Mesa inválida';end if;
 select id into o from public.pf_orders where table_id=p_table and channel='salon' and status='open' for update;
 if o is null then insert into public.pf_orders(channel,table_id,created_by) values('salon',p_table,auth.uid()) returning id into o;end if;
 return private.pf_add_catalog_item(o,jsonb_build_object('product',p_product,'qty',p_qty,'size',p_size,'second',p_second,'extras',to_jsonb(p_extras),'note',p_note),false);
end $function$;
CREATE OR REPLACE FUNCTION private.pf_add_delivery_item(p_order bigint, spec jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin perform private.pf_add_catalog_item(p_order,spec,true);end $function$;
CREATE OR REPLACE FUNCTION private.pf_cancel_item(p_item bigint, p_reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare item public.pf_items%rowtype; o bigint; extra bigint;
begin
 perform private.require_role('admin','cash','waiter');
 select order_id into o from public.pf_items where id=p_item;
 perform 1 from public.pf_orders where id=o and channel='salon' and status='open' for update;
 if not found then raise exception 'Comanda fechada'; end if;
 select * into item from public.pf_items where id=p_item and cancelled_at is null for update;
 if not found then raise exception 'Item inválido'; end if;
 perform 1 from public.pf_products where id=any(array[item.product_id,item.second_id]||item.extra_ids) order by id for update;
 if cardinality(item.flavor_ids)>0 then foreach extra in array item.flavor_ids loop perform private.stock_delta(extra,item.qty,'Cancelamento');end loop;else perform private.stock_delta(item.product_id,item.qty,'Cancelamento');if item.second_id is not null and item.second_id<>item.product_id then perform private.stock_delta(item.second_id,item.qty,'Cancelamento');end if;end if;
 foreach extra in array item.extra_ids loop perform private.stock_delta(extra,item.qty,'Cancelamento'); end loop;
 update public.pf_items set cancelled_at=now(),cancelled_by=auth.uid(),cancel_reason=coalesce(p_reason,'') where id=p_item;
 insert into public.pf_audit(actor,action,entity,detail) values(auth.uid(),'cancel_item',p_item,jsonb_build_object('reason',p_reason,'sent',item.sent_at is not null));
end $function$
;
CREATE OR REPLACE FUNCTION private.pf_send_order(p_order bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare lines jsonb; title text; result bigint;
begin
 perform private.require_role('admin','cash','waiter');
 perform 1 from public.pf_orders where id=p_order and channel='salon' and status='open' for update;
 if not found then raise exception 'Comanda inválida'; end if;
 select jsonb_agg(qty||'x '||name||case when note<>'' then ' | '||note else '' end order by id) into lines from public.pf_items where order_id=p_order and sent_at is null and cancelled_at is null;
 if lines is null then raise exception 'Nenhum item novo'; end if;
 select t.name into title from public.pf_tables t join public.pf_orders o on o.table_id=t.id where o.id=p_order;
 insert into public.pf_print_jobs(order_id,kind,title,lines) values(p_order,'kitchen',title||' · Pedido #'||p_order,jsonb_build_array('Atendente: '||coalesce((select name from public.pf_profiles where id=auth.uid()),'Operador'))||lines) returning id into result;
 update public.pf_items set sent_at=now(),print_job_id=result where order_id=p_order and sent_at is null and cancelled_at is null;
 return result;
end $function$
;
CREATE OR REPLACE FUNCTION private.pf_pay_order_v2(p_order bigint, p_payments jsonb,p_print boolean)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare shift_v bigint; due bigint; paid bigint; row_v jsonb; result bigint; items_v jsonb; methods_v jsonb; title_v text;
begin
 perform private.require_role('admin','cash','waiter');
 select id into shift_v from public.pf_shifts where closed_at is null for update;
 if shift_v is null then raise exception 'Caixa fechado';end if;
 perform 1 from public.pf_orders where id=p_order and status='open' and channel='salon' for update;
 if not found then raise exception 'Comanda inválida ou paga';end if;
 if exists(select 1 from public.pf_items where order_id=p_order and cancelled_at is null and sent_at is null) then raise exception 'Envie os itens primeiro';end if;
 select coalesce(sum(price::bigint*qty),0),jsonb_agg(qty||'x '||name||' · R$ '||to_char(price::numeric*qty/100,'FM999999990.00') order by id) into due,items_v from public.pf_items where order_id=p_order and cancelled_at is null;
 if due<=0 or jsonb_typeof(p_payments) is distinct from 'array' or jsonb_array_length(p_payments) not between 1 and 60 then raise exception 'Pagamento inválido';end if;
 select sum((value->>'amount')::integer) into paid from jsonb_array_elements(p_payments);
 if paid is distinct from due then raise exception 'Total de pagamento não confere';end if;
 for row_v in select value from jsonb_array_elements(p_payments) loop
  insert into public.pf_payments(order_id,shift_id,method,amount,actor) values(p_order,shift_v,row_v->>'method',(row_v->>'amount')::integer,auth.uid());
 end loop;
 select jsonb_agg(method||' R$ '||to_char(amount::numeric/100,'FM999999990.00') order by method) into methods_v from (select method,sum(amount) amount from public.pf_payments where order_id=p_order group by method) sums;
 select t.name into title_v from public.pf_orders o join public.pf_tables t on t.id=o.table_id where o.id=p_order;
 update public.pf_orders set status='paid' where id=p_order;
 if p_print then insert into public.pf_print_jobs(order_id,kind,title,lines) values(p_order,'receipt',title_v||' · Conta #'||p_order,items_v||jsonb_build_array('TOTAL R$ '||to_char(due::numeric/100,'FM999999990.00'))||methods_v) returning id into result;end if;
 return coalesce(result,0);
end $function$
;
revoke all on function private.pf_pay_order_v2(bigint,jsonb,boolean) from public,anon,authenticated;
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
  if exists(select 1 from public.pf_orders o2 join public.pf_payments p2 on p2.order_id=o2.id where p2.shift_id=sh.id and o2.channel='delivery' and p2.method='Dinheiro' and o2.remitted_at is null) then raise exception 'Há dinheiro de entregadores sem repasse confirmado';end if;
  perform private.pf_close_shift((p_payload->>'counted')::integer);
 when 'pizzaSize' then
  perform private.require_role('admin');
  insert into public.pf_pizza_sizes(code,name,max_flavors,active) values(upper(trim(p_payload->>'code')),trim(p_payload->>'name'),(p_payload->>'maxFlavors')::integer,coalesce((p_payload->>'active')::boolean,true))
  on conflict(code) do update set name=excluded.name,max_flavors=excluded.max_flavors,active=excluded.active;
 when 'product' then
  perform private.require_role('admin');
  if nullif(trim(p_payload->>'name'),'') is null then raise exception 'Nome obrigatório';end if;
  v=nullif(p_payload->>'id','0')::bigint;
  if v is null then insert into public.pf_products(name,category,price,cost,min_stock,stock) values(trim(p_payload->>'name'),p_payload->>'category',(p_payload->>'price')::integer,(p_payload->>'cost')::integer,(p_payload->>'min')::integer,case when (p_payload->>'control')::boolean then 0 else null end) returning id into v;
  else update public.pf_products set name=trim(p_payload->>'name'),category=p_payload->>'category',price=(p_payload->>'price')::integer,cost=(p_payload->>'cost')::integer,min_stock=(p_payload->>'min')::integer,active=(p_payload->>'active')::boolean where id=v;if not found then raise exception 'Produto inválido';end if;end if;
 if p_payload?'prices' then
  if jsonb_typeof(p_payload->'prices') is distinct from 'object' then raise exception 'Tabela de preços inválida';end if;
  if exists(select 1 from jsonb_each_text(p_payload->'prices') as kv(k,val) left join public.pf_pizza_sizes sz2 on sz2.code=kv.k where sz2.code is null or kv.val is null or kv.val !~ '^[1-9][0-9]{0,7}
  perform private.require_role('admin');v=(p_payload->>'product')::bigint;
  select * into x from public.pf_products where id=v and stock is not null for update;
  if not found or coalesce((p_payload->>'qty')::integer,0)=0 or nullif(trim(p_payload->>'reason'),'') is null then raise exception 'Movimentação inválida';end if;
  perform private.stock_delta(v,(p_payload->>'qty')::integer,p_payload->>'reason');
  update public.pf_products set cost=coalesce((p_payload->>'cost')::integer,cost),price=coalesce((p_payload->>'price')::integer,price) where id=v;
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
  update public.pf_orders set status='out',driver_id=(p_payload->>'driver')::uuid,failure_reason=null where id=(p_payload->>'id')::bigint and channel='delivery' and status in ('confirmed','failed');
  if not found then raise exception 'Entrega inválida';end if;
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
  update public.pf_orders set remitted_at=now(),remitted_by=uid where id=(p_payload->>'id')::bigint and channel='delivery' and status='paid' and remitted_at is null and exists(select 1 from public.pf_payments p2 join public.pf_shifts sh2 on sh2.id=p2.shift_id where p2.order_id=pf_orders.id and sh2.closed_at is null and p2.method='Dinheiro');
  if not found then raise exception 'Repasse inválido';end if;
 when 'pause' then
  perform private.require_role('admin');update public.pf_conversations set paused=not paused where id=(p_payload->>'id')::bigint;
  if not found then raise exception 'Conversa inválida';end if;
 when 'settings' then
  perform private.require_role('admin');update private.pf_config set provider=p_payload->>'provider',fallback=p_payload->>'fallback',model=left(coalesce(p_payload->>'model',''),150),instructions=left(coalesce(p_payload->>'instructions',''),4000),enabled=false where id;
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
 insert into public.pf_audit(actor,action,detail) values(uid,p_action,jsonb_build_object('request',p_request,'reason',case when p_action in ('cancelDelivery','reprint') then left(p_payload->>'reason',400) else null end));
 return jsonb_build_object('ok',true);
end $function$
) then raise exception 'Preço ou tamanho inválido';end if;
  update public.pf_products set size_prices=case when category='Pizza' then p_payload->'prices' else '{}'::jsonb end where id=v;
  end if;
 when 'stock' then
  perform private.require_role('admin');v=(p_payload->>'product')::bigint;
  select * into x from public.pf_products where id=v and stock is not null for update;
  if not found or coalesce((p_payload->>'qty')::integer,0)=0 or nullif(trim(p_payload->>'reason'),'') is null then raise exception 'Movimentação inválida';end if;
  perform private.stock_delta(v,(p_payload->>'qty')::integer,p_payload->>'reason');
  update public.pf_products set cost=coalesce((p_payload->>'cost')::integer,cost),price=coalesce((p_payload->>'price')::integer,price) where id=v;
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
   perform private.stock_delta(item_row.product_id,item_row.qty,'Cancelamento delivery');
   if item_row.second_id is not null and item_row.second_id<>item_row.product_id then perform private.stock_delta(item_row.second_id,item_row.qty,'Cancelamento delivery');end if;
   foreach extra in array item_row.extra_ids loop perform private.stock_delta(extra,item_row.qty,'Cancelamento delivery');end loop;
  end loop;
  update public.pf_items set cancelled_at=now(),cancelled_by=uid,cancel_reason=left(p_payload->>'reason',400) where order_id=o.id and cancelled_at is null;
  update public.pf_orders set status='cancelled',failure_reason=left(p_payload->>'reason',400) where id=o.id;
 when 'dispatch' then
  perform private.require_role('admin','cash');
  if not exists(select 1 from public.pf_shifts where closed_at is null) or not exists(select 1 from public.pf_profiles where id=(p_payload->>'driver')::uuid and active and role='driver') then raise exception 'Abra o caixa e selecione entregador ativo';end if;
  update public.pf_orders set status='out',driver_id=(p_payload->>'driver')::uuid,failure_reason=null where id=(p_payload->>'id')::bigint and channel='delivery' and status in ('confirmed','failed');
  if not found then raise exception 'Entrega inválida';end if;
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
  update public.pf_orders set remitted_at=now(),remitted_by=uid where id=(p_payload->>'id')::bigint and channel='delivery' and status='paid' and remitted_at is null and exists(select 1 from public.pf_payments p2 join public.pf_shifts sh2 on sh2.id=p2.shift_id where p2.order_id=pf_orders.id and sh2.closed_at is null and p2.method='Dinheiro');
  if not found then raise exception 'Repasse inválido';end if;
 when 'pause' then
  perform private.require_role('admin');update public.pf_conversations set paused=not paused where id=(p_payload->>'id')::bigint;
  if not found then raise exception 'Conversa inválida';end if;
 when 'settings' then
  perform private.require_role('admin');update private.pf_config set provider=p_payload->>'provider',fallback=p_payload->>'fallback',model=left(coalesce(p_payload->>'model',''),150),instructions=left(coalesce(p_payload->>'instructions',''),4000),enabled=false where id;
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
 insert into public.pf_audit(actor,action,detail) values(uid,p_action,jsonb_build_object('request',p_request,'reason',case when p_action in ('cancelDelivery','reprint') then left(p_payload->>'reason',400) else null end));
 return jsonb_build_object('ok',true);
end $function$
;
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
 'users',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'role',p.role,'active',p.active) order by p.name) from public.pf_profiles p where r='admin' or p.id=uid or (r='cash' and p.role='driver' and p.active)),'[]'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'category',p.category,'price',p.price,'prices',p.size_prices,'cost',case when r='admin' then p.cost else null end,'stock',p.stock,'min',p.min_stock,'active',p.active) order by p.id) from public.pf_products p where r in ('admin','cash','waiter') and (r='admin' or p.active)),'[]'::jsonb),
 'pizzaSizes',coalesce((select jsonb_agg(jsonb_build_object('code',z.code,'name',z.name,'maxFlavors',z.max_flavors,'active',z.active) order by z.max_flavors,z.code) from public.pf_pizza_sizes z where r in ('admin','cash','waiter') and (r='admin' or z.active)),'[]'::jsonb),
 'shiftOpen',exists(select 1 from public.pf_shifts where closed_at is null),
 'tables',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'orderId',o.id,'items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'qty',i.qty,'price',i.price,'note',i.note,'sent',i.sent_at is not null,'printStatus',(select j.status from public.pf_print_jobs j where j.id=i.print_job_id)) order by i.id) from public.pf_items i where i.order_id=o.id and i.cancelled_at is null),'[]'::jsonb)) order by t.id) from public.pf_tables t left join public.pf_orders o on o.table_id=t.id and o.status='open' and o.channel='salon' where t.active and r in ('admin','cash','waiter')),'[]'::jsonb),
 'sales',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'shift',pp.shift_id,'amount',pp.amount,'payments',pp.payments,'channel',case when o.channel='salon' then 'salão' else 'delivery' end,'ref',case when o.channel='salon' then coalesce(t.name,'Mesa') else '#'||o.id end,'driver',case when r='admin' then to_jsonb(o.driver_id) when o.driver_id is not null then 'true'::jsonb else null end,'at',pp.at,'remittedAt',o.remitted_at) order by o.id) from public.pf_orders o left join public.pf_tables t on t.id=o.table_id join lateral(select min(p.shift_id) shift_id,sum(p.amount) amount,jsonb_agg(jsonb_build_object('method',p.method,'value',p.amount,'actor',p.actor) order by p.id) payments,min(p.created_at) at from public.pf_payments p where p.order_id=o.id having count(*)>0) pp on true where r in ('admin','cash') and o.status='paid'),'[]'::jsonb),
 'shift',(select jsonb_build_object('id',sh.id,'initial',sh.initial,'at',sh.opened_at) from public.pf_shifts sh where sh.closed_at is null and r in ('admin','cash')),
 'shifts',coalesce((select jsonb_agg(jsonb_build_object('id',sh.id,'initial',sh.initial,'at',sh.opened_at,'counted',sh.counted,'difference',sh.difference,'closed',sh.closed_at) order by sh.id) from public.pf_shifts sh where sh.closed_at is not null and r in ('admin','cash')),'[]'::jsonb),
 'moves',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'shift',m.shift_id,'kind',m.kind,'value',m.amount,'reason',m.reason,'at',m.created_at) order by m.id) from public.pf_cash_moves m where r in ('admin','cash')),'[]'::jsonb),
 'stockLog',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'product',p.name,'qty',m.delta,'balance',m.balance,'why',m.reason,'at',m.created_at,'actor',coalesce(u.name,'WhatsApp IA')) order by m.id) from public.pf_stock_log m join public.pf_products p on p.id=m.product_id left join public.pf_profiles u on u.id=m.actor where r='admin'),'[]'::jsonb),
 'jobs',coalesce((select jsonb_agg(jsonb_build_object('id',j.id,'title',j.title,'kind',j.kind,'lines',j.lines,'status',j.status,'at',j.created_at,'detail',j.detail) order by j.id) from public.pf_print_jobs j where r in ('admin','cash')),'[]'::jsonb),
 'deliveries',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'customer',o.customer,'address',o.address,'zone',o.zone,'fee',o.fee,'amount',coalesce((select sum(i.price::bigint*i.qty) from public.pf_items i where i.order_id=o.id and i.cancelled_at is null),0)+o.fee,'status',case when o.status='paid' then 'delivered' else o.status end,'driver',o.driver_id,'method',coalesce((select p.method from public.pf_payments p where p.order_id=o.id order by p.id limit 1),o.requested_method),'received',o.received,'change',o.change_amount,'reason',o.failure_reason,'items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'qty',i.qty,'price',i.price,'note',i.note) order by i.id) from public.pf_items i where i.order_id=o.id and i.cancelled_at is null),'[]'::jsonb)) order by o.id) from public.pf_orders o where o.channel='delivery' and (r in ('admin','cash') or (r='driver' and o.driver_id=uid))),'[]'::jsonb),
 'zones',coalesce((select jsonb_agg(jsonb_build_object('name',z.name,'fee',z.fee) order by z.name) from public.pf_zones z where z.active and r in ('admin','cash')),'[]'::jsonb),
 'conversations',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'customer',c.customer,'jid',c.external_id,'message',c.last_message,'paused',c.paused,'at',c.updated_at,'history',coalesce((select t.history from private.pf_threads t where t.conversation_id=c.id),'[]'::jsonb)) order by c.id) from public.pf_conversations c where r='admin'),'[]'::jsonb),
 'audit',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'action',case when x.action='cancel_item' then 'cancel' else x.action end,'actor',u.name,'at',x.created_at,'detail',case when x.action='cancel_item' then x.detail||jsonb_build_object('name',i.name) else x.detail end) order by x.id) from (select * from public.pf_audit where r='admin' and action<>'cancel' order by id desc limit 300) x join public.pf_profiles u on u.id=x.actor left join public.pf_items i on x.action='cancel_item' and i.id=x.entity),'[]'::jsonb),
 'settings',case when r='admin' then (select (to_jsonb(c)-'id')||jsonb_build_object('audio','groq') from private.pf_config c where id) else '{}'::jsonb end
 ) into data;
 if r='admin' then
 select jsonb_build_object('gemini',exists(select 1 from private.pf_secret_links where key='GEMINI_API_KEY'),'nvidia',exists(select 1 from private.pf_secret_links where key='NVIDIA_API_KEY'),'groq',exists(select 1 from private.pf_secret_links where key='GROQ_API_KEY'),'evolution',exists(select 1 from private.pf_secret_links where key='EVOLUTION_API_KEY'),'webhook',exists(select 1 from private.pf_secret_links where key='WEBHOOK_SECRET')) into provider_status;
 else provider_status='{}'::jsonb;end if;
 return jsonb_build_object('state',data,'actor',a,'revision',md5(data::text||provider_status::text),'live',true,'vaultAvailable',r='admin','providers',provider_status,'aiEnabled',coalesce((data->'settings'->>'enabled')::boolean,false));
end $function$
;
