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

commit;
