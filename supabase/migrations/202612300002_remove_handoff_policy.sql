-- Remove the obsolete human-handoff threshold from persisted AI policy.
-- The runtime no longer exposes or executes human handoff.
begin;
alter table private.pf_config drop constraint if exists pf_ai_policy_valid;
update private.pf_config set ai_policy=ai_policy-'handoff_after' where ai_policy ? 'handoff_after';
alter table private.pf_config alter column ai_policy set default
 '{"semantic":true,"knowledge":true,"recommendations":true,"memory":true,"provider_attempts":3}'::jsonb;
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
commit;
