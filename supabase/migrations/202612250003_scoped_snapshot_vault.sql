begin;
create table private.pf_secret_links(key text primary key, secret_id uuid not null);
alter table private.pf_secret_links enable row level security;
create function private.pf_config_set(p_values jsonb) returns void language plpgsql security definer set search_path='' as $body$
declare kv record; v_id uuid;
begin
 perform private.require_role('admin');
 if jsonb_typeof(p_values) is distinct from 'object' or octet_length(p_values::text)>25000 then raise exception 'Configuração inválida';end if;
 for kv in select key,value from jsonb_each_text(p_values) loop
  if kv.key not in ('EVOLUTION_URL','EVOLUTION_INSTANCE','EVOLUTION_API_KEY','GEMINI_API_KEY','GEMINI_MODEL','NVIDIA_API_KEY','NVIDIA_MODEL','GROQ_API_KEY','GROQ_MODEL','GROQ_AUDIO_MODEL','WEBHOOK_SECRET') or length(kv.value)>2048 then raise exception 'Configuração inválida';end if;
  if nullif(trim(kv.value),'') is null then continue;end if;
  if kv.key='EVOLUTION_URL' and kv.value !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[A-Za-z0-9](:[0-9]{1,5})?(/[A-Za-z0-9/_-]*)?$' then raise exception 'Use uma URL HTTPS válida';end if;
  if kv.key='WEBHOOK_SECRET' and length(kv.value)<32 then raise exception 'Use um segredo de webhook com pelo menos 32 caracteres';end if;
  select secret_id into v_id from private.pf_secret_links where key=kv.key;
  if found then perform vault.update_secret(v_id,kv.value);
  else v_id=vault.create_secret(kv.value,'pizza_flow_'||lower(kv.key),'Pizza Flow');
  insert into private.pf_secret_links values(kv.key,v_id);end if;
 end loop;
 insert into public.pf_audit(actor,action) values(auth.uid(),'config_update');
end $body$;
create function private.pf_service_config() returns jsonb language sql stable security definer set search_path='' as $body$
 select coalesce(jsonb_object_agg(l.key,d.decrypted_secret),'{}'::jsonb)||jsonb_build_object('settings',(select to_jsonb(c)-'id' from private.pf_config c where id))
 from private.pf_secret_links l join vault.decrypted_secrets d on d.id=l.secret_id
