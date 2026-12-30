-- Dashboard: expose orders by creation date and enforce the no-cancel-delivery rule.
-- Uses the existing pf_orders model; no duplicate order table is introduced.
begin;

do $migration$
declare
  d text := pg_get_functiondef('private.pf_snapshot()'::regprocedure);
  p integer;
  orders_sql text := $orders$
  'ordersToday',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',o.id,
      'channel',o.channel,
      'fulfillment',o.fulfillment,
      'status',o.status,
      'createdAt',o.created_at,
      'paidAt',(select min(p.created_at) from public.pf_payments p where p.order_id=o.id),
      'amount',coalesce((select sum(i.price::bigint*i.qty) from public.pf_items i where i.order_id=o.id and i.cancelled_at is null),0)+o.fee,
      'itemCount',coalesce((select sum(i.qty) from public.pf_items i where i.order_id=o.id and i.cancelled_at is null),0),
      'tableName',coalesce(o.table_name_at_order,t.name)
    ) order by o.created_at,o.id)
    from public.pf_orders o
    left join public.pf_tables t on t.id=o.table_id
    where r='admin'
      and o.created_at >= (date_trunc('day',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')
      and o.created_at < ((date_trunc('day',now() at time zone 'America/Sao_Paulo') + interval '1 day') at time zone 'America/Sao_Paulo')
  ),'[]'::jsonb),
$orders$;
begin
  p := strpos(d, '''shift'',(select jsonb_build_object');
  if p=0 then raise exception 'Could not locate pf_snapshot insertion point'; end if;
  if strpos(d, '''ordersToday''')>0 then raise exception 'ordersToday already exists in pf_snapshot'; end if;
  d := substring(d from 1 for p-1) || orders_sql || substring(d from p);

  -- The operational delivery list also needs the fulfillment mode; otherwise
  -- pickup and dine-in orders are rendered as courier deliveries.
  if strpos(d, '''id'',o.id,''customer'',o.customer,''address'',o.address')=0 then
    raise exception 'Could not locate delivery snapshot fields';
  end if;
  d := replace(
    d,
    '''id'',o.id,''customer'',o.customer,''address'',o.address',
    '''id'',o.id,''fulfillment'',o.fulfillment,''createdAt'',o.created_at,''customer'',o.customer,''address'',o.address'
  );
  execute d;
end
$migration$;

do $migration$
declare
  d text := pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
  first_pos integer;
  next_pos integer;
  cancel_block text := $cancel$
 when 'cancelDelivery' then
  perform private.require_role('admin','cash');
  -- Only staff-created physical orders (pickup/dine-in) may be cancelled.
  -- WhatsApp orders are protected by the confirmation flow and must not be cancelled here.
  -- Courier delivery must remain active and be handled through dispatch/failure/retry.
  select * into o from public.pf_orders
   where id=(p_payload->>'id')::bigint
     and channel='delivery'
     and fulfillment in ('pickup','dine_in')
     and source <> 'whatsapp'
     and status in ('confirmed','failed')
   for update;
  if not found or nullif(trim(p_payload->>'reason'),'') is null then
   raise exception 'Este pedido não pode ser cancelado; pedidos do WhatsApp são protegidos pelas confirmações';
  end if;
  -- Lock active items by stable ID, then all affected products by stable ID.
  perform 1
    from public.pf_items
   where order_id=o.id and cancelled_at is null
   order by id
   for update;

  perform 1
    from public.pf_products p
   where p.id in (
     select unnest(
       array[i.product_id,i.second_id] || coalesce(i.flavor_ids,'{}'::bigint[]) || coalesce(i.extra_ids,'{}'::bigint[])
     )
       from public.pf_items i
      where i.order_id=o.id and i.cancelled_at is null
   )
   order by p.id
   for update;

  for item_row in
   select * from public.pf_items
    where order_id=o.id and cancelled_at is null
    order by id
    for update
  loop
   if cardinality(item_row.flavor_ids)>0 then
    foreach extra in array item_row.flavor_ids loop
     perform private.stock_delta(extra,item_row.qty,'Cancelamento pedido presencial');
    end loop;
   else
    perform private.stock_delta(item_row.product_id,item_row.qty,'Cancelamento pedido presencial');
    if item_row.second_id is not null and item_row.second_id<>item_row.product_id then
     perform private.stock_delta(item_row.second_id,item_row.qty,'Cancelamento pedido presencial');
    end if;
   end if;
   foreach extra in array item_row.extra_ids loop
    perform private.stock_delta(extra,item_row.qty,'Cancelamento pedido presencial');
   end loop;
  end loop;
  update public.pf_items set cancelled_at=now(),cancelled_by=uid,cancel_reason=left(p_payload->>'reason',400)
   where order_id=o.id and cancelled_at is null;
  update public.pf_orders set status='cancelled',failure_reason=left(p_payload->>'reason',400) where id=o.id;
$cancel$;
begin
  first_pos := strpos(d, ' when ''cancelDelivery'' then');
  next_pos := strpos(d, ' when ''dispatch'' then');
  if first_pos=0 or next_pos=0 or next_pos<=first_pos then
    raise exception 'Could not safely locate cancelDelivery action block';
  end if;
  d := substring(d from 1 for first_pos-1) || cancel_block || substring(d from next_pos);
  execute d;
end
$migration$;

commit;
