-- AI x AI conversation lab. Test orders remain visible in pf_orders,
-- but are linked to a run and never reserve stock or enqueue physical printing.
create table if not exists public.pf_test_runs (
 id uuid primary key default gen_random_uuid(),
 created_by uuid not null references public.pf_profiles(id),
 status text not null default 'running' check(status in ('running','completed','failed','cleaned')),
 created_at timestamptz not null default now(),
 finished_at timestamptz,
 metadata jsonb not null default '{}'::jsonb,
 scenarios jsonb not null default '{}'::jsonb,
 summary jsonb not null default '{}'::jsonb
);
create table if not exists public.pf_test_order_links (
 order_id bigint primary key references public.pf_orders(id) on delete cascade,
 run_id uuid not null references public.pf_test_runs(id) on delete cascade,
 scenario_id text not null,
 created_at timestamptz not null default now(),
 unique(run_id,scenario_id)
);
create index if not exists pf_test_order_links_run_idx on public.pf_test_order_links(run_id);
alter table public.pf_test_runs enable row level security;
alter table public.pf_test_order_links enable row level security;
revoke all on public.pf_test_runs,public.pf_test_order_links from public,anon,authenticated;
grant all on public.pf_test_runs,public.pf_test_order_links to service_role;

create or replace function private.pf_test_start_run(p_actor uuid,p_metadata jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid;
begin
 if p_actor is null or not exists(select 1 from public.pf_profiles where id=p_actor and role='admin' and active) then raise exception 'Admin inválido'; end if;
 insert into public.pf_test_runs(created_by,metadata) values(p_actor,coalesce(p_metadata,'{}'::jsonb)) returning id into v;
 return v;
end $$;

create or replace function private.pf_test_save_scenario(p_run uuid,p_actor uuid,p_scenario text,p_result jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 update public.pf_test_runs set scenarios=scenarios||jsonb_build_object(p_scenario,p_result)
 where id=p_run and created_by=p_actor and status='running';
 if not found then raise exception 'Execução de teste não encontrada'; end if;
end $$;

create or replace function private.pf_test_finish_run(p_run uuid,p_actor uuid,p_status text,p_summary jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('completed','failed') then raise exception 'Status inválido'; end if;
 update public.pf_test_runs set status=p_status,finished_at=now(),summary=coalesce(p_summary,'{}'::jsonb)
 where id=p_run and created_by=p_actor and status='running';
 if not found then raise exception 'Execução de teste não encontrada'; end if;
end $$;

create or replace function private.pf_test_create_order(p_run uuid,p_actor uuid,p_scenario text,p_cart jsonb)
returns bigint language plpgsql security definer set search_path='' as $$
declare
 v_order bigint; z public.pf_zones%rowtype; p public.pf_products%rowtype;
 sz public.pf_pizza_sizes%rowtype; item jsonb; flavors bigint[]; extras bigint[];
 flavor bigint; extra bigint; qty integer; price integer; total_v bigint:=0; flavor_sum bigint:=0;
 fee_v integer:=0; mode_v text; method_v text; customer_v text; address_v text;
 label_v text; note_v text; change_v integer; size_name text;
begin
 if not exists(select 1 from public.pf_test_runs where id=p_run and created_by=p_actor and status='running') then raise exception 'Execução de teste inválida'; end if;
 if exists(select 1 from public.pf_test_order_links where run_id=p_run and scenario_id=p_scenario) then
  select order_id into v_order from public.pf_test_order_links where run_id=p_run and scenario_id=p_scenario; return v_order;
 end if;
 if jsonb_typeof(p_cart) is distinct from 'object' or p_cart->>'phase' is distinct from 'confirmed' then raise exception 'Carrinho não confirmado'; end if;
 mode_v=p_cart->>'mode'; method_v=nullif(p_cart->>'method',''); customer_v=left(trim(coalesce(p_cart->>'customer','')),200);
 if mode_v not in ('delivery','pickup','dine_in') or customer_v='' or jsonb_typeof(p_cart->'items') is distinct from 'array' or jsonb_array_length(p_cart->'items') not between 1 and 30 then raise exception 'Pedido incompleto'; end if;
 if mode_v='delivery' then
  if method_v not in ('Pix','Dinheiro','Cartão') or nullif(trim(p_cart->>'address'),'') is null then raise exception 'Entrega sem endereço ou pagamento'; end if;
  select * into z from public.pf_zones where lower(name)=lower(p_cart->>'zone') and active;
  if not found then raise exception 'Bairro inválido'; end if;
  fee_v=z.fee; address_v=left(trim(p_cart->>'address'),400);
  if method_v='Dinheiro' then change_v=nullif(p_cart->>'changeFor','')::integer; if change_v is null or change_v<0 then raise exception 'Troco não informado'; end if; end if;
 else address_v=case when mode_v='pickup' then 'Retirada no balcão' else 'Consumo no local' end; end if;
 if coalesce((p_cart->'quote'->>'fee')::integer,-1)<>fee_v then raise exception 'Taxa divergente'; end if;
 insert into public.pf_orders(channel,status,source,customer,address,zone,fee,requested_method,fulfillment,requested_change_for)
 values('delivery','confirmed','whatsapp',customer_v,address_v,case when mode_v='delivery' then z.name end,fee_v,method_v,mode_v,change_v)
 returning id into v_order;
 for item in select value from jsonb_array_elements(p_cart->'items') loop
  qty=(item->>'qty')::integer; note_v=left(coalesce(item->>'note',''),200);
  if qty is null or qty not between 1 and 99 then raise exception 'Quantidade inválida'; end if;
  select * into p from public.pf_products where id=(item->>'product')::bigint and active;
  if not found or p.category='Adicional' then raise exception 'Produto inválido'; end if;
  extras=array(select value::bigint from jsonb_array_elements_text(coalesce(item->'extras','[]'::jsonb)));
  if cardinality(extras)>1 then raise exception 'Adicionais inválidos'; end if;
  flavors='{}'; label_v=p.name; price=p.price;
  if p.category='Pizza' then
   select * into sz from public.pf_pizza_sizes where code=item->>'size' and active;
   if not found then raise exception 'Tamanho inválido'; end if;
   flavors=array(select value::bigint from jsonb_array_elements_text(coalesce(item->'flavors','[]'::jsonb)));
   if cardinality(flavors) not between 1 and sz.max_flavors or flavors[1]<>(item->>'product')::bigint or (select count(distinct x) from unnest(flavors) x)<>cardinality(flavors) then raise exception 'Sabores inválidos'; end if;
   flavor_sum=0; label_v='';
   foreach flavor in array flavors loop
    select * into p from public.pf_products where id=flavor and active and category='Pizza';
    if not found or not (p.size_prices ? (item->>'size')) then raise exception 'Preço de sabor indisponível'; end if;
    flavor_sum=flavor_sum+(p.size_prices->>(item->>'size'))::integer;
    label_v=concat_ws(' + ',nullif(label_v,''),p.name);
   end loop;
   price=round(flavor_sum::numeric/cardinality(flavors))::integer;
   select name into size_name from public.pf_pizza_sizes where code=item->>'size';
   label_v=label_v||' · '||size_name;
   foreach extra in array extras loop
    select * into p from public.pf_products where id=extra and active and category='Adicional';
    if not found then raise exception 'Adicional inválido'; end if;
    price=price+p.price; label_v=label_v||' · '||p.name;
   end loop;
  else
   if jsonb_array_length(coalesce(item->'flavors','[]'::jsonb))>0 or nullif(item->>'second','') is not null or cardinality(extras)>0 then raise exception 'Item não permite sabores/adicionais'; end if;
  end if;
  insert into public.pf_items(order_id,product_id,second_id,extra_ids,flavor_ids,pizza_size,name,price,qty,note,source)
  values(v_order,(item->>'product')::bigint,flavors[2],extras,flavors,case when flavors='{}' then null else item->>'size' end,label_v,price,qty,note_v,'whatsapp');
  total_v=total_v+price::bigint*qty;
 end loop;
 total_v=total_v+fee_v;
 if total_v<=0 or total_v<>(p_cart->'quote'->>'total')::bigint then raise exception 'Total divergente do catálogo'; end if;
 insert into public.pf_test_order_links(order_id,run_id,scenario_id) values(v_order,p_run,p_scenario);
 return v_order;
exception when others then
 if v_order is not null then delete from public.pf_items where order_id=v_order; delete from public.pf_orders where id=v_order; end if;
 raise;
end $$;

create or replace function private.pf_test_cleanup_run(p_run uuid,p_actor uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not exists(select 1 from public.pf_test_runs where id=p_run and created_by=p_actor) then raise exception 'Execução não encontrada'; end if;
 delete from public.pf_items where order_id in (select order_id from public.pf_test_order_links where run_id=p_run);
 delete from public.pf_orders where id in (select order_id from public.pf_test_order_links where run_id=p_run);
 get diagnostics n=row_count;
 delete from public.pf_test_runs where id=p_run and created_by=p_actor;
 return jsonb_build_object('deleted_orders',n,'run_id',p_run);
end $$;

create or replace function public.pf_test_start_run(p_actor uuid,p_metadata jsonb default '{}'::jsonb) returns uuid language sql security definer set search_path='' as $$ select private.pf_test_start_run(p_actor,p_metadata) $$;
create or replace function public.pf_test_save_scenario(p_run uuid,p_actor uuid,p_scenario text,p_result jsonb) returns void language sql security definer set search_path='' as $$ select private.pf_test_save_scenario(p_run,p_actor,p_scenario,p_result) $$;
create or replace function public.pf_test_finish_run(p_run uuid,p_actor uuid,p_status text,p_summary jsonb) returns void language sql security definer set search_path='' as $$ select private.pf_test_finish_run(p_run,p_actor,p_status,p_summary) $$;
create or replace function public.pf_test_create_order(p_run uuid,p_actor uuid,p_scenario text,p_cart jsonb) returns bigint language sql security definer set search_path='' as $$ select private.pf_test_create_order(p_run,p_actor,p_scenario,p_cart) $$;
create or replace function public.pf_test_cleanup_run(p_run uuid,p_actor uuid) returns jsonb language sql security definer set search_path='' as $$ select private.pf_test_cleanup_run(p_run,p_actor) $$;
revoke all on function public.pf_test_start_run(uuid,jsonb),public.pf_test_save_scenario(uuid,uuid,text,jsonb),public.pf_test_finish_run(uuid,uuid,text,jsonb),public.pf_test_create_order(uuid,uuid,text,jsonb),public.pf_test_cleanup_run(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pf_test_start_run(uuid,jsonb),public.pf_test_save_scenario(uuid,uuid,text,jsonb),public.pf_test_finish_run(uuid,uuid,text,jsonb),public.pf_test_create_order(uuid,uuid,text,jsonb),public.pf_test_cleanup_run(uuid,uuid) to service_role;
