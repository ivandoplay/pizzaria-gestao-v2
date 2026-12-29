-- Configurable primary + secondary AI providers (NVIDIA, OpenRouter, Kilo).
-- This migration is committed to the development branch only; production application is separate.
begin;

alter table private.pf_config drop constraint if exists pf_config_provider_check;
alter table private.pf_config add constraint pf_config_provider_check
  check (provider in ('nvidia','openrouter','kilo'));
alter table private.pf_config alter column provider set default 'nvidia';

alter table private.pf_config drop constraint if exists pf_config_fallback_check;
alter table private.pf_config add constraint pf_config_fallback_check
  check (fallback in ('none','nvidia','openrouter','kilo'));
alter table private.pf_config alter column fallback set default 'none';

do $migration$
declare
  d text;
  old_text text;
begin
  -- Permit the two additional provider credentials/models in Vault.
  d := pg_get_functiondef('private.pf_config_set(jsonb)'::regprocedure);
  old_text := $old$if kv.key not in ('EVOLUTION_URL','EVOLUTION_INSTANCE','EVOLUTION_API_KEY','GEMINI_API_KEY','GEMINI_MODEL','NVIDIA_API_KEY','NVIDIA_MODEL','GROQ_API_KEY','GROQ_MODEL','GROQ_AUDIO_MODEL','WEBHOOK_SECRET') or length(kv.value)>2048 then raise exception 'Configuração inválida';end if;$old$;
  if (length(d)-length(replace(d,old_text,''))) <> length(old_text) then
    raise exception 'Unexpected pf_config_set allowlist; migration aborted';
  end if;
  d := replace(d, old_text, $new$if kv.key not in ('EVOLUTION_URL','EVOLUTION_INSTANCE','EVOLUTION_API_KEY','GEMINI_API_KEY','GEMINI_MODEL','NVIDIA_API_KEY','NVIDIA_MODEL','OPENROUTER_API_KEY','OPENROUTER_MODEL','KILO_API_KEY','KILO_MODEL','GROQ_API_KEY','GROQ_MODEL','GROQ_AUDIO_MODEL','WEBHOOK_SECRET') or length(kv.value)>2048 then raise exception 'Configuração inválida';end if;$new$);
  execute d;

  -- Extend the admin settings validation without rewriting the large action function.
  d := pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
  old_text := $old$if coalesce(p_payload->>'provider','') not in ('gemini','nvidia','groq') or coalesce(p_payload->>'fallback','') not in ('gemini','nvidia','groq') then raise exception 'Provedor inválido';end if;$old$;
  if (length(d)-length(replace(d,old_text,''))) <> length(old_text) then
    raise exception 'Unexpected pf_action provider validation; migration aborted';
  end if;
  d := replace(d, old_text, $new$if coalesce(p_payload->>'provider','') not in ('nvidia','openrouter','kilo') or coalesce(p_payload->>'fallback','') not in ('none','nvidia','openrouter','kilo') then raise exception 'Provedor inválido';end if;$new$);
  execute d;

  -- Expose only provider availability and model IDs in the admin snapshot; never API keys.
  d := pg_get_functiondef('private.pf_snapshot()'::regprocedure);
  old_text := $old$select jsonb_build_object('gemini',exists(select 1 from private.pf_secret_links where key='GEMINI_API_KEY'),'nvidia',exists(select 1 from private.pf_secret_links where key='NVIDIA_API_KEY'),'groq',exists(select 1 from private.pf_secret_links where key='GROQ_API_KEY'),'evolution',exists(select 1 from private.pf_secret_links where key='EVOLUTION_API_KEY'),'webhook',exists(select 1 from private.pf_secret_links where key='WEBHOOK_SECRET')) into provider_status;$old$;
  if (length(d)-length(replace(d,old_text,''))) <> length(old_text) then
    raise exception 'Unexpected pf_snapshot provider status block; migration aborted';
  end if;
  d := replace(d, old_text, $new$select jsonb_build_object('nvidia',exists(select 1 from private.pf_secret_links where key='NVIDIA_API_KEY'),'openrouter',exists(select 1 from private.pf_secret_links where key='OPENROUTER_API_KEY'),'kilo',exists(select 1 from private.pf_secret_links where key='KILO_API_KEY'),'evolution',exists(select 1 from private.pf_secret_links where key='EVOLUTION_API_KEY'),'webhook',exists(select 1 from private.pf_secret_links where key='WEBHOOK_SECRET')) into provider_status;$new$);

  old_text := $old$return jsonb_build_object('state',data,'actor',a,'revision',md5(data::text||provider_status::text),'live',true,'vaultAvailable',r='admin','providers',provider_status,'aiEnabled',coalesce((data->'settings'->>'enabled')::boolean,false));$old$;
  if (length(d)-length(replace(d,old_text,''))) <> length(old_text) then
    raise exception 'Unexpected pf_snapshot return block; migration aborted';
  end if;
  d := replace(d, old_text, $new$return jsonb_build_object('state',data,'actor',a,'revision',md5(data::text||provider_status::text||coalesce(models::text,'')),'live',true,'vaultAvailable',r='admin','providers',provider_status,'models',models,'aiEnabled',coalesce((data->'settings'->>'enabled')::boolean,false));$new$);

  old_text := $old$if r='admin' then
 select jsonb_build_object('nvidia',(select d.decrypted_secret from private.pf_secret_links l join vault.decrypted_secrets d on d.id=l.secret_id where l.key='NVIDIA_MODEL'),'openrouter',(select d.decrypted_secret from private.pf_secret_links l join vault.decrypted_secrets d on d.id=l.secret_id where l.key='OPENROUTER_MODEL'),'kilo',(select d.decrypted_secret from private.pf_secret_links l join vault.decrypted_secrets d on d.id=l.secret_id where l.key='KILO_MODEL'),'audio',(select d.decrypted_secret from private.pf_secret_links l join vault.decrypted_secrets d on d.id=l.secret_id where l.key='GROQ_AUDIO_MODEL')) into models;
 else models='{}'::jsonb;end if;
 return jsonb_build_object('state',data;$old$;
  -- Insert the safe model-name projection immediately before the return.
  if position('return jsonb_build_object(''state'',data' in d)=0 then
    raise exception 'Unexpected pf_snapshot return anchor; migration aborted';
  end if;
  d := replace(d, 'return jsonb_build_object(''state'',data', $insert$if r='admin' then
 select jsonb_strip_nulls(jsonb_build_object('nvidia',(select d.decrypted_secret from private.pf_secret_links l join vault.decrypted_secrets d on d.id=l.secret_id where l.key='NVIDIA_MODEL'),'openrouter',(select d.decrypted_secret from private.pf_secret_links l join vault.decrypted_secrets d on d.id=l.secret_id where l.key='OPENROUTER_MODEL'),'kilo',(select d.decrypted_secret from private.pf_secret_links l join vault.decrypted_secrets d on d.id=l.secret_id where l.key='KILO_MODEL'),'audio',(select d.decrypted_secret from private.pf_secret_links l join vault.decrypted_secrets d on d.id=l.secret_id where l.key='GROQ_AUDIO_MODEL'))) into models;
 else models='{}'::jsonb;end if;
 return jsonb_build_object('state',data$insert$);
  execute d;
end
$migration$;

commit;
