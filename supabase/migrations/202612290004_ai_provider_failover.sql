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
  d := replace(d, old_text, $new$select jsonb_build_object('nvidia',exists(select 1 from private.pf_secret_links where key='NVIDIA_API_KEY'),'openrouter',exists(select 1 from private.pf_secret_links where key='OPENROUTER_API_KEY'),'kilo',exists(select 1 from private.pf_secret_links where key='KILO_API_KEY'),'groq',exists(select 1 from private.pf_secret_links where key='GROQ_API_KEY'),'evolution',exists(select 1 from private.pf_secret_links where key='EVOLUTION_API_KEY'),'webhook',exists(select 1 from private.pf_secret_links where key='WEBHOOK_SECRET')) into provider_status;$new$);

  -- The deployed snapshot already returns the models projection. Replace its
  -- legacy provider list instead of inserting a second projection or rewriting
  -- a return clause that is not present in the current database definition.
  old_text := $old$if r='admin' then select coalesce(jsonb_object_agg(case l.key when 'GROQ_AUDIO_MODEL' then 'audio' else lower(replace(l.key,'_MODEL','')) end,d.decrypted_secret),'{}'::jsonb) into models from private.pf_secret_links l join vault.decrypted_secrets d on d.id=l.secret_id where l.key in ('GEMINI_MODEL','NVIDIA_MODEL','GROQ_MODEL','GROQ_AUDIO_MODEL');else models='{}'::jsonb;end if;$old$;
  if (length(d)-length(replace(d,old_text,''))) <> length(old_text) then
    raise exception 'Unexpected pf_snapshot model projection; migration aborted';
  end if;
  d := replace(d, old_text, $new$if r='admin' then select coalesce(jsonb_object_agg(case l.key when 'GROQ_AUDIO_MODEL' then 'audio' else lower(replace(l.key,'_MODEL','')) end,d.decrypted_secret),'{}'::jsonb) into models from private.pf_secret_links l join vault.decrypted_secrets d on d.id=l.secret_id where l.key in ('NVIDIA_MODEL','OPENROUTER_MODEL','KILO_MODEL','GROQ_AUDIO_MODEL');else models='{}'::jsonb;end if;$new$);

  execute d;
end
$migration$;

commit;
