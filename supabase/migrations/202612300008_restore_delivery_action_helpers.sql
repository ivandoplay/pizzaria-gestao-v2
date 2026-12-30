-- Restore helper functions referenced by the production pf_action router.
-- pf_action performs role checks and writes request/audit rows in the same transaction.

create or replace function private.pf_toggle_ai(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  conf jsonb;
  provider text;
  fallback text;
begin
  perform private.require_role('admin');
  if p_enabled is null then
    raise exception 'Configuração inválida';
  end if;

  if p_enabled then
    conf := private.pf_service_config();
    if coalesce(conf->>'EVOLUTION_INSTANCE','') <> 'pizzaflow' then
      raise exception 'Conecte a instância pizzaflow';
    end if;
    if coalesce(conf->>'EVOLUTION_URL','') = ''
       or coalesce(conf->>'EVOLUTION_API_KEY','') = ''
       or length(coalesce(conf->>'WEBHOOK_SECRET','')) < 32 then
      raise exception 'Configure Evolution e segredo do webhook';
    end if;

    provider := conf->'settings'->>'provider';
    fallback := conf->'settings'->>'fallback';

    if coalesce(conf->>(upper(provider)||'_API_KEY'),'') = ''
       or coalesce(nullif(conf->>(upper(provider)||'_MODEL'),''),
                   nullif(conf->'settings'->>'model',''),'') = '' then
      raise exception 'Configure chave e modelo principal';
    end if;

    if coalesce(fallback,'none') not in ('none',provider)
       and (coalesce(conf->>(upper(fallback)||'_API_KEY'),'') = ''
            or coalesce(conf->>(upper(fallback)||'_MODEL'),'') = '') then
      raise exception 'Configure chave e modelo de reserva ou desative a contingência';
    end if;
  end if;

  update private.pf_config
     set enabled = p_enabled
   where id = true;

  if not found then
    raise exception 'Configuração da IA indisponível';
  end if;
end
$function$;

create or replace function private.pf_dispatch(p_order bigint,p_driver uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(6042501);

  if not exists(select 1 from public.pf_shifts where closed_at is null) then
    raise exception 'Abra o caixa antes de despachar entregas';
  end if;

  if p_driver is null
     or not exists(select 1 from public.pf_profiles where id=p_driver and active and role='driver') then
    raise exception 'Selecione um entregador ativo';
  end if;

  update public.pf_orders
     set status='out', driver_id=p_driver, failure_reason=null
   where id=p_order
     and channel='delivery'
     and fulfillment='delivery'
     and status in ('confirmed','failed');

  if not found then
    raise exception 'Entrega inválida ou indisponível para despacho';
  end if;
end
$function$;

create or replace function private.pf_delivered(p_order bigint,p_method text,p_received integer)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  order_row public.pf_orders%rowtype;
  shift_row public.pf_shifts%rowtype;
  due bigint;
  received_value bigint;
begin
  perform pg_advisory_xact_lock(6042501);

  select * into shift_row
    from public.pf_shifts
   where closed_at is null
   for update;

  if not found then
    raise exception 'Caixa fechado';
  end if;

  select * into order_row
    from public.pf_orders
   where id=p_order
     and channel='delivery'
     and fulfillment='delivery'
     and status='out'
   for update;

  if not found then
    raise exception 'Entrega inválida';
  end if;

  if private.role_of()='driver' and order_row.driver_id is distinct from auth.uid() then
    raise exception 'Esta entrega não está atribuída ao seu usuário';
  end if;

  if exists(select 1 from public.pf_payments where order_id=order_row.id) then
    raise exception 'Esta entrega já possui pagamento';
  end if;

  select coalesce(sum(i.price::bigint*i.qty),0)+order_row.fee
    into due
    from public.pf_items i
   where i.order_id=order_row.id
     and i.cancelled_at is null;

  if due<=0 or due>2147483647 then
    raise exception 'Valor da entrega inválido';
  end if;

  if p_method not in ('Pix','Dinheiro','Cartão') then
    raise exception 'Pagamento inválido';
  end if;

  received_value := case when p_method='Dinheiro' then p_received::bigint else due end;

  if received_value is null or received_value<due or received_value>2147483647 then
    raise exception 'Valor recebido insuficiente ou inválido';
  end if;

  insert into public.pf_payments(order_id,shift_id,method,amount,actor)
  values(order_row.id,shift_row.id,p_method,due::integer,auth.uid());

  update public.pf_orders
     set status='paid',
         received=received_value::integer,
         change_amount=(received_value-due)::integer
   where id=order_row.id;
end
$function$;

create or replace function private.pf_failed(p_order bigint,p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  order_row public.pf_orders%rowtype;
  reason_text text := left(trim(coalesce(p_reason,'')),400);
begin
  perform pg_advisory_xact_lock(6042501);

  if reason_text='' then
    raise exception 'Informe o motivo da entrega não concluída';
  end if;

  select * into order_row
    from public.pf_orders
   where id=p_order
     and channel='delivery'
     and fulfillment='delivery'
     and status='out'
   for update;

  if not found then
    raise exception 'Entrega inválida';
  end if;

  if private.role_of()='driver' and order_row.driver_id is distinct from auth.uid() then
    raise exception 'Esta entrega não está atribuída ao seu usuário';
  end if;

  update public.pf_orders
     set status='failed',failure_reason=reason_text
   where id=order_row.id;
end
$function$;

create or replace function private.pf_pickup_pay(p_order bigint,p_method text,p_print boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  order_row public.pf_orders%rowtype;
  shift_row public.pf_shifts%rowtype;
  due bigint;
  print_title text;
  fulfillment_label text;
begin
  perform pg_advisory_xact_lock(6042501);

  select * into shift_row
    from public.pf_shifts
   where closed_at is null
   for update;

  if not found then
    raise exception 'Caixa fechado';
  end if;

  select * into order_row
    from public.pf_orders
   where id=p_order
     and channel='delivery'
     and fulfillment in ('pickup','dine_in')
     and status='confirmed'
   for update;

  if not found then
    raise exception 'Pedido de retirada ou consumo local indisponível';
  end if;

  if order_row.fee<>0 then
    raise exception 'Retirada e consumo local não podem cobrar taxa de entrega';
  end if;

  if p_method not in ('Pix','Dinheiro','Cartão') then
    raise exception 'Pagamento inválido';
  end if;

  if exists(select 1 from public.pf_payments where order_id=order_row.id) then
    raise exception 'Este pedido já possui pagamento';
  end if;

  select coalesce(sum(i.price::bigint*i.qty),0)
    into due
    from public.pf_items i
   where i.order_id=order_row.id
     and i.cancelled_at is null;

  if due<=0 or due>2147483647 then
    raise exception 'Valor do pedido inválido';
  end if;

  insert into public.pf_payments(order_id,shift_id,method,amount,actor)
  values(order_row.id,shift_row.id,p_method,due::integer,auth.uid());

  update public.pf_orders
     set status='paid',received=due::integer,change_amount=0
   where id=order_row.id;

  if coalesce(p_print,true) then
    fulfillment_label := case when order_row.fulfillment='dine_in' then 'CONSUMO NO LOCAL' else 'RETIRADA' end;
    print_title := case when order_row.fulfillment='dine_in' then 'Consumo local #' else 'Retirada #' end || order_row.id;
    insert into public.pf_print_jobs(order_id,kind,title,lines)
    values(order_row.id,'receipt',print_title,jsonb_build_array(fulfillment_label,'Total R$ '||to_char(due::numeric/100,'FM999999990.00'),p_method));
  end if;
end
$function$;

revoke all on function private.pf_toggle_ai(boolean) from public,anon,authenticated;
revoke all on function private.pf_dispatch(bigint,uuid) from public,anon,authenticated;
revoke all on function private.pf_delivered(bigint,text,integer) from public,anon,authenticated;
revoke all on function private.pf_failed(bigint,text) from public,anon,authenticated;
revoke all on function private.pf_pickup_pay(bigint,text,boolean) from public,anon,authenticated;
