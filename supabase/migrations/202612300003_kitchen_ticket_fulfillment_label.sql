begin;

-- Every new salon batch is prepared for service at the table.
create or replace function private.pf_send_order(p_order bigint)
returns bigint
language plpgsql
security definer
set search_path=''
as $$
declare
  lines jsonb;
  title text;
  result bigint;
begin
  perform private.require_role('admin','cash','waiter');
  perform 1 from public.pf_orders
   where id=p_order and channel='salon' and status='open'
   for update;
  if not found then raise exception 'Comanda inválida'; end if;

  select jsonb_agg(
    qty||'x '||name||case when note<>'' then ' | '||note else '' end
    order by id
  )
  into lines
  from public.pf_items
  where order_id=p_order and sent_at is null and cancelled_at is null;

  if lines is null then raise exception 'Nenhum item novo'; end if;

  -- Keep the modality in the kitchen ticket itself, not in per-product settings.
  lines := jsonb_build_array('CONSUMO NO LOCAL') || lines;

  select t.name into title
  from public.pf_tables t
  join public.pf_orders o on o.table_id=t.id
  where o.id=p_order;

  insert into public.pf_print_jobs(order_id,kind,title,lines)
  values(p_order,'kitchen',title,lines)
  returning id into result;

  update public.pf_items
     set sent_at=now()
   where order_id=p_order and sent_at is null and cancelled_at is null;

  return result;
end
$$;

-- Make the WhatsApp delivery/pickup tickets use the same explicit labels.
do $$
declare
  definition text;
begin
  definition := pg_get_functiondef('private.pf_service_event(text,jsonb)'::regprocedure);

  if position('RETIRADA NO BALCÃO' in definition)=0
     or position('Entrega: ' in definition)=0 then
    raise exception 'Could not locate the WhatsApp kitchen ticket modality labels';
  end if;

  definition := replace(definition,'RETIRADA NO BALCÃO','RETIRADA · BALCÃO');
  definition := replace(definition,'Entrega: ','ENTREGA · Endereço: ');
  execute definition;
end
$$;


-- Manual delivery orders created from the management panel must carry the
-- same fulfillment marker as WhatsApp delivery orders.
do $$
declare
  definition text;
  old_fragment text := 'insert into public.pf_print_jobs(order_id,kind,title,lines) values(v,''kitchen'',''Delivery #''||v,lines_v);';
  new_fragment text := 'insert into public.pf_print_jobs(order_id,kind,title,lines) values(v,''kitchen'',''Delivery #''||v,jsonb_build_array(''ENTREGA'')||lines_v);';
begin
  definition := pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
  if position(old_fragment in definition)=0 then
    raise exception 'Could not locate manual delivery kitchen ticket insertion';
  end if;
  definition := replace(definition,old_fragment,new_fragment);
  execute definition;
end
$$;

-- Kitchen cancellation notices must carry the salon modality as well.
do $cancel$
declare
  definition text;
  needle text;
  replacement text;
begin
  definition := pg_get_functiondef('private.pf_cancel_item(bigint,text)'::regprocedure);
  if position('CONSUMO NO LOCAL' in definition)>0 then
    raise exception 'Salon item cancellation ticket modality already exists; review migration';
  end if;
  needle := 'declare item public.pf_items%rowtype; o bigint; extra bigint;';
  if position(needle in definition)=0 then
    raise exception 'Could not locate pf_cancel_item declarations';
  end if;
  definition := replace(definition,needle,needle||' table_name text;');
  needle := ' update public.pf_items set cancelled_at=now(),cancelled_by=auth.uid(),cancel_reason=coalesce(p_reason,'''') where id=p_item;';
  if position(needle in definition)=0 then
    raise exception 'Could not locate pf_cancel_item update';
  end if;
  replacement := ' if item.sent_at is not null then select t.name into table_name from public.pf_orders o2 join public.pf_tables t on t.id=o2.table_id where o2.id=o; insert into public.pf_print_jobs(order_id,kind,title,lines) values(o,''kitchen'',''CANCELAMENTO · ''||coalesce(table_name,''Mesa''),jsonb_build_array(''CONSUMO NO LOCAL'',''*** CANCELAR PREPARO ***'',item.qty||''x ''||item.name,''Motivo: ''||coalesce(nullif(trim(p_reason),''''),''não informado''),''Cancelado por: ''||coalesce((select p.name from public.pf_profiles p where p.id=auth.uid()),''Garçom''))); end if;'||needle;
  definition := replace(definition,needle,replacement);
  execute definition;

  definition := pg_get_functiondef('private.pf_cancel_salon_order(bigint,bigint,text)'::regprocedure);
  needle := '''*** CANCELAR TODOS OS ITENS ABAIXO ***''';
  if position(needle in definition)=0 then
    raise exception 'Could not locate full salon cancellation ticket';
  end if;
  definition := replace(definition,needle,'''CONSUMO NO LOCAL'',''*** CANCELAR TODOS OS ITENS ABAIXO ***''');
  execute definition;
end
$cancel$;

commit;
