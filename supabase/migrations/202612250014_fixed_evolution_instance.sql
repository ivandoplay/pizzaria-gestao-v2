CREATE OR REPLACE FUNCTION private.pf_config_set(p_values jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare kv record; v_id uuid;
begin
 perform private.require_role('admin');
 if jsonb_typeof(p_values) is distinct from 'object' or octet_length(p_values::text)>25000 then raise exception 'Configuração inválida';end if;
 for kv in select key,value from jsonb_each_text(p_values) loop
  if kv.key not in ('EVOLUTION_URL','EVOLUTION_INSTANCE','EVOLUTION_API_KEY','GEMINI_API_KEY','GEMINI_MODEL','NVIDIA_API_KEY','NVIDIA_MODEL','GROQ_API_KEY','GROQ_MODEL','GROQ_AUDIO_MODEL','WEBHOOK_SECRET') or length(kv.value)>2048 then raise exception 'Configuração inválida';end if;
  if nullif(trim(kv.value),'') is null then continue;end if;
  if kv.key='EVOLUTION_INSTANCE' and kv.value<>'pizzaflow' then raise exception 'Somente a instância pizzaflow é permitida';end if;
  if kv.key='EVOLUTION_URL' and kv.value !~ '^https://[A-Za-z0-9][A-Za-z0-9.-]*[A-Za-z0-9](:[0-9]{1,5})?(/[A-Za-z0-9/_-]*)?$' then raise exception 'Use uma URL HTTPS válida';end if;
  if kv.key='WEBHOOK_SECRET' and length(kv.value)<32 then raise exception 'Use um segredo de webhook com pelo menos 32 caracteres';end if;
  select secret_id into v_id from private.pf_secret_links where key=kv.key;
  if found then perform vault.update_secret(v_id,kv.value);
  else v_id=vault.create_secret(kv.value,'pizza_flow_'||lower(kv.key),'Pizza Flow');
  insert into private.pf_secret_links values(kv.key,v_id);end if;
 end loop;
 update private.pf_config set enabled=false where id;
 insert into public.pf_audit(actor,action) values(auth.uid(),'config_update');
end $function$
;
CREATE OR REPLACE FUNCTION private.pf_enable(p_enabled boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare conf jsonb; provider text; fallback text;
begin
 perform private.require_role('admin');
 if p_enabled is null then raise exception 'Configuração inválida';end if;
 if p_enabled then
  if (select hours='{}'::jsonb from private.pf_config where id) then raise exception 'Configure os horários de atendimento antes de ativar';end if;
  conf=private.pf_service_config();if coalesce(conf->>'EVOLUTION_INSTANCE','')<>'pizzaflow' then raise exception 'Conecte a instância pizzaflow';end if;provider=conf->'settings'->>'provider';fallback=conf->'settings'->>'fallback';
  if coalesce(conf->>'EVOLUTION_URL','')='' or coalesce(conf->>'EVOLUTION_INSTANCE','')='' or coalesce(conf->>'EVOLUTION_API_KEY','')='' or length(coalesce(conf->>'WEBHOOK_SECRET',''))<32 or coalesce(conf->>'GROQ_API_KEY','')='' then raise exception 'Configure Evolution, Groq e segredo do webhook';end if;
  if coalesce(conf->>(upper(provider)||'_API_KEY'),'')='' or coalesce(nullif(conf->'settings'->>'model',''),conf->>(upper(provider)||'_MODEL'),'')='' then raise exception 'Configure chave e modelo principal';end if;
  if fallback<>provider and (coalesce(conf->>(upper(fallback)||'_API_KEY'),'')='' or coalesce(conf->>(upper(fallback)||'_MODEL'),'')='') then raise exception 'Configure chave e modelo de reserva ou selecione o mesmo provedor';end if;
 end if;
 update private.pf_config set enabled=p_enabled where id;
 insert into public.pf_audit(actor,action,detail) values(auth.uid(),'ai_toggle',jsonb_build_object('enabled',p_enabled));
end $function$
;
