begin;
alter function public.pf_add_item(bigint,bigint,integer,text,bigint,bigint[],text) set schema private;
alter function public.pf_cancel_item(bigint,text) set schema private;
alter function public.pf_cash_move(text,integer,text) set schema private;
alter function public.pf_close_shift(integer) set schema private;
alter function public.pf_create_table(text) set schema private;
alter function public.pf_open_shift(integer) set schema private;
alter function public.pf_pay_order(bigint,jsonb) set schema private;
alter function public.pf_print_ack(bigint,boolean,text) set schema private;
alter function public.pf_print_claim() set schema private;
alter function public.pf_send_order(bigint) set schema private;
revoke execute on all functions in schema private from authenticated,anon,public;
grant usage on schema private to authenticated;
grant execute on function private.role_of() to authenticated;
alter table public.pf_orders add column requested_method text check(requested_method in ('Pix','Dinheiro','Cartão')), add column remitted_at timestamptz, add column remitted_by uuid references public.pf_profiles;
alter table public.pf_conversations add column customer text not null default 'Cliente', add column last_message text not null default '', add column updated_at timestamptz not null default now();
alter table public.pf_print_jobs drop constraint pf_print_jobs_status_check;
alter table public.pf_print_jobs add constraint pf_print_jobs_status_check check(status in ('pending','claimed','spooled','uncertain','manual'));
create table private.pf_requests(actor uuid not null, request_id uuid not null, action text not null, payload jsonb not null, at timestamptz not null default now(), primary key(actor,request_id));
alter table private.pf_requests enable row level security;
create table private.pf_config(id boolean primary key default true check(id), provider text not null default 'gemini' check(provider in ('gemini','nvidia','groq')), fallback text not null default 'nvidia' check(fallback in ('gemini','nvidia','groq')), model text not null default '', instructions text not null default 'Atenda em português, consulte o cardápio e confirme itens, endereço, taxa e pagamento.', enabled boolean not null default false);
alter table private.pf_config enable row level security;
insert into private.pf_config(id) values(true);
create index pf_orders_driver_idx on public.pf_orders(driver_id) where driver_id is not null;
create index pf_payments_order_idx on public.pf_payments(order_id);
create index pf_payments_shift_idx on public.pf_payments(shift_id);
create index pf_moves_shift_idx on public.pf_cash_moves(shift_id);
create index pf_stock_product_idx on public.pf_stock_log(product_id);
create index pf_messages_conversation_idx on public.pf_message_events(conversation_id);
create function private.pf_add_delivery_item(p_order bigint, spec jsonb) returns void language plpgsql security definer set search_path='' as $body$
declare x public.pf_products%rowtype; y public.pf_products%rowtype; e public.pf_products%rowtype; q integer; sz text; extras bigint[]; second_id_v bigint; extra bigint; price_v integer; label_v text; mult integer;
begin
 q=(spec->>'qty')::integer; sz=coalesce(spec->>'size','M'); second_id_v=(spec->>'second')::bigint;
 extras=array(select value::bigint from jsonb_array_elements_text(coalesce(spec->'extras','[]'::jsonb)));
 if q is null or q not between 1 and 99 or cardinality(extras)>10 or length(coalesce(spec->>'note',''))>200 then raise exception 'Item inválido'; end if;
 select * into x from public.pf_products where id=(spec->>'product')::bigint and active for update;
 if not found or x.category='Adicional' then raise exception 'Produto indisponível'; end if;
 price_v=x.price;label_v=x.name;
 if x.category='Pizza' then
  mult=case sz when 'P' then 80 when 'M' then 100 when 'G' then 120 else null end;
  if mult is null then raise exception 'Tamanho inválido'; end if;
  if second_id_v is not null then select * into y from public.pf_products where id=second_id_v and active and category='Pizza';if not found then raise exception 'Segundo sabor inválido';end if;
  price_v=round((x.price::numeric+y.price)*mult/200)::integer;label_v=label_v||' + '||y.name;
  else price_v=round(x.price::numeric*mult/100)::integer;end if;
  label_v=label_v||' · '||sz;
 elsif second_id_v is not null or cardinality(extras)>0 then raise exception 'Adicionais somente para pizzas';
 end if;
 perform private.stock_delta(x.id,-q,'Reserva delivery');
 if second_id_v is not null and second_id_v<>x.id then perform private.stock_delta(second_id_v,-q,'Reserva delivery');end if;
 foreach extra in array extras loop
  select * into e from public.pf_products where id=extra and active and category='Adicional';
  if not found then raise exception 'Adicional inválido';end if;
  price_v=price_v+e.price;label_v=label_v||' · '||e.name;perform private.stock_delta(extra,-q,'Reserva delivery');
 end loop;
 insert into public.pf_items(order_id,product_id,second_id,extra_ids,name,price,qty,note,sent_at) values(p_order,x.id,second_id_v,extras,label_v,price_v,q,coalesce(spec->>'note',''),now());
