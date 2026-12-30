-- Notify the kitchen automatically when an already-sent salon item is cancelled.
begin;

create or replace function private.pf_cancel_item(p_item bigint, p_reason text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  item public.pf_items%rowtype;
  order_row public.pf_orders%rowtype;
  table_name text;
  extra bigint;
  reason_text text := left(coalesce(p_reason,''),200);
  order_id bigint;
begin
  perform private.require_role('admin','cash','waiter');

  -- Lock order before item, matching whole-tab cancellation and item creation.
  -- This stable order prevents deadlocks when two cancellation paths race.
  select i.order_id into order_id
    from public.pf_items i
   where i.id=p_item and i.cancelled_at is null;
  if not found then raise exception 'Item inválido'; end if;

  select o.* into order_row
    from public.pf_orders o
   where o.id=order_id and o.channel='salon' and o.status='open'
   for update;
  if not found then raise exception 'Comanda fechada'; end if;

  select i.* into item
    from public.pf_items i
   where i.id=p_item and i.order_id=order_row.id and i.cancelled_at is null
   for update;
  if not found then raise exception 'Item inválido'; end if;

  perform 1
    from public.pf_products
   where id=any(array[item.product_id,item.second_id]||coalesce(item.flavor_ids,'{}'::bigint[])||coalesce(item.extra_ids,'{}'::bigint[]))
   order by id
   for update;

  if cardinality(item.flavor_ids)>0 then
    foreach extra in array coalesce(item.flavor_ids,'{}'::bigint[]) loop
      perform private.stock_delta(extra,item.qty,'Cancelamento');
    end loop;
  else
    perform private.stock_delta(item.product_id,item.qty,'Cancelamento');
    if item.second_id is not null and item.second_id<>item.product_id then
      perform private.stock_delta(item.second_id,item.qty,'Cancelamento');
    end if;
  end if;
  foreach extra in array coalesce(item.extra_ids,'{}'::bigint[]) loop
    perform private.stock_delta(extra,item.qty,'Cancelamento');
  end loop;

  update public.pf_items
     set cancelled_at=now(),cancelled_by=auth.uid(),cancel_reason=reason_text
   where id=p_item;

  if item.sent_at is not null then
    select t.name into table_name
      from public.pf_tables t
     where t.id=order_row.table_id;

    insert into public.pf_print_jobs(order_id,kind,title,lines)
    values(
      order_row.id,
      'kitchen',
      'CANCELAMENTO · '||coalesce(table_name,'Mesa')||' · Pedido #'||order_row.id,
      jsonb_build_array(
        '*** CANCELAR PREPARO ***',
        item.qty||'x '||item.name,
        case when reason_text<>'' then 'Motivo: '||reason_text else 'Motivo: não informado' end,
        'Cancelado por: '||coalesce((select p.name from public.pf_profiles p where p.id=auth.uid()),'Garçom')
      )
    );
  end if;

  insert into public.pf_audit(actor,action,entity,detail)
  values(
    auth.uid(),
    'cancel_item',
    p_item,
    jsonb_build_object(
      'orderId',order_row.id,
      'table',table_name,
      'itemId',item.id,
      'name',item.name,
      'qty',item.qty,
      'price',item.price,
      'reason',reason_text,
      'sent',item.sent_at is not null,
      'kitchenNotice',item.sent_at is not null
    )
  );
end
$function$;

revoke all on function private.pf_cancel_item(bigint,text) from public,anon,authenticated;
grant execute on function private.pf_cancel_item(bigint,text) to authenticated;

commit;
