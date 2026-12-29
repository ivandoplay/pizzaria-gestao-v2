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
  execute d;
end
$migration$;

do $migration$
declare
  d text := pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
  first_pos integer;
  next_pos integer;
begin
  first_pos := strpos(d, ' when ''cancelDelivery'' then');
  next_pos := strpos(d, ' when ''dispatch'' then');
  if first_pos=0 or next_pos=0 or next_pos<=first_pos then
    raise exception 'Could not safely locate cancelDelivery action block';
  end if;
  d := substring(d from 1 for first_pos-1)
    || ' when ''cancelDelivery'' then raise exception ''Pedidos de delivery não podem ser cancelados'';'
    || substring(d from next_pos);
  execute d;
end
$migration$;

commit;