end $body$;
create function private.pf_action(p_action text,p_payload jsonb,p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $body$
declare r public.pf_role; uid uuid; o public.pf_orders%rowtype; sh public.pf_shifts%rowtype; x public.pf_products%rowtype; item jsonb; v bigint; due bigint; received_v integer; method_v text; lines_v jsonb; z public.pf_zones%rowtype; old_req private.pf_requests%rowtype;
begin
 uid=auth.uid();r=private.role_of();
 if uid is null or r is null or r='print_agent' or p_request is null or jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>65536 then raise exception 'Acesso ou operação inválida' using errcode='42501';end if;
 perform pg_advisory_xact_lock(6042501);
 select * into old_req from private.pf_requests where actor=uid and request_id=p_request;
 if found then
  if old_req.action<>p_action or old_req.payload<>p_payload then raise exception 'Identificador de solicitação reutilizado';end if;
  return jsonb_build_object('ok',true,'duplicate',true);
 end if;
 case p_action
 when 'table' then perform private.pf_create_table(p_payload->>'name');
 when 'add' then perform private.pf_add_item((p_payload->>'table')::bigint,(p_payload->>'product')::bigint,(p_payload->>'qty')::integer,coalesce(p_payload->>'size','M'),(p_payload->>'second')::bigint,array(select value::bigint from jsonb_array_elements_text(coalesce(p_payload->'extras','[]'::jsonb))),coalesce(p_payload->>'note',''));
 when 'send' then
  select id into v from public.pf_orders where table_id=(p_payload->>'table')::bigint and status='open';perform private.pf_send_order(v);
 when 'cancel' then perform private.pf_cancel_item((p_payload->>'item')::bigint,coalesce(p_payload->>'reason',''));
 when 'bill' then
  perform private.require_role('admin','cash','waiter');
  select * into o from public.pf_orders where table_id=(p_payload->>'table')::bigint and status='open' for update;
  if not found then raise exception 'Comanda vazia';end if;
  select jsonb_agg(qty||'x '||name||' · R$ '||to_char(price::numeric*qty/100,'FM999999990.00') order by id),sum(price::bigint*qty) into lines_v,due from public.pf_items where order_id=o.id and cancelled_at is null;
  if due is null then raise exception 'Comanda vazia';end if;
  insert into public.pf_print_jobs(order_id,kind,title,lines) select o.id,'bill',t.name,lines_v||jsonb_build_array('TOTAL R$ '||to_char(due::numeric/100,'FM999999990.00')) from public.pf_tables t where id=o.table_id;
 when 'pay' then
  select id into v from public.pf_orders where table_id=(p_payload->>'table')::bigint and status='open';
  perform private.pf_pay_order(v,(select jsonb_agg(jsonb_build_object('method',value->>'method','amount',value->'value')) from jsonb_array_elements(p_payload->'payments')));
 when 'open' then perform private.pf_open_shift((p_payload->>'initial')::integer);
 when 'move' then perform private.pf_cash_move(p_payload->>'kind',(p_payload->>'value')::integer,p_payload->>'reason');
 when 'close' then
  perform private.require_role('admin','cash');
  select * into sh from public.pf_shifts where closed_at is null for update;
  if not found then raise exception 'Caixa fechado';end if;
  if exists(select 1 from public.pf_orders o2 join public.pf_payments p2 on p2.order_id=o2.id where p2.shift_id=sh.id and o2.channel='delivery' and p2.method='Dinheiro' and o2.remitted_at is null) then raise exception 'Há dinheiro de entregadores sem repasse confirmado';end if;
  perform private.pf_close_shift((p_payload->>'counted')::integer);
 when 'product' then
  perform private.require_role('admin');
  if nullif(trim(p_payload->>'name'),'') is null then raise exception 'Nome obrigatório';end if;
  v=nullif(p_payload->>'id','0')::bigint;
  if v is null then insert into public.pf_products(name,category,price,cost,min_stock,stock) values(trim(p_payload->>'name'),p_payload->>'category',(p_payload->>'price')::integer,(p_payload->>'cost')::integer,(p_payload->>'min')::integer,case when (p_payload->>'control')::boolean then 0 else null end);
  else update public.pf_products set name=trim(p_payload->>'name'),category=p_payload->>'category',price=(p_payload->>'price')::integer,cost=(p_payload->>'cost')::integer,min_stock=(p_payload->>'min')::integer,active=(p_payload->>'active')::boolean where id=v;if not found then raise exception 'Produto inválido';end if;end if;
 when 'stock' then
  perform private.require_role('admin');v=(p_payload->>'product')::bigint;
  select * into x from public.pf_products where id=v and stock is not null for update;
  if not found or coalesce((p_payload->>'qty')::integer,0)=0 or nullif(trim(p_payload->>'reason'),'') is null then raise exception 'Movimentação inválida';end if;
  perform private.stock_delta(v,(p_payload->>'qty')::integer,p_payload->>'reason');
  update public.pf_products set cost=coalesce((p_payload->>'cost')::integer,cost),price=coalesce((p_payload->>'price')::integer,price) where id=v;
 when 'toggleUser' then
  perform private.require_role('admin');
  update public.pf_profiles set active=not active where id=(p_payload->>'id')::uuid and role<>'admin' and id<>uid;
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
  perform private.require_role('admin');update private.pf_config set provider=p_payload->>'provider',fallback=p_payload->>'fallback',model=left(coalesce(p_payload->>'model',''),150),instructions=left(coalesce(p_payload->>'instructions',''),4000) where id;
 when 'print' then
  perform private.require_role('admin','cash');
  update public.pf_print_jobs set status='manual',completed_at=now(),detail='Confirmado pelo operador' where id=(p_payload->>'id')::bigint and status='pending';
  if not found then raise exception 'Job indisponível; confira a fila';end if;
 else raise exception 'Operação não permitida';
 end case;
 insert into private.pf_requests(actor,request_id,action,payload) values(uid,p_request,p_action,p_payload);
 insert into public.pf_audit(actor,action,detail) values(uid,p_action,jsonb_build_object('request',p_request));
 return jsonb_build_object('ok',true);
end $body$;
create function public.pf_action(p_action text,p_payload jsonb,p_request uuid) returns jsonb language sql security invoker set search_path='' as $body$ select private.pf_action(p_action,p_payload,p_request) $body$;
create function public.pf_print_claim() returns setof public.pf_print_jobs language sql security invoker set search_path='' as $body$ select * from private.pf_print_claim() $body$;
create function public.pf_print_ack(p_job bigint,p_ok boolean,p_detail text default '') returns void language sql security invoker set search_path='' as $body$ select private.pf_print_ack(p_job,p_ok,p_detail) $body$;
revoke execute on all functions in schema private from public,anon,authenticated;
grant execute on function private.role_of(),private.pf_action(text,jsonb,uuid),private.pf_print_claim(),private.pf_print_ack(bigint,boolean,text) to authenticated;
revoke execute on function public.pf_action(text,jsonb,uuid),public.pf_print_claim(),public.pf_print_ack(bigint,boolean,text) from public,anon,authenticated;
grant execute on function public.pf_action(text,jsonb,uuid),public.pf_print_claim(),public.pf_print_ack(bigint,boolean,text) to authenticated;
commit;