-- Cancel an entire open salon tab, restore stock and notify kitchen for sent items.
begin;

create or replace function private.pf_cancel_salon_order(p_order bigint,p_table bigint,p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  order_row public.pf_orders%rowtype;
  item_row public.pf_items%rowtype;
  table_name text;
  reason_text text := left(trim(coalesce(p_reason,'')),400);
  kitchen_lines jsonb := '[]'::jsonb;
  cancelled_items jsonb := '[]'::jsonb;
  extra bigint;
begin
  perform private.require_role('admin','cash','waiter');
  if reason_text='' then raise exception 'Informe o motivo do cancelamento'; end if;

  select * into order_row
    from public.pf_orders
   where id=p_order and table_id=p_table and channel='salon' and status='open'
   for update;
  if not found then raise exception 'Comanda não encontrada ou já encerrada'; end if;

  select t.name into table_name from public.pf_tables t where t.id=order_row.table_id;

  -- Lock active item rows after the parent order, matching item cancellation.
  perform 1
    from public.pf_items i
   where i.order_id=p_order and i.cancelled_at is null
   order by i.id
   for update;

  -- Lock product rows in stable order before restoring inventory.
  perform 1
    from public.pf_products p
   where p.id in (
     select unnest(
       array[i.product_id,i.second_id] || coalesce(i.flavor_ids,'{}'::bigint[]) || coalesce(i.extra_ids,'{}'::bigint[])
     )
       from public.pf_items i
      where i.order_id=p_order and i.cancelled_at is null
   )
   order by p.id
   for update;

  for item_row in
    select * from public.pf_items
     where order_id=p_order and cancelled_at is null
     order by id
     for update
  loop
    if cardinality(item_row.flavor_ids)>0 then
      foreach extra in array coalesce(item_row.flavor_ids,'{}'::bigint[]) loop
        perform private.stock_delta(extra,item_row.qty,'Cancelamento de comanda');
      end loop;
    else
      if item_row.product_id is not null then
        perform private.stock_delta(item_row.product_id,item_row.qty,'Cancelamento de comanda');
      end if;
      if item_row.second_id is not null and item_row.second_id<>item_row.product_id then
        perform private.stock_delta(item_row.second_id,item_row.qty,'Cancelamento de comanda');
      end if;
    end if;
    foreach extra in array coalesce(item_row.extra_ids,'{}'::bigint[]) loop
      perform private.stock_delta(extra,item_row.qty,'Cancelamento de comanda');
    end loop;

    cancelled_items := cancelled_items || jsonb_build_array(
      jsonb_build_object(
        'id',item_row.id,
        'name',item_row.name,
        'qty',item_row.qty,
        'price',item_row.price,
        'sent',item_row.sent_at is not null
      )
    );

    if item_row.sent_at is not null then
      kitchen_lines := kitchen_lines || jsonb_build_array(
        item_row.qty||'x '||item_row.name
      );
    end if;
  end loop;

  update public.pf_items
     set cancelled_at=now(),
         cancelled_by=auth.uid(),
         cancel_reason=reason_text
   where order_id=p_order and cancelled_at is null;

  if jsonb_array_length(kitchen_lines)>0 then
    insert into public.pf_print_jobs(order_id,kind,title,lines)
    values(
      p_order,
      'kitchen',
      'CANCELAMENTO · '||coalesce(table_name,'Mesa')||' · Pedido #'||p_order,
      jsonb_build_array(
        '*** CANCELAR TODOS OS ITENS ABAIXO ***',
        'Comanda cancelada integralmente',
        'Motivo: '||reason_text,
        'Cancelado por: '||coalesce((select p.name from public.pf_profiles p where p.id=auth.uid()),'Garçom')
      )||kitchen_lines
    );
  end if;

  update public.pf_orders
     set status='cancelled',
         failure_reason=reason_text
   where id=p_order;

  insert into public.pf_audit(actor,action,entity,detail)
  values(
    auth.uid(),
    'cancel_salon_order',
    p_order,
    jsonb_build_object(
      'reason',reason_text,
      'table',table_name,
      'itemCount',jsonb_array_length(cancelled_items),
      'items',cancelled_items,
      'kitchenNotice',jsonb_array_length(kitchen_lines)>0
    )
  );

end
$function$;

revoke all on function private.pf_cancel_salon_order(bigint,bigint,text) from public,anon,authenticated;

do $migration$
declare
  d text := pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
  anchor text := ' when ''bill'' then';
  call text := $call$
 when 'cancelSalonOrder' then
  perform private.pf_cancel_salon_order((p_payload->>'orderId')::bigint,(p_payload->>'table')::bigint,p_payload->>'reason');
$call$;
begin
  if strpos(d,anchor)=0 then raise exception 'Could not locate pf_action bill branch'; end if;
  if strpos(d, 'when ''cancelSalonOrder''')>0 then raise exception 'cancelSalonOrder already exists'; end if;
  d := replace(d,anchor,call||anchor);

  -- pf_action already writes one audit row for each successful operation.
  -- Include the cancellation reason there instead of creating a duplicate.
  if strpos(d, '''reason'',case when p_action in (''cancelDelivery'',''reprint'')')=0 then
    raise exception 'Could not locate pf_action audit reason field';
  end if;
  d := replace(
    d,
    '''reason'',case when p_action in (''cancelDelivery'',''reprint'')',
    '''reason'',case when p_action in (''cancelDelivery'',''reprint'',''cancelSalonOrder'')'
  );

  -- The dedicated cancellation functions already write detailed audit events.
  -- Avoid a second, generic row for the same cancellation.
  if strpos(d, 'insert into public.pf_audit(actor,action,detail) values(uid,p_action,jsonb_build_object(')=0 then
    raise exception 'Could not locate generic audit insert';
  end if;
  d := replace(
    d,
    'insert into public.pf_audit(actor,action,detail) values(uid,p_action,jsonb_build_object(',
    'if p_action not in (''cancel'',''cancelSalonOrder'') then insert into public.pf_audit(actor,action,detail) values(uid,p_action,jsonb_build_object('
  );
  if strpos(d, 'else null end));')=0 then
    raise exception 'Could not locate generic audit insert terminator';
  end if;
  d := replace(d, 'else null end));', 'else null end)); end if;');
  execute d;
end
$migration$;

commit;
