-- Align persisted AI configuration with the autonomous multi-provider runtime.
-- The preceding migrations already install the current provider guard,
-- autonomous conversation recovery and queue behavior. Do not re-patch those
-- functions here: doing so would target obsolete function bodies and queue_v1.
begin;
alter table private.pf_config drop constraint if exists pf_ai_policy_valid;
update private.pf_config set ai_policy=ai_policy-'handoff_after' where ai_policy ? 'handoff_after';
alter table private.pf_config alter column ai_policy set default
 '{"semantic":true,"knowledge":true,"recommendations":true,"memory":false,"provider_attempts":3}'::jsonb;
alter table private.pf_config add constraint pf_ai_policy_valid check (
 jsonb_typeof(ai_policy)='object'
 and ai_policy ?& array['semantic','knowledge','recommendations','memory','provider_attempts']
 and (ai_policy - array['semantic','knowledge','recommendations','memory','provider_attempts'])='{}'::jsonb
 and jsonb_typeof(ai_policy->'semantic')='boolean'
 and jsonb_typeof(ai_policy->'knowledge')='boolean'
 and jsonb_typeof(ai_policy->'recommendations')='boolean'
 and jsonb_typeof(ai_policy->'memory')='boolean'
 and ai_policy->'provider_attempts' in ('1'::jsonb,'2'::jsonb,'3'::jsonb)
 and ai_policy_version>=1
);

alter table private.pf_config drop constraint if exists pf_config_provider_check;
alter table private.pf_config drop constraint if exists pf_config_fallback_check;
update private.pf_config set
 provider=case when provider in ('nvidia','kilo','openrouter') then provider else 'nvidia' end,
 fallback=case when provider='nvidia' then 'kilo' when provider='kilo' then 'nvidia' else 'nvidia' end,
 fallback_routes='{}'::jsonb
where id;
alter table private.pf_config add constraint pf_config_provider_check check (provider in ('nvidia','kilo','openrouter'));
alter table private.pf_config add constraint pf_config_fallback_check check (fallback in ('','nvidia','kilo','openrouter') and (fallback='' or fallback<>provider));
alter table private.pf_config alter column provider set default 'nvidia';
alter table private.pf_config alter column fallback set default '';
alter table private.pf_config alter column fallback_routes set default '{}'::jsonb;
commit;
