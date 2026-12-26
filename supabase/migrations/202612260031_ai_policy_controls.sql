-- Explicit, validated operational controls. Existing behavior is the default.
begin;
alter table private.pf_config add column ai_policy jsonb not null default '{"semantic":true,"knowledge":true,"recommendations":true,"memory":true,"handoff_after":3,"provider_attempts":3}'::jsonb;
alter table private.pf_config add column ai_policy_version integer not null default 1;
alter table private.pf_config add constraint pf_ai_policy_valid check (
 jsonb_typeof(ai_policy)='object'
 and ai_policy ?& array['semantic','knowledge','recommendations','memory','handoff_after','provider_attempts']
 and (ai_policy - array['semantic','knowledge','recommendations','memory','handoff_after','provider_attempts'])='{}'::jsonb
 and jsonb_typeof(ai_policy->'semantic')='boolean'
 and jsonb_typeof(ai_policy->'knowledge')='boolean'
 and jsonb_typeof(ai_policy->'recommendations')='boolean'
 and jsonb_typeof(ai_policy->'memory')='boolean'
 and ai_policy->'handoff_after' in ('1'::jsonb,'2'::jsonb,'3'::jsonb)
 and ai_policy->'provider_attempts' in ('1'::jsonb,'2'::jsonb,'3'::jsonb)
 and ai_policy_version>=1
);
do $migration$
declare d text:=pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
 anchor text:=$a$ when 'settings' then$a$;
begin
 if (length(d)-length(replace(d,anchor,'')))<>length(anchor) then raise exception 'Unexpected settings anchor'; end if;
 d:=replace(d,anchor,$new$ when 'aiPolicy' then
  perform private.require_role('admin');
  if jsonb_typeof(p_payload->'value') is distinct from 'object' or jsonb_typeof(p_payload->'version') is distinct from 'number' or coalesce(p_payload->>'version','') !~ '^[1-9][0-9]{0,8}$' then raise exception 'Política inválida'; end if;
  update private.pf_config set ai_policy=p_payload->'value',ai_policy_version=ai_policy_version+1 where id and ai_policy_version=(p_payload->>'version')::integer;
  if not found then raise exception 'Política alterada em outro dispositivo. Atualize e revise.';end if;
 when 'aiMode' then
  perform private.require_role('admin');
  if jsonb_typeof(p_payload->'test_mode') is distinct from 'boolean' or jsonb_typeof(p_payload->'expected') is distinct from 'boolean' then raise exception 'Modo inválido'; end if;
  if (p_payload->>'test_mode')::boolean=false and p_payload->>'confirm' is distinct from 'ATIVAR PRODUÇÃO' then raise exception 'Confirme a mudança para produção';end if;
  update private.pf_config set test_mode=(p_payload->>'test_mode')::boolean,enabled=false where id and test_mode=(p_payload->>'expected')::boolean and not enabled;
  if not found then raise exception 'Desligue a IA e atualize o painel antes de mudar o ambiente';end if;
 when 'settings' then$new$);
 execute d;
end $migration$;
commit;
