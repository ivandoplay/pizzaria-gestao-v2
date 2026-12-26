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
 raise notice 'PF_CATALOG_DB_CHECKS_PASSED';
end $$;
rollback;
