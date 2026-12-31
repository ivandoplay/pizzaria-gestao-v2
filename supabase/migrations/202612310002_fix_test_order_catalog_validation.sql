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
