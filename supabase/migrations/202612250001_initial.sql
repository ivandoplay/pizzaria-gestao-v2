-- Pizza Flow: base inicial para projeto Supabase NOVO.
-- Não executar em projeto de produção sem revisão e backup.
begin;
create schema if not exists private;
revoke all on schema private from public;
create type public.pf_role as enum ('admin','cash','waiter','driver','print_agent');
create table public.pf_profiles (
 id uuid primary key references auth.users(id) on delete restrict,
 name text not null check (length(trim(name)) between 1 and 120),
 role public.pf_role not null, active boolean not null default true
);
create table public.pf_products (
 id bigint generated always as identity primary key, name text not null check(length(trim(name)) between 1 and 150),
 category text not null check(category in ('Pizza','Bebida','Porção','Adicional')),
 price integer not null check(price>0), cost integer not null default 0 check(cost>=0),
 stock integer check(stock>=0), min_stock integer not null default 5 check(min_stock>=0),
 active boolean not null default true
);
create table public.pf_tables (
 id bigint generated always as identity primary key, name text not null unique check(length(trim(name)) between 1 and 60), active boolean not null default true
);
create table public.pf_shifts (
 id bigint generated always as identity primary key, opened_by uuid not null references public.pf_profiles,
 opened_at timestamptz not null default now(), initial integer not null check(initial>=0),
 closed_at timestamptz, closed_by uuid references public.pf_profiles, counted integer check(counted>=0),
 expected bigint, difference bigint
);
create unique index pf_one_open_shift on public.pf_shifts((1)) where closed_at is null;
create table public.pf_orders (
 id bigint generated always as identity primary key, channel text not null check(channel in ('salon','delivery')),
 table_id bigint references public.pf_tables, status text not null default 'open' check(status in ('open','confirmed','out','failed','paid','cancelled')),
 created_by uuid not null references public.pf_profiles, created_at timestamptz not null default now(),
 customer text, address text, zone text, fee integer not null default 0 check(fee>=0), driver_id uuid references public.pf_profiles,
 received integer check(received>=0), change_amount integer check(change_amount>=0), failure_reason text,
 check((channel='salon' and table_id is not null) or (channel='delivery' and table_id is null))
);
create unique index pf_one_open_order_per_table on public.pf_orders(table_id) where channel='salon' and status='open';
create table public.pf_items (
 id bigint generated always as identity primary key, order_id bigint not null references public.pf_orders,
 product_id bigint not null references public.pf_products, second_id bigint references public.pf_products,
 extra_ids bigint[] not null default '{}', name text not null, price integer not null check(price>=0),
 qty integer not null check(qty between 1 and 99), note text not null default '', sent_at timestamptz, cancelled_at timestamptz,
 cancelled_by uuid references public.pf_profiles, cancel_reason text
);
create index pf_items_order on public.pf_items(order_id);
create table public.pf_payments (
 id bigint generated always as identity primary key, order_id bigint not null references public.pf_orders,
 shift_id bigint not null references public.pf_shifts, method text not null check(method in ('Pix','Dinheiro','Cartão')),
 amount integer not null check(amount>0), actor uuid not null references public.pf_profiles, created_at timestamptz not null default now()
);
create table public.pf_cash_moves (
 id bigint generated always as identity primary key, shift_id bigint not null references public.pf_shifts,
 kind text not null check(kind in ('Sangria','Reforço')), amount integer not null check(amount>0),
 reason text not null check(length(trim(reason))>0), actor uuid not null references public.pf_profiles, created_at timestamptz not null default now()
);
create table public.pf_stock_log (
 id bigint generated always as identity primary key, product_id bigint not null references public.pf_products,
 delta integer not null check(delta<>0), balance integer not null check(balance>=0), reason text not null,
 actor uuid not null references public.pf_profiles, created_at timestamptz not null default now()
);
create table public.pf_zones (name text primary key, fee integer not null check(fee>=0), active boolean not null default true);
create table public.pf_print_jobs (
 id bigint generated always as identity primary key, order_id bigint references public.pf_orders,
 kind text not null check(kind in ('kitchen','bill','receipt')), title text not null, lines jsonb not null check(jsonb_typeof(lines)='array'),
 status text not null default 'pending' check(status in ('pending','claimed','spooled','uncertain')),
 created_at timestamptz not null default now(), claimed_by uuid references public.pf_profiles, claimed_at timestamptz,
 completed_at timestamptz, detail text
);
create index pf_print_pending on public.pf_print_jobs(id) where status='pending';
create table public.pf_audit (
 id bigint generated always as identity primary key, actor uuid not null references public.pf_profiles, action text not null,
 entity bigint, detail jsonb not null default '{}', created_at timestamptz not null default now()
);
create table public.pf_conversations (
 id bigint generated always as identity primary key, external_id text not null unique, paused boolean not null default false,
 created_at timestamptz not null default now()
);
create table public.pf_message_events (
 external_id text primary key, conversation_id bigint not null references public.pf_conversations,
 received_at timestamptz not null default now(), status text not null default 'pending' check(status in ('pending','done','error'))
);
create function private.role_of() returns public.pf_role language sql stable security definer set search_path='' as $$
 select role from public.pf_profiles where id=auth.uid() and active