$body$;
create function private.pf_snapshot() returns jsonb language plpgsql stable security definer set search_path='' as $body$
declare r public.pf_role; uid uuid; a jsonb; data jsonb; settings jsonb; provider_status jsonb; models jsonb;
begin
 uid=auth.uid();r=private.role_of();
 if uid is null or r is null or r='print_agent' then raise exception 'Acesso não permitido' using errcode='42501';end if;
 select to_jsonb(p) into a from public.pf_profiles p where id=uid;
 select jsonb_build_object(
 'version',4,
 'users',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'role',p.role,'active',p.active) order by p.name) from public.pf_profiles p where r='admin' or p.id=uid or (r='cash' and p.role='driver' and p.active)),'[]'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'category',p.category,'price',p.price,'cost',case when r='admin' then p.cost else null end,'stock',p.stock,'min',p.min_stock,'active',p.active) order by p.id) from public.pf_products p where r in ('admin','cash','waiter') and (r='admin' or p.active)),'[]'::jsonb),
 'tables',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'orderId',o.id,'items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'qty',i.qty,'price',i.price,'note',i.note,'sent',i.sent_at is not null) order by i.id) from public.pf_items i where i.order_id=o.id and i.cancelled_at is null),'[]'::jsonb)) order by t.id) from public.pf_tables t left join public.pf_orders o on o.table_id=t.id and o.status='open' and o.channel='salon' where t.active and r in ('admin','cash','waiter')),'[]'::jsonb),
 'sales',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'shift',pp.shift_id,'amount',pp.amount,'payments',pp.payments,'channel',case when o.channel='salon' then 'salão' else 'delivery' end,'ref',case when o.channel='salon' then coalesce(t.name,'Mesa') else '#'||o.id end,'driver',case when r='admin' then to_jsonb(o.driver_id) when o.driver_id is not null then 'true'::jsonb else null end,'at',pp.at,'remittedAt',o.remitted_at) order by o.id) from public.pf_orders o left join public.pf_tables t on t.id=o.table_id join lateral(select min(p.shift_id) shift_id,sum(p.amount) amount,jsonb_agg(jsonb_build_object('method',p.method,'value',p.amount) order by p.id) payments,min(p.created_at) at from public.pf_payments p where p.order_id=o.id having count(*)>0) pp on true where r in ('admin','cash') and o.status='paid'),'[]'::jsonb),
 'shift',(select jsonb_build_object('id',sh.id,'initial',sh.initial,'at',sh.opened_at) from public.pf_shifts sh where sh.closed_at is null and r in ('admin','cash')),
 'shifts',coalesce((select jsonb_agg(jsonb_build_object('id',sh.id,'initial',sh.initial,'at',sh.opened_at,'counted',sh.counted,'difference',sh.difference,'closed',sh.closed_at) order by sh.id) from public.pf_shifts sh where sh.closed_at is not null and r in ('admin','cash')),'[]'::jsonb),
 'moves',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'shift',m.shift_id,'kind',m.kind,'value',m.amount,'reason',m.reason,'at',m.created_at) order by m.id) from public.pf_cash_moves m where r in ('admin','cash')),'[]'::jsonb),
 'stockLog',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'product',p.name,'qty',m.delta,'balance',m.balance,'why',m.reason,'at',m.created_at,'actor',u.name) order by m.id) from public.pf_stock_log m join public.pf_products p on p.id=m.product_id join public.pf_profiles u on u.id=m.actor where r='admin'),'[]'::jsonb),
 'jobs',coalesce((select jsonb_agg(jsonb_build_object('id',j.id,'title',j.title,'kind',j.kind,'lines',j.lines,'status',j.status,'at',j.created_at,'detail',j.detail) order by j.id) from public.pf_print_jobs j where r in ('admin','cash')),'[]'::jsonb),
 'deliveries',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'customer',o.customer,'address',o.address,'zone',o.zone,'fee',o.fee,'amount',coalesce((select sum(i.price::bigint*i.qty) from public.pf_items i where i.order_id=o.id and i.cancelled_at is null),0)+o.fee,'status',case when o.status='paid' then 'delivered' else o.status end,'driver',o.driver_id,'method',coalesce((select p.method from public.pf_payments p where p.order_id=o.id order by p.id limit 1),o.requested_method),'received',o.received,'change',o.change_amount,'reason',o.failure_reason,'items',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'name',i.name,'qty',i.qty,'price',i.price,'note',i.note) order by i.id) from public.pf_items i where i.order_id=o.id and i.cancelled_at is null),'[]'::jsonb)) order by o.id) from public.pf_orders o where o.channel='delivery' and (r in ('admin','cash') or (r='driver' and o.driver_id=uid))),'[]'::jsonb),
 'zones',coalesce((select jsonb_agg(jsonb_build_object('name',z.name,'fee',z.fee) order by z.name) from public.pf_zones z where z.active and r in ('admin','cash')),'[]'::jsonb),
 'conversations',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'customer',c.customer,'jid',c.external_id,'message',c.last_message,'paused',c.paused,'at',c.updated_at) order by c.id) from public.pf_conversations c where r='admin'),'[]'::jsonb),
 'audit',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'action',case when x.action='cancel_item' then 'cancel' else x.action end,'actor',u.name,'at',x.created_at,'detail',case when x.action='cancel_item' then x.detail||jsonb_build_object('name',i.name) else x.detail end) order by x.id) from (select * from public.pf_audit where r='admin' and action<>'cancel' order by id desc limit 300) x join public.pf_profiles u on u.id=x.actor left join public.pf_items i on x.action='cancel_item' and i.id=x.entity),'[]'::jsonb),
 'settings',case when r='admin' then (select (to_jsonb(c)-'id')||jsonb_build_object('audio','groq') from private.pf_config c where id) else '{}'::jsonb end
 ) into data;
 if r='admin' then
 select jsonb_build_object('gemini',exists(select 1 from private.pf_secret_links where key='GEMINI_API_KEY'),'nvidia',exists(select 1 from private.pf_secret_links where key='NVIDIA_API_KEY'),'groq',exists(select 1 from private.pf_secret_links where key='GROQ_API_KEY'),'evolution',exists(select 1 from private.pf_secret_links where key='EVOLUTION_API_KEY'),'webhook',exists(select 1 from private.pf_secret_links where key='WEBHOOK_SECRET')) into provider_status;
 else provider_status='{}'::jsonb;end if;
 return jsonb_build_object('state',data,'actor',a,'revision',md5(data::text||provider_status::text),'live',true,'vaultAvailable',r='admin','providers',provider_status,'aiEnabled',coalesce((data->'settings'->>'enabled')::boolean,false));
end $body$;
create function public.pf_snapshot() returns jsonb language sql stable security invoker set search_path='' as $body$ select private.pf_snapshot() $body$;
create function public.pf_config_set(p_values jsonb) returns void language sql security invoker set search_path='' as $body$ select private.pf_config_set(p_values) $body$;
create function public.pf_service_config() returns jsonb language sql stable security invoker set search_path='' as $body$ select private.pf_service_config() $body$;
revoke execute on function private.pf_snapshot(),private.pf_config_set(jsonb),private.pf_service_config() from public,anon,authenticated;
revoke execute on function public.pf_snapshot(),public.pf_config_set(jsonb),public.pf_service_config() from public,anon,authenticated;
grant execute on function private.pf_snapshot(),private.pf_config_set(jsonb),public.pf_snapshot(),public.pf_config_set(jsonb) to authenticated;
grant usage on schema private to service_role;
grant execute on function private.pf_service_config(),public.pf_service_config() to service_role;
-- Direct Data API reads are intentionally replaced by scoped snapshot.
revoke select on public.pf_profiles,public.pf_tables,public.pf_orders,public.pf_items,public.pf_payments,public.pf_shifts,public.pf_cash_moves,public.pf_stock_log,public.pf_zones,public.pf_print_jobs,public.pf_audit,public.pf_conversations,public.pf_message_events from authenticated,anon;
revoke select(id,name,category,price,stock,min_stock,active) on public.pf_products from authenticated,anon;
commit;