-- Three fulfillment modes. Preserve existing quote, stock, authorization,
-- expiry, idempotency and confirmation guards. Existing orders remain unchanged.
begin;
alter table public.pf_orders drop constraint pf_orders_fulfillment_check;
alter table public.pf_orders add constraint pf_orders_fulfillment_check
 check (fulfillment in ('delivery','pickup','dine_in'));
do $migration$
declare
 d text := pg_get_functiondef('private.pf_service_event(text,jsonb)'::regprocedure);
 a text := pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
 old_parts text[] := array[
 $o$mode_v not in ('delivery','pickup')$o$,
 $o$or coalesce(d->>'method','') not in ('Pix','Dinheiro','Cartão')$o$,
 $o$case when mode_v='pickup' then 'Retirada no balcão' else left(d->>'address',400) end$o$,
 $o$fee_v,d->>'method',mode_v,change_v$o$,
 $o$case when mode_v='pickup' then 'RETIRADA NO BALCÃO' else 'Entrega: '||left(d->>'address',400)||' - '||z.name end,'Pagamento: '||(d->>'method')$o$,
 $o$case when mode_v='pickup' then 'Retirada #' else 'Delivery #' end$o$
 ];
 new_parts text[] := array[
 $n$mode_v not in ('delivery','pickup','dine_in')$n$,
 $n$or (mode_v='delivery' and coalesce(d->>'method','') not in ('Pix','Dinheiro','Cartão')) or (mode_v<>'delivery' and coalesce(d->>'method','') not in ('','Pix','Dinheiro','Cartão'))$n$,
 $n$case when mode_v='pickup' then 'Retirada no balcão' when mode_v='dine_in' then 'Consumo no local' else left(d->>'address',400) end$n$,
 $n$fee_v,nullif(d->>'method',''),mode_v,change_v$n$,
 $n$case when mode_v='pickup' then 'RETIRADA NO BALCÃO' when mode_v='dine_in' then 'CONSUMO NO LOCAL' else 'Entrega: '||left(d->>'address',400)||' - '||z.name end,case when mode_v='delivery' then 'Pagamento: '||(d->>'method') else 'Pagamento no estabelecimento'||case when nullif(d->>'method','') is not null then ' (preferência: '||(d->>'method')||')' else '' end end$n$,
 $n$case when mode_v='pickup' then 'Retirada #' when mode_v='dine_in' then 'Consumo local #' else 'Delivery #' end$n$
 ];
 old_action text[] := array[
 $o$and fulfillment='pickup' and status='confirmed' for update$o$,
 $o$'Retirada inválida'$o$,
 $o$'receipt','Retirada #'||o.id$o$
 ];
 new_action text[] := array[
 $n$and fulfillment in ('pickup','dine_in') and status='confirmed' for update$n$,
 $n$'Pedido presencial inválido'$n$,
 $n$'receipt',case when o.fulfillment='dine_in' then 'Consumo local #' else 'Retirada #' end||o.id$n$
 ];
 i integer;
begin
 for i in 1..array_length(old_parts,1) loop
  if (length(d)-length(replace(d,old_parts[i],'')))<>length(old_parts[i]) then
   raise exception 'Unexpected service_event definition at part %',i;
  end if;
  d:=replace(d,old_parts[i],new_parts[i]);
 end loop;
 for i in 1..array_length(old_action,1) loop
  if (length(a)-length(replace(a,old_action[i],'')))<>length(old_action[i]) then
   raise exception 'Unexpected action definition at part %',i;
  end if;
  a:=replace(a,old_action[i],new_action[i]);
 end loop;
 execute d;
 execute a;
end;
$migration$;
commit;
