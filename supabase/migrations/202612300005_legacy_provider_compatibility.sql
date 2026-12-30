-- Keep the currently published admin panel compatible while the newer
-- provider UI is still on the development branch. Both legacy and new provider
-- identifiers remain accepted by the database; the active webhook version
-- continues to determine which providers it can actually execute.
begin;

alter table private.pf_config drop constraint if exists pf_config_provider_check;
alter table private.pf_config add constraint pf_config_provider_check
  check (provider in ('gemini','nvidia','groq','openrouter','kilo'));

alter table private.pf_config drop constraint if exists pf_config_fallback_check;
alter table private.pf_config add constraint pf_config_fallback_check
  check (fallback in ('none','gemini','nvidia','groq','openrouter','kilo'));

do $compat$
declare
  d text;
  old_text text;
begin
  d := pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
  old_text := $old$if coalesce(p_payload->>'provider','') not in ('nvidia','openrouter','kilo') or coalesce(p_payload->>'fallback','') not in ('none','nvidia','openrouter','kilo') then raise exception 'Provedor inválido';end if;$old$;
  if (length(d)-length(replace(d,old_text,''))) <> length(old_text) then
    raise exception 'Unexpected provider validation; compatibility migration aborted';
  end if;
  d := replace(d,old_text,$new$if coalesce(p_payload->>'provider','') not in ('gemini','nvidia','groq','openrouter','kilo') or coalesce(p_payload->>'fallback','') not in ('none','gemini','nvidia','groq','openrouter','kilo') then raise exception 'Provedor inválido';end if;$new$);
  execute d;

  d := pg_get_functiondef('private.pf_snapshot()'::regprocedure);
  old_text := $old$select jsonb_build_object('nvidia',exists(select 1 from private.pf_secret_links where key='NVIDIA_API_KEY'),'openrouter',exists(select 1 from private.pf_secret_links where key='OPENROUTER_API_KEY'),'kilo',exists(select 1 from private.pf_secret_links where key='KILO_API_KEY'),'groq',exists(select 1 from private.pf_secret_links where key='GROQ_API_KEY'),'evolution',exists(select 1 from private.pf_secret_links where key='EVOLUTION_API_KEY'),'webhook',exists(select 1 from private.pf_secret_links where key='WEBHOOK_SECRET')) into provider_status;$old$;
  if (length(d)-length(replace(d,old_text,''))) <> length(old_text) then
    raise exception 'Unexpected provider status projection; compatibility migration aborted';
  end if;
  d := replace(d,old_text,$new$select jsonb_build_object('gemini',exists(select 1 from private.pf_secret_links where key='GEMINI_API_KEY'),'nvidia',exists(select 1 from private.pf_secret_links where key='NVIDIA_API_KEY'),'groq',exists(select 1 from private.pf_secret_links where key='GROQ_API_KEY'),'openrouter',exists(select 1 from private.pf_secret_links where key='OPENROUTER_API_KEY'),'kilo',exists(select 1 from private.pf_secret_links where key='KILO_API_KEY'),'evolution',exists(select 1 from private.pf_secret_links where key='EVOLUTION_API_KEY'),'webhook',exists(select 1 from private.pf_secret_links where key='WEBHOOK_SECRET')) into provider_status;$new$);

  old_text := $old$where l.key in ('NVIDIA_MODEL','OPENROUTER_MODEL','KILO_MODEL','GROQ_AUDIO_MODEL');$old$;
  if (length(d)-length(replace(d,old_text,''))) <> length(old_text) then
    raise exception 'Unexpected model projection; compatibility migration aborted';
  end if;
  d := replace(d,old_text,$new$where l.key in ('GEMINI_MODEL','NVIDIA_MODEL','GROQ_MODEL','OPENROUTER_MODEL','KILO_MODEL','GROQ_AUDIO_MODEL');$new$);
  execute d;
end
$compat$;

commit;
