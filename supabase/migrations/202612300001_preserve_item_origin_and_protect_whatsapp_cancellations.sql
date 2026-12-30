-- Preserve the origin of every item and protect WhatsApp-confirmed items from salon cancellation.
begin;

alter table public.pf_items
  add column if not exists source text not null default 'salon';

update public.pf_items i
   set source = case when o.source='whatsapp' then 'whatsapp' else 'salon' end
  from public.pf_orders o
 where o.id=i.order_id
   and i.source is distinct from case when o.source='whatsapp' then 'whatsapp' else 'salon' end;

do $migration$
declare d text;
begin
  -- New items inherit the order origin; WhatsApp items remain protected even
  -- when the order is later attached to a table.
  d := pg_get_functiondef('private.pf_add_catalog_item(bigint,jsonb,boolean)'::regprocedure);
  if strpos(d,'insert into public.pf_items(order_id,product_id,second_id,extra_ids,flavor_ids,pizza_size,name,price,qty,note,sent_at)')=0 then
    raise exception 'Could not locate pf_add_catalog_item insert';
  end if;
  d := replace(d,
    'insert into public.pf_items(order_id,product_id,second_id,extra_ids,flavor_ids,pizza_size,name,price,qty,note,sent_at)',
    'insert into public.pf_items(order_id,product_id,second_id,extra_ids,flavor_ids,pizza_size,name,price,qty,note,sent_at,source)');
  d := replace(d,
    'case when p_sent then now() end) returning id into result;',
    'case when p_sent then now() end,coalesce((select case when source=''whatsapp'' then ''whatsapp'' else ''salon'' end from public.pf_orders where id=p_order),''salon'')) returning id into result;');
  execute d;

  -- A WhatsApp-origin item cannot be cancelled individually.
  d := pg_get_functiondef('private.pf_cancel_item(bigint,text)'::regprocedure);
  if strpos(d,'if not found then raise exception ''Item inválido''; end if;')=0 then
    raise exception 'Could not locate pf_cancel_item item guard';
  end if;
  d := replace(d,
    'if not found then raise exception ''Item inválido''; end if;',
    'if not found then raise exception ''Item inválido''; end if; if item.source=''whatsapp'' then raise exception ''Itens de pedidos confirmados pelo WhatsApp não podem ser cancelados''; end if;');
  execute d;

  -- Whole-tab cancellation is blocked while any WhatsApp item remains active.
  d := pg_get_functiondef('private.pf_cancel_salon_order(bigint,bigint,text)'::regprocedure);
  if strpos(d,'-- Lock active item rows after the parent order')=0 then
    raise exception 'Could not locate pf_cancel_salon_order item lock';
  end if;
  d := replace(d,
    '-- Lock active item rows after the parent order',
    'if exists(select 1 from public.pf_items where order_id=p_order and cancelled_at is null and source=''whatsapp'') then raise exception ''A comanda contém itens de pedido confirmado pelo WhatsApp. Cancele apenas itens adicionados pelo salão ou mantenha a comanda''; end if;\n\n  -- Lock active item rows after the parent order');
  execute d;

  -- Expose item origin to the UI so protected items have no cancel action.
  d := pg_get_functiondef('private.pf_snapshot()'::regprocedure);
  if strpos(d,'''note'',i.note,''sent'',i.sent_at is not null')=0 then
    raise exception 'Could not locate table item snapshot fields';
  end if;
  d := replace(d,
    '''note'',i.note,''sent'',i.sent_at is not null',
    '''note'',i.note,''source'',i.source,''sent'',i.sent_at is not null');
  execute d;
end
$migration$;

commit;
