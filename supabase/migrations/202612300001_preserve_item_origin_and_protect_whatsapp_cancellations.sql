-- Keep WhatsApp order and item provenance when integrating an order into a salon table.
-- The original order ID and kitchen print job are preserved; no duplicate order/items are created.
begin;

alter table public.pf_items
  add column if not exists source text not null default 'salon'
  check (source in ('salon','whatsapp'));

update public.pf_items i
   set source = case when o.source='whatsapp' then 'whatsapp' else 'salon' end
  from public.pf_orders o
 where o.id=i.order_id
   and i.source is distinct from case when o.source='whatsapp' then 'whatsapp' else 'salon' end;

do $migration$
declare
  d text;
  needle text;
  replacement text;
begin
  -- Items created by the WhatsApp intake are sent immediately and inherit WhatsApp
  -- provenance. Later items added by the waiter are unsent and remain salon-origin.
  d := pg_get_functiondef('private.pf_add_catalog_item(bigint,jsonb,boolean)'::regprocedure);
  needle := 'insert into public.pf_items(order_id,product_id,second_id,extra_ids,flavor_ids,pizza_size,name,price,qty,note,sent_at)';
  if strpos(d,needle)=0 then raise exception 'Could not locate pf_add_catalog_item insert'; end if;
  d := replace(d,'note,sent_at)','note,sent_at,source)');
  needle := 'case when p_sent then now() end) returning id into result;';
  replacement := 'case when p_sent then now() end,case when p_sent and exists(select 1 from public.pf_orders where id=p_order and source=''whatsapp'') then ''whatsapp'' else ''salon'' end) returning id into result;';
  if strpos(d,needle)=0 then raise exception 'Could not locate pf_add_catalog_item values'; end if;
  d := replace(d,needle,replacement);
  execute d;

  -- Protect WhatsApp-origin items even after their parent order is attached to a table.
  d := pg_get_functiondef('private.pf_cancel_item(bigint,text)'::regprocedure);
  needle := 'if not found then raise exception ''Item inválido''; end if;'||E'\n\n  perform 1\n    from public.pf_products';
  if strpos(d,needle)=0 then raise exception 'Could not locate pf_cancel_item locked item validation'; end if;
  d := replace(d,needle,
    'if not found then raise exception ''Item inválido''; end if; if item.source=''whatsapp'' then raise exception ''Itens de pedidos confirmados pelo WhatsApp não podem ser cancelados''; end if;'||E'\n\n  perform 1\n    from public.pf_products');
  execute d;

  -- Protect whole-tab cancellation through the dedicated function installed earlier.
  d := pg_get_functiondef('private.pf_cancel_salon_order(bigint,bigint,text)'::regprocedure);
  needle := 'if not found then raise exception ''Comanda não encontrada ou já encerrada''; end if;';
  if strpos(d,needle)=0 then raise exception 'Could not locate pf_cancel_salon_order parent validation'; end if;
  d := replace(d,needle,needle||' if exists(select 1 from public.pf_items where order_id=p_order and cancelled_at is null and source=''whatsapp'') then raise exception ''A comanda contém itens protegidos do WhatsApp. Cancele somente itens adicionados pelo salão''; end if;');
  execute d;

  -- Expose item and order origin to the table UI and preserve delivery metadata.
  d := pg_get_functiondef('private.pf_snapshot()'::regprocedure);
  needle := '''id'',t.id,''name'',t.name,''orderId'',o.id,''items''';
  if strpos(d,needle)=0 then raise exception 'Could not locate table snapshot fields'; end if;
  d := replace(d,needle,'''id'',t.id,''name'',t.name,''orderId'',o.id,''source'',o.source,''fulfillment'',o.fulfillment,''items''');
  needle := '''price'',i.price,''note'',i.note,''sent'',i.sent_at is not null';
  if strpos(d,needle)=0 then raise exception 'Could not locate table item snapshot fields'; end if;
  d := replace(d,needle,'''price'',i.price,''note'',i.note,''source'',i.source,''sent'',i.sent_at is not null');
  needle := '''channel'',case when o.channel=''salon'' then ''salão'' else ''delivery'' end,''ref''';
  if strpos(d,needle)=0 then raise exception 'Could not locate sales snapshot fields'; end if;
  d := replace(d,needle,'''channel'',case when o.channel=''salon'' then ''salão'' else ''delivery'' end,''source'',o.source,''fulfillment'',case when o.channel=''salon'' then ''dine_in'' else o.fulfillment end,''originalFulfillment'',case when o.source=''whatsapp'' then o.fulfillment else null end,''ref''');
  -- An attached order is accounted as salon consumption; its former delivery fee
  -- must not inflate the table bill or today's salon order amount.
  d := replace(d,'),0)+o.fee', '),0)+case when o.channel=''delivery'' then o.fee else 0 end');
  needle := '''id'',o.id,''channel'',o.channel,''fulfillment''';
  if strpos(d,needle)>0 then
    d := replace(d,needle,'''id'',o.id,''channel'',o.channel,''source'',o.source,''fulfillment''');
  end if;
  d := replace(d,'''fulfillment'',o.fulfillment',
    '''fulfillment'',case when o.channel=''salon'' then ''dine_in'' else o.fulfillment end,''originalFulfillment'',case when o.source=''whatsapp'' then o.fulfillment else null end');
  execute d;
end
$migration$;

do $migration$
declare
  d text;
  needle text;
  addition text := $actions$
 when 'attachWhatsAppOrder' then
  perform private.require_role('admin','cash','waiter');
  perform 1 from public.pf_tables where id=(p_payload->>'table')::bigint and active for update;
  if not found then raise exception 'Mesa inválida'; end if;
  if exists(select 1 from public.pf_orders where table_id=(p_payload->>'table')::bigint and channel='salon' and status='open') then
   raise exception 'Esta mesa já possui uma comanda aberta. Finalize-a antes de vincular outro pedido';
  end if;
  select * into o from public.pf_orders
   where id=(p_payload->>'orderId')::bigint
     and channel='delivery'
     and source='whatsapp'
     and status='confirmed'
     and table_id is null
     and driver_id is null
     and fulfillment in ('delivery','pickup','dine_in')
   for update;
  if not found then raise exception 'Pedido WhatsApp não encontrado, já vinculado, pago, despachado ou indisponível'; end if;
  if exists(select 1 from public.pf_payments where order_id=o.id) then
   raise exception 'Este pedido já possui pagamento e não pode ser vinculado a uma mesa';
  end if;
  if not exists(select 1 from public.pf_items where order_id=o.id and cancelled_at is null) then
   raise exception 'O pedido não possui itens ativos';
  end if;
  update public.pf_orders
     set channel='salon',
         table_id=(p_payload->>'table')::bigint,
         status='open',
         table_name_at_order=(select name from public.pf_tables where id=(p_payload->>'table')::bigint)
   where id=o.id;

 when 'cancelSalonOrder' then
  perform private.require_role('admin','cash','waiter');
  select * into o from public.pf_orders
   where id=(p_payload->>'orderId')::bigint
     and table_id=(p_payload->>'table')::bigint
     and channel='salon'
     and status='open'
   for update;
  if not found then raise exception 'Comanda alterada ou indisponível; atualize a tela'; end if;
  if nullif(trim(p_payload->>'reason'),'') is null then raise exception 'Informe o motivo do cancelamento'; end if;
  if exists(select 1 from public.pf_items where order_id=o.id and cancelled_at is null and source='whatsapp') then
   raise exception 'A comanda contém itens protegidos do WhatsApp. Cancele somente itens adicionados pelo salão';
  end if;
  for item_row in
   select * from public.pf_items where order_id=o.id and cancelled_at is null order by id for update
  loop
   perform private.pf_cancel_item(item_row.id,left(p_payload->>'reason',400));
  end loop;
  update public.pf_orders set status='cancelled',failure_reason=left(p_payload->>'reason',400) where id=o.id;
$actions$;
begin
  d := pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
  needle := ' when ''bill'' then';
  if strpos(d,needle)=0 then raise exception 'Could not locate pf_action insertion point'; end if;
  if strpos(d,'when ''attachWhatsAppOrder'' then')>0 then
    raise exception 'attachWhatsAppOrder already exists; review migration';
  end if;
  if strpos(d,'when ''cancelSalonOrder'' then')=0 then
    raise exception 'Expected cancelSalonOrder action from the preceding migration';
  end if;
  d := replace(d,needle,addition||needle);
  -- Protect WhatsApp orders in the delivery cancellation path as well.
  needle := 'and channel=''delivery'' and status in (''confirmed'',''failed'') for update;';
  if strpos(d,needle)>0 then
    d := replace(d,needle,'and channel=''delivery'' and source<>''whatsapp'' and status in (''confirmed'',''failed'') for update;');
  elsif strpos(d,'source <> ''whatsapp''')=0 and strpos(d,'source<>''whatsapp''')=0 then
    raise exception 'Could not verify delivery cancellation guard';
  end if;
  -- Preserve the attached order code in the generic audit record.
  needle := '''request'',p_request,';
  if strpos(d,needle)=0 then raise exception 'Could not locate pf_action audit request fields'; end if;
  d := replace(d,needle,'''request'',p_request,''orderId'',case when p_action=''attachWhatsAppOrder'' then p_payload->''orderId'' else null end,');
  execute d;
end
$migration$;

commit;
