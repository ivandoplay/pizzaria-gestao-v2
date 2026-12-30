begin;

-- Replace legacy provider constraints before normalizing old configuration.
alter table private.pf_config drop constraint if exists pf_config_provider_check;
alter table private.pf_config drop constraint if exists pf_config_fallback_check;
update private.pf_config
set provider=case when provider in ('nvidia','kilo','openrouter') then provider else 'nvidia' end,
    fallback=case when fallback in ('nvidia','kilo','openrouter') and fallback<>case when provider in ('nvidia','kilo','openrouter') then provider else 'nvidia' end then fallback else '' end,
    fallback_routes='{}'::jsonb
where id;
alter table private.pf_config add constraint pf_config_provider_check check (provider in ('nvidia','kilo','openrouter'));
alter table private.pf_config add constraint pf_config_fallback_check check (fallback in ('','nvidia','kilo','openrouter'));
alter table private.pf_config alter column provider set default 'nvidia';
alter table private.pf_config alter column fallback set default '';
alter table private.pf_config alter column fallback_routes set default '{}'::jsonb;

-- Extend the encrypted secret allowlist without replacing the function's security contract.
do $migration$
declare
 d text:=pg_get_functiondef('private.pf_config_set(jsonb)'::regprocedure);
 old_keys text:=$old$'EVOLUTION_URL','EVOLUTION_INSTANCE','EVOLUTION_API_KEY','GEMINI_API_KEY','GEMINI_MODEL','NVIDIA_API_KEY','NVIDIA_MODEL','GROQ_API_KEY','GROQ_MODEL','GROQ_AUDIO_MODEL','WEBHOOK_SECRET'$old$;
 new_keys text:=$new$'EVOLUTION_URL','EVOLUTION_INSTANCE','EVOLUTION_API_KEY','GEMINI_API_KEY','GEMINI_MODEL','NVIDIA_API_KEY','NVIDIA_MODEL','KILO_API_KEY','KILO_MODEL','OPENROUTER_API_KEY','OPENROUTER_MODEL','GROQ_API_KEY','GROQ_MODEL','GROQ_AUDIO_MODEL','WEBHOOK_SECRET'$new$;
begin
 if (length(d)-length(replace(d,old_keys,'')))<>length(old_keys) then raise exception 'Unexpected protected config allowlist';end if;
 d:=replace(d,old_keys,new_keys);
 execute d;
end
$migration$;

-- Extend provider status and model metadata while preserving the latest catalog/fulfillment snapshot.
do $migration$
declare
 d text:=pg_get_functiondef('private.pf_snapshot()'::regprocedure);
 old_status text:=$old$'nvidia',exists(select 1 from private.pf_secret_links where key='NVIDIA_API_KEY'),'groq'$old$;
 new_status text:=$new$'nvidia',exists(select 1 from private.pf_secret_links where key='NVIDIA_API_KEY'),'kilo',exists(select 1 from private.pf_secret_links where key='KILO_API_KEY'),'openrouter',exists(select 1 from private.pf_secret_links where key='OPENROUTER_API_KEY'),'groq'$new$;
 old_models text:=$old$('GEMINI_MODEL','NVIDIA_MODEL','GROQ_MODEL','GROQ_AUDIO_MODEL')$old$;
 new_models text:=$new$('GEMINI_MODEL','NVIDIA_MODEL','KILO_MODEL','OPENROUTER_MODEL','GROQ_MODEL','GROQ_AUDIO_MODEL')$new$;
begin
 if (length(d)-length(replace(d,old_status,'')))<>length(old_status) then raise exception 'Unexpected provider status snapshot';end if;
 if (length(d)-length(replace(d,old_models,'')))<>length(old_models) then raise exception 'Unexpected provider model snapshot';end if;
 d:=replace(d,old_status,new_status);
 d:=replace(d,old_models,new_models);
 execute d;
end
$migration$;