$$;
create function private.require_role(variadic allowed public.pf_role[]) returns void language plpgsql security definer set search_path='' as $$
begin
 if private.role_of() is null or not(private.role_of()=any(allowed)) then raise exception 'Acesso não permitido' using errcode='42501'; end if;
end $$;
create function private.stock_delta(p_id bigint,p_delta integer,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare balance integer;
begin
 select stock into balance from public.pf_products where id=p_id for update;
 if not found then raise exception 'Produto inválido'; end if;
 if balance is null then return; end if;
 if balance+p_delta<0 then raise exception 'Estoque insuficiente'; end if;
 update public.pf_products set stock=balance+p_delta where id=p_id;
 insert into public.pf_stock_log(product_id,delta,balance,reason,actor) values(p_id,p_delta,balance+p_delta,p_reason,auth.uid());
end $$;
revoke all on all functions in schema private from public,anon,authenticated;
grant usage on schema private to authenticated;
grant execute on function private.role_of() to authenticated;
do $$ declare t text; begin
 foreach t in array array['profiles','products','tables','shifts','orders','items','payments','cash_moves','stock_log','zones','print_jobs','audit','conversations','message_events'] loop
 execute format('alter table public.pf_%I enable row level security',t);
 execute format('revoke all on public.pf_%I from anon,authenticated',t);
 execute format('grant select on public.pf_%I to authenticated',t);
 end loop;
end $$;
-- Costos não são expostos a outros papéis: privilégio por coluna e visão administrativa separada.
revoke select on public.pf_products from authenticated;
grant select(id,name,category,price,stock,min_stock,active) on public.pf_products to authenticated;
create policy pf_profiles_read on public.pf_profiles for select to authenticated using(id=auth.uid() or private.role_of()='admin');
create policy pf_products_read on public.pf_products for select to authenticated using(private.role_of() in ('admin','cash','waiter'));
create policy pf_tables_read on public.pf_tables for select to authenticated using(private.role_of() in ('admin','cash','waiter'));
create policy pf_shifts_read on public.pf_shifts for select to authenticated using(private.role_of() in ('admin','cash'));
create policy pf_orders_read on public.pf_orders for select to authenticated using(private.role_of() in ('admin','cash') or (private.role_of()='waiter' and channel='salon' and status='open') or (private.role_of()='driver' and driver_id=auth.uid()));
create policy pf_items_read on public.pf_items for select to authenticated using(exists(select 1 from public.pf_orders o where o.id=order_id));
create policy pf_payments_read on public.pf_payments for select to authenticated using(private.role_of() in ('admin','cash'));
create policy pf_moves_read on public.pf_cash_moves for select to authenticated using(private.role_of() in ('admin','cash'));
create policy pf_stock_read on public.pf_stock_log for select to authenticated using(private.role_of()='admin');
create policy pf_zones_read on public.pf_zones for select to authenticated using(private.role_of() in ('admin','cash'));
create policy pf_print_read on public.pf_print_jobs for select to authenticated using(private.role_of() in ('admin','cash'));
create policy pf_audit_read on public.pf_audit for select to authenticated using(private.role_of()='admin');
create policy pf_conversations_read on public.pf_conversations for select to authenticated using(private.role_of()='admin');
create policy pf_messages_read on public.pf_message_events for select to authenticated using(private.role_of()='admin');
-- Funções de aplicação: preços e permissões calculados no servidor.
create function public.pf_open_shift(p_initial integer) returns bigint language plpgsql security definer set search_path='' as $$
declare result bigint; begin
 perform private.require_role('admin','cash');
 insert into public.pf_shifts(initial,opened_by) values(p_initial,auth.uid()) returning id into result;
 return result;
end $$;
create function public.pf_create_table(p_name text) returns bigint language plpgsql security definer set search_path='' as $$
declare result bigint; begin
 perform private.require_role('admin','cash','waiter');
 insert into public.pf_tables(name) values(trim(p_name)) returning id into result;
 return result;
end $$;
create function public.pf_add_item(p_table bigint,p_product bigint,p_qty integer,p_size text default 'M',p_second bigint default null,p_extras bigint[] default '{}',p_note text default '') returns bigint language plpgsql security definer set search_path='' as $$
declare o bigint; x public.pf_products%rowtype; y public.pf_products%rowtype; e public.pf_products%rowtype; result bigint; label text; price integer; mult integer; extra bigint;
begin
 perform private.require_role('admin','cash','waiter');
 if p_qty is null or p_qty not between 1 and 99 or p_extras is null or cardinality(p_extras)>10 or length(coalesce(p_note,''))>200 then raise exception 'Item inválido'; end if;
 perform 1 from public.pf_tables where id=p_table and active for update;
 if not found then raise exception 'Mesa inválida'; end if;
 select id into o from public.pf_orders where table_id=p_table and status='open' for update;
 if o is null then insert into public.pf_orders(channel,table_id,created_by) values('salon',p_table,auth.uid()) returning id into o; end if;
 -- Ordenar locks de catálogo evita inversão de locks entre pedidos concorrentes.
 perform 1 from public.pf_products where id=any(array[p_product,p_second]||p_extras) order by id for update;
 select * into x from public.pf_products where id=p_product and active;
 if not found or x.category='Adicional' then raise exception 'Produto indisponível'; end if;
 label=x.name;price=x.price;
 if x.category='Pizza' then
 mult=case p_size when 'P' then 80 when 'M' then 100 when 'G' then 120 else null end;
 if mult is null then raise exception 'Tamanho inválido'; end if;
 if p_second is not null then
 select * into y from public.pf_products where id=p_second and active and category='Pizza';
 if not found then raise exception 'Segundo sabor inválido'; end if;
 price=round((x.price::numeric+y.price)*mult/200)::integer;label=label||' + '||y.name;
 else price=round(x.price::numeric*mult/100)::integer; end if;
 label=label||' · '||p_size;
 else
 if p_second is not null or cardinality(p_extras)>0 then raise exception 'Adicionais disponíveis apenas para pizzas'; end if;
 end if;
 perform private.stock_delta(x.id,-p_qty,'Reserva salão');
 if p_second is not null and p_second<>p_product then perform private.stock_delta(p_second,-p_qty,'Reserva salão'); end if;
 foreach extra in array p_extras loop
 select * into e from public.pf_products where id=extra and active and category='Adicional';
 if not found then raise exception 'Adicional inválido'; end if;
 price=price+e.price;label=label||' · '||e.name;perform private.stock_delta(extra,-p_qty,'Reserva salão');
 end loop;
 insert into public.pf_items(order_id,product_id,second_id,extra_ids,name,price,qty,note) values(o,p_product,p_second,p_extras,label,price,p_qty,coalesce(p_note,'')) returning id into result;
 return result;
end $$;
create function public.pf_send_order(p_order bigint) returns bigint language plpgsql security definer set search_path='' as $$
declare lines jsonb; title text; result bigint;
begin
 perform private.require_role('admin','cash','waiter');
 perform 1 from public.pf_orders where id=p_order and channel='salon' and status='open' for update;
 if not found then raise exception 'Comanda inválida'; end if;
 select jsonb_agg(qty||'x '||name||case when note<>'' then ' | '||note else '' end order by id) into lines from public.pf_items where order_id=p_order and sent_at is null and cancelled_at is null;
 if lines is null then raise exception 'Nenhum item novo'; end if;
 select t.name into title from public.pf_tables t join public.pf_orders o on o.table_id=t.id where o.id=p_order;
 insert into public.pf_print_jobs(order_id,kind,title,lines) values(p_order,'kitchen',title,lines) returning id into result;
 update public.pf_items set sent_at=now() where order_id=p_order and sent_at is null and cancelled_at is null;
 return result;
end $$;
create function public.pf_cancel_item(p_item bigint,p_reason text default '') returns void language plpgsql security definer set search_path='' as $$
declare item public.pf_items%rowtype; o bigint; extra bigint;
begin
 perform private.require_role('admin','cash','waiter');
 select order_id into o from public.pf_items where id=p_item;
 perform 1 from public.pf_orders where id=o and channel='salon' and status='open' for update;
 if not found then raise exception 'Comanda fechada'; end if;
 select * into item from public.pf_items where id=p_item and cancelled_at is null for update;
 if not found then raise exception 'Item inválido'; end if;
 perform 1 from public.pf_products where id=any(array[item.product_id,item.second_id]||item.extra_ids) order by id for update;
 perform private.stock_delta(item.product_id,item.qty,'Cancelamento');
 if item.second_id is not null and item.second_id<>item.product_id then perform private.stock_delta(item.second_id,item.qty,'Cancelamento'); end if;
 foreach extra in array item.extra_ids loop perform private.stock_delta(extra,item.qty,'Cancelamento'); end loop;
 update public.pf_items set cancelled_at=now(),cancelled_by=auth.uid(),cancel_reason=coalesce(p_reason,'') where id=p_item;
 insert into public.pf_audit(actor,action,entity,detail) values(auth.uid(),'cancel_item',p_item,jsonb_build_object('reason',p_reason,'sent',item.sent_at is not null));
end $$;
create function public.pf_pay_order(p_order bigint,p_payments jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare shift bigint; due bigint; paid bigint; row jsonb; result bigint;
begin
 perform private.require_role('admin','cash');
 select id into shift from public.pf_shifts where closed_at is null for update;
 if shift is null then raise exception 'Caixa fechado'; end if;
 perform 1 from public.pf_orders where id=p_order and status='open' and channel='salon' for update;
 if not found then raise exception 'Comanda inválida ou paga'; end if;
 if exists(select 1 from public.pf_items where order_id=p_order and cancelled_at is null and sent_at is null) then raise exception 'Envie os itens primeiro'; end if;
 select coalesce(sum(price::bigint*qty),0) into due from public.pf_items where order_id=p_order and cancelled_at is null;
 if due<=0 or jsonb_typeof(p_payments) is distinct from 'array' then raise exception 'Pagamento inválido'; end if;
 select sum((value->>'amount')::integer) into paid from jsonb_array_elements(p_payments);
 if paid is distinct from due then raise exception 'Total de pagamento não confere'; end if;
 for row in select value from jsonb_array_elements(p_payments) loop
 insert into public.pf_payments(order_id,shift_id,method,amount,actor) values(p_order,shift,row->>'method',(row->>'amount')::integer,auth.uid());
 end loop;
 update public.pf_orders set status='paid' where id=p_order;
 insert into public.pf_print_jobs(order_id,kind,title,lines) values(p_order,'receipt','Conta #'||p_order,jsonb_build_array('Total em centavos: '||due)) returning id into result;
 return result;
end $$;
create function public.pf_cash_move(p_kind text,p_amount integer,p_reason text) returns bigint language plpgsql security definer set search_path='' as $$
declare shift bigint; result bigint;begin
 perform private.require_role('admin','cash');
 select id into shift from public.pf_shifts where closed_at is null for update;
 if shift is null then raise exception 'Caixa fechado'; end if;
 insert into public.pf_cash_moves(shift_id,kind,amount,reason,actor) values(shift,p_kind,p_amount,p_reason,auth.uid()) returning id into result;
 return result;
end $$;
create function public.pf_close_shift(p_counted integer) returns bigint language plpgsql security definer set search_path='' as $$
declare sh public.pf_shifts%rowtype; expected_cash bigint;begin
 perform private.require_role('admin','cash');
 select * into sh from public.pf_shifts where closed_at is null for update;
 if not found or p_counted is null or p_counted<0 then raise exception 'Caixa fechado ou valor inválido'; end if;
 if exists(select 1 from public.pf_orders where status='out') then raise exception 'Entregas em andamento'; end if;
 select sh.initial+coalesce((select sum(amount) from public.pf_payments where shift_id=sh.id and method='Dinheiro'),0)+coalesce((select sum(case kind when 'Reforço' then amount else -amount end) from public.pf_cash_moves where shift_id=sh.id),0) into expected_cash;
 update public.pf_shifts set closed_at=now(),closed_by=auth.uid(),counted=p_counted,expected=expected_cash,difference=p_counted-expected_cash where id=sh.id;
 return sh.id;
end $$;
create function public.pf_print_claim() returns setof public.pf_print_jobs language plpgsql security definer set search_path='' as $$
begin
 perform private.require_role('print_agent');
 -- Expirados viram incertos, jamais reimprimir automaticamente.
 update public.pf_print_jobs set status='uncertain',detail='Agente não confirmou; conferir papel' where status='claimed' and claimed_at<now()-interval '5 minutes';
 return query with picked as (select id from public.pf_print_jobs where status='pending' order by id for update skip locked limit 1)
 update public.pf_print_jobs j set status='claimed',claimed_by=auth.uid(),claimed_at=now() from picked where j.id=picked.id returning j.*;
end $$;
create function public.pf_print_ack(p_job bigint,p_ok boolean,p_detail text default '') returns void language plpgsql security definer set search_path='' as $$
begin
 perform private.require_role('print_agent');
 update public.pf_print_jobs set status=case when p_ok then 'spooled' else 'uncertain' end,completed_at=now(),detail=left(coalesce(p_detail,''),500) where id=p_job and claimed_by=auth.uid() and status='claimed';
 if not found then raise exception 'Job inválido ou expirado'; end if;
end $$;
-- A execução pública é revogada explicitamente para cada RPC.
do $$ declare f record;begin
 for f in select p.oid::regprocedure::text as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'pf\_%' escape '\' loop
 execute 'revoke all on function '||f.signature||' from public, anon, authenticated';
 execute 'grant execute on function '||f.signature||' to authenticated';
 end loop;
end $$;
insert into public.pf_tables(name) select 'Mesa '||lpad(n::text,2,'0') from generate_series(1,10)n;
insert into public.pf_zones(name,fee) values('Centro',500),('Jardim América',800),('Vila Nova',1000);
commit;
