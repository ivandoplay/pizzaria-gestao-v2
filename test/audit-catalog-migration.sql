-- Runs only against the disposable local database in the audit workflow.
\set ON_ERROR_STOP on
begin;
do $$
declare n int; sample_size text; sample_product bigint;
begin
 select count(*) into n from information_schema.columns where table_schema='public' and table_name='pf_pizza_sizes' and column_name in ('slices','diameter_cm','serves_min','serves_max');
 if n<>4 then raise exception 'Missing size attributes';end if;
 if not exists(select 1 from information_schema.columns where table_schema='public' and table_name='pf_products' and column_name='ingredients') then raise exception 'Missing ingredients';end if;
 if exists(select 1 from public.pf_pizza_sizes where slices is not null or diameter_cm is not null or serves_min is not null or serves_max is not null) then raise exception 'Unexpected unverified backfill';end if;
 if exists(select 1 from public.pf_products where ingredients is not null) then raise exception 'Unexpected ingredient backfill';end if;
 if has_function_privilege('anon','private.pf_action(text,jsonb,uuid)','EXECUTE') then raise exception 'Anonymous access to private action';end if;
 select code into sample_size from public.pf_pizza_sizes order by code limit 1;
 if sample_size is null then insert into public.pf_pizza_sizes(code,name,max_flavors,active) values('ZZ_AUDIT','Fictício',2,true) returning code into sample_size;end if;
 update public.pf_pizza_sizes set slices=8,diameter_cm=30,serves_min=2,serves_max=3 where code=sample_size;
 if not exists(select 1 from public.pf_pizza_sizes where code=sample_size and slices=8 and diameter_cm=30 and serves_min=2 and serves_max=3) then raise exception 'Size metadata not persisted';end if;
 begin update public.pf_pizza_sizes set slices=0 where code=sample_size;raise exception 'Invalid slices accepted';exception when check_violation then null;end;
 begin update public.pf_pizza_sizes set serves_min=4,serves_max=2 where code=sample_size;raise exception 'Invalid interval accepted';exception when check_violation then null;end;
 begin update public.pf_pizza_sizes set serves_min=null where code=sample_size;raise exception 'Partial interval accepted';exception when check_violation then null;end;
 select id into sample_product from public.pf_products order by id limit 1;
 if sample_product is not null then
  update public.pf_products set ingredients=array['Tomate','Queijo'] where id=sample_product;
  if not exists(select 1 from public.pf_products where id=sample_product and ingredients=array['Tomate','Queijo']) then raise exception 'Ingredients not persisted';end if;
  begin update public.pf_products set ingredients=array[]::text[] where id=sample_product;raise exception 'Empty array accepted';exception when check_violation then null;end;
 end if;
 if position('servesMin' in pg_get_functiondef('private.pf_snapshot()'::regprocedure))=0 then raise exception 'Snapshot missing metadata';end if;
 if position('ingredients' in pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure))=0 then raise exception 'Action missing metadata';end if;
 if position('KILO_API_KEY' in pg_get_functiondef('private.pf_config_set(jsonb)'::regprocedure))=0
    or position('OPENROUTER_API_KEY' in pg_get_functiondef('private.pf_config_set(jsonb)'::regprocedure))=0
    or position('KILO_MODEL' in pg_get_functiondef('private.pf_config_set(jsonb)'::regprocedure))=0
    or position('OPENROUTER_MODEL' in pg_get_functiondef('private.pf_config_set(jsonb)'::regprocedure))=0 then raise exception 'Secure provider key allowlist missing';end if;
 if position('kilo' in pg_get_functiondef('private.pf_snapshot()'::regprocedure))=0
    or position('openrouter' in pg_get_functiondef('private.pf_snapshot()'::regprocedure))=0 then raise exception 'Provider status snapshot missing';end if;
 if position('KILO_MODEL' in pg_get_functiondef('private.pf_snapshot()'::regprocedure))=0
    or position('OPENROUTER_MODEL' in pg_get_functiondef('private.pf_snapshot()'::regprocedure))=0 then raise exception 'Provider model snapshot missing';end if;
 if position('aiPolicy' in pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure))=0
    or position('aiMode' in pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure))=0 then raise exception 'AI policy controls were overwritten';end if;
 if position('brain_pack' in pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure))=0
    or position('training is not distinct from p_payload->''expected''' in pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure))=0 then raise exception 'Structured brain or training concurrency guard missing';end if;
 if position('kilo' in pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure))=0
    or position('openrouter' in pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure))=0 then raise exception 'Provider routing validation missing';end if;
 raise notice 'PF_MULTI_PROVIDER_MIGRATION_PASSED';
 raise notice 'PF_CATALOG_DB_CHECKS_PASSED';