-- Patch only the provider validation clauses in the latest pf_action definition.
-- This retains catalog attributes, three fulfillment modes, AI policy controls,
-- and every later authorization/idempotency change already applied by prior migrations.
do $migration$
declare
 d text:=pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
 old_provider text:=$old$if coalesce(p_payload->>'provider','') not in ('gemini','nvidia','groq') or coalesce(p_payload->>'fallback','') not in ('gemini','nvidia','groq') then raise exception 'Provedor inválido';end if;$old$;
 new_provider text:=$new$if coalesce(p_payload->>'provider','') not in ('nvidia','kilo','openrouter') or coalesce(p_payload->>'fallback','') not in ('','nvidia','kilo','openrouter') or (coalesce(p_payload->>'fallback','')<>'' and p_payload->>'fallback'=p_payload->>'provider') then raise exception 'Provedor inválido';end if;$new$;
 old_routes text:=$old$if p_payload?'fallback_routes' and (jsonb_typeof(p_payload->'fallback_routes') is distinct from 'object' or coalesce(p_payload->'fallback_routes'->>'gemini','') not in ('nvidia','groq') or coalesce(p_payload->'fallback_routes'->>'nvidia','') not in ('gemini','groq') or coalesce(p_payload->'fallback_routes'->>'groq','') not in ('gemini','nvidia')) then raise exception 'Contingência inválida';end if;$old$;
 new_routes text:=$new$if p_payload?'fallback_routes' and (jsonb_typeof(p_payload->'fallback_routes') is distinct from 'object' or exists(select 1 from jsonb_each_text(p_payload->'fallback_routes') r where r.key not in ('nvidia','kilo','openrouter') or r.value not in ('','nvidia','kilo','openrouter') or r.key=r.value)) then raise exception 'Contingência inválida';end if;$new$;
begin
 if (length(d)-length(replace(d,old_provider,'')))<>length(old_provider) then raise exception 'Unexpected provider validation';end if;
 if (length(d)-length(replace(d,old_routes,'')))<>length(old_routes) then raise exception 'Unexpected fallback validation';end if;
 d:=replace(d,old_provider,new_provider);
 d:=replace(d,old_routes,new_routes);
 execute d;
end
$migration$;

-- Preserve the hardened explicit-confirmation grammar after the autonomous recovery migration.
do $migration$
declare
 d text:=pg_get_functiondef('private.pf_service_event(text,jsonb)'::regprocedure);
 old_guard text:=$old$or lower(regexp_replace(trim(c.last_message),'[.! ]+$','','g')) !~ '^(sim|pode sim|sim pode|sim, pode|sim pode confirmar|sim, pode confirmar|confirmo|confirmar|pode confirmar|pode fechar|isso mesmo|correto|fechado|confirmado|pode fazer|pode mandar|pode finalizar|pode ser)$'$old$;
 new_guard text:=$new$or translate(lower(regexp_replace(trim(c.last_message),'[.! ]+$','','g')),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc') !~ '^((sim|si{2,4}m{1,3}|sim{2,4}|pode sim|sim pode|sim, pode|sim pode confirmar|sim, pode confirmar|confirmo|confirmar|comfirmar|quero confirmar|quero confirmar o pedido|confirmar pedido|pode confirmar|pode fechar|pode finalizar|pode seguir|isso mesmo|correto|fechado|confirmado|pode fazer|pode mandar|pode ser)|((sim[, ]+)?(esta tudo certo|ta tudo certo|tudo certo|esta correto|ta correto|esta tudo correto|tudo correto|esta tudo certinho|ta tudo certinho|tudo certinho)([, ]+(pode confirmar|pode fechar))?))$'$new$;
begin
 if (length(d)-length(replace(d,old_guard,'')))<>length(old_guard) then raise exception 'Unexpected explicit-confirmation guard';end if;
 d:=replace(d,old_guard,new_guard);
 execute d;
end
$migration$;
commit;