end $$;

-- Exercise actual RPCs as synthetic authenticated admins and ordinary staff.
insert into auth.users(id,aud,role,email) values
 ('f11c0000-0000-4000-8000-000000000001','authenticated','authenticated','audit-admin@example.invalid'),
 ('f11c0000-0000-4000-8000-000000000002','authenticated','authenticated','audit-waiter@example.invalid');
insert into public.pf_profiles(id,name,role,active) values
 ('f11c0000-0000-4000-8000-000000000001','Admin fictício','admin',true),
 ('f11c0000-0000-4000-8000-000000000002','Garçom fictício','waiter',true)
 on conflict(id) do update set name=excluded.name,role=excluded.role,active=true;
set local role authenticated;
select set_config('request.jwt.claim.sub','f11c0000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"f11c0000-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$
declare s jsonb; z jsonb; p jsonb; rid uuid:='f11c0000-0000-4000-8000-000000000011';
begin
 perform public.pf_action('settings','{"provider":"kilo","fallback":"openrouter","fallback_routes":{"kilo":"openrouter"},"audio":"groq"}','f11c0000-0000-4000-8000-000000000010');
 s=public.pf_snapshot()->'state'->'settings';
 if s->>'provider' is distinct from 'kilo' or s->>'fallback' is distinct from 'openrouter' then raise exception 'Multi-provider settings RPC mismatch';end if;
 perform public.pf_action('pizzaSize','{"code":"AUDIT_X","name":"Teste isolado","maxFlavors":2,"active":true,"slices":8,"diameterCm":32,"servesMin":2,"servesMax":3}',rid);
 if not coalesce((public.pf_action('pizzaSize','{"code":"AUDIT_X","name":"Teste isolado","maxFlavors":2,"active":true,"slices":8,"diameterCm":32,"servesMin":2,"servesMax":3}',rid)->>'duplicate')::boolean,false) then raise exception 'Idempotency missing';end if;
 perform public.pf_action('product','{"name":"Pizza fictícia auditoria","category":"Pizza","price":3200,"min":0,"control":false,"prices":{"AUDIT_X":3200},"ingredients":["Queijo","Tomate"]}','f11c0000-0000-4000-8000-000000000012');
 s=public.pf_snapshot()->'state';
 select value into z from jsonb_array_elements(s->'pizzaSizes') where value->>'code'='AUDIT_X';
 select value into p from jsonb_array_elements(s->'products') where value->>'name'='Pizza fictícia auditoria';
 if z is null or (z->>'slices')::int is distinct from 8 or (z->>'diameterCm')::numeric is distinct from 32 or (z->>'servesMax')::int is distinct from 3 then raise exception 'RPC size metadata mismatch';end if;
 if p is null or p->'ingredients' is distinct from '["Queijo","Tomate"]'::jsonb then raise exception 'RPC ingredient metadata mismatch';end if;
 -- Legacy clients updating the size do not erase previously supplied facts.
 perform public.pf_action('pizzaSize','{"code":"AUDIT_X","name":"Renomeado","maxFlavors":2,"active":true}','f11c0000-0000-4000-8000-000000000013');
 select value into z from jsonb_array_elements(public.pf_snapshot()->'state'->'pizzaSizes') where value->>'code'='AUDIT_X';
 if (z->>'slices')::int is distinct from 8 then raise exception 'Legacy write erased slices';end if;
 begin
  perform public.pf_action('pizzaSize','{"code":"AUDIT_X","name":"Renomeado","maxFlavors":2,"active":true,"servesMin":10,"servesMax":2}','f11c0000-0000-4000-8000-000000000014');
  raise exception 'Invalid RPC update accepted';
 exception when check_violation then null;end;
 raise notice 'PF_ADMIN_CATALOG_RPC_PASSED';
end $$;
select set_config('request.jwt.claim.sub','f11c0000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"f11c0000-0000-4000-8000-000000000002","role":"authenticated"}',true);
do $$
begin
 begin
  perform public.pf_action('pizzaSize','{"code":"AUDIT_X","name":"Forbidden","maxFlavors":1,"active":true,"slices":1}','f11c0000-0000-4000-8000-000000000015');
  raise exception 'Unauthorized staff write accepted';
 exception when insufficient_privilege then null;end;
 raise notice 'PF_CATALOG_ROLE_BOUNDARY_PASSED';
end $$;
reset role;
rollback;


-- Check the exact production authorization predicate, not a second hand-written regex.
do $test$
declare v text; def text:=pg_get_functiondef('private.pf_service_event(text,jsonb)'::regprocedure);
begin
 if position($guard$translate(lower(regexp_replace(trim(c.last_message),'[.! ]+$','','g')),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc') !~ '^((sim|si{2,4}m{1,3}|sim{2,4}|pode sim|sim pode|sim, pode|sim pode confirmar|sim, pode confirmar|confirmo|confirmar|comfirmar|quero confirmar|quero confirmar o pedido|confirmar pedido|pode confirmar|pode fechar|pode finalizar|pode seguir|isso mesmo|correto|fechado|confirmado|pode fazer|pode mandar|pode ser)|((sim[, ]+)?(esta tudo certo|ta tudo certo|tudo certo|esta correto|ta correto|esta tudo correto|tudo correto|esta tudo certinho|ta tudo certinho|tudo certinho)([, ]+(pode confirmar|pode fechar))?))$'$guard$ in def)=0 then raise exception 'Missing synchronized confirmation guard';end if;
 foreach v in array array['siim','siiim','simm','Sim','SIMM!','Sim, está tudo certo','Comfirmar','quero confirmar o pedido','Sim, está tudo certinho.','Sim, tudo certo, pode confirmar'] loop
  if translate(lower(regexp_replace(trim(v),'[.! ]+$','','g')),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc') !~ '^((sim|si{2,4}m{1,3}|sim{2,4}|pode sim|sim pode|sim, pode|sim pode confirmar|sim, pode confirmar|confirmo|confirmar|comfirmar|quero confirmar|quero confirmar o pedido|confirmar pedido|pode confirmar|pode fechar|pode finalizar|pode seguir|isso mesmo|correto|fechado|confirmado|pode fazer|pode mandar|pode ser)|((sim[, ]+)?(esta tudo certo|ta tudo certo|tudo certo|esta correto|ta correto|esta tudo correto|tudo correto|esta tudo certinho|ta tudo certinho|tudo certinho)([, ]+(pode confirmar|pode fechar))?))$' then raise exception 'Explicit confirmation rejected: %',v;end if;
 end loop;
 foreach v in array array['siim?','siim mas troca','nao','sim quero outra','siiiiim','simmmmmm','Sim, está certinho. Pode confirmar.','É Ana Teste. Vou pagar no Pix na retirada, tá?','pode confirmar depois que eu falar com minha esposa'] loop
  if not (translate(lower(regexp_replace(trim(v),'[.! ]+$','','g')),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc') !~ '^((sim|si{2,4}m{1,3}|sim{2,4}|pode sim|sim pode|sim, pode|sim pode confirmar|sim, pode confirmar|confirmo|confirmar|comfirmar|quero confirmar|quero confirmar o pedido|confirmar pedido|pode confirmar|pode fechar|pode finalizar|pode seguir|isso mesmo|correto|fechado|confirmado|pode fazer|pode mandar|pode ser)|((sim[, ]+)?(esta tudo certo|ta tudo certo|tudo certo|esta correto|ta correto|esta tudo correto|tudo correto|esta tudo certinho|ta tudo certinho|tudo certinho)([, ]+(pode confirmar|pode fechar))?))$') then raise exception 'Invalid confirmation accepted: %',v;end if;
 end loop;
 raise notice 'PF_REVIEW_CONFIRMATION_POLICY_PASSED';
end $test$;
