-- Structured, contextual AI brain inspired by Ienvia Novo.
-- The pack is optional and lives inside the existing admin-managed training JSON.
-- This migration replaces the training CASE arm by stable case-boundary markers, independent of pg_get_functiondef formatting.
begin;
do $migration$
declare
 definition text:=pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
 old_block_live text:=$oldlive$when 'training' then perform private.require_role('admin'); if octet_length((p_payload->'value')::text)>12000 then raise exception 'Treinamento muito grande';end if; update private.pf_config set training=p_payload->'value' where id;$oldlive$;
 old_block_repo text:=$oldrepo$when 'training' then
  perform private.require_role('admin');
  if jsonb_typeof(p_payload->'value') is distinct from 'object' or jsonb_typeof(p_payload->'value'->'about') is distinct from 'string' or length(p_payload->'value'->>'about')>1500 or jsonb_typeof(p_payload->'value'->'faq') is distinct from 'array' then raise exception 'Treinamento inválido';end if;
  if jsonb_array_length(p_payload->'value'->'faq')>20 or octet_length((p_payload->'value')::text)>16000 then raise exception 'Base de treinamento excede o limite';end if;
  if exists(select 1 from jsonb_array_elements(p_payload->'value'->'faq') f where jsonb_typeof(f) is distinct from 'object' or jsonb_typeof(f->'q') is distinct from 'string' or jsonb_typeof(f->'a') is distinct from 'string' or length(trim(f->>'q')) not between 1 and 180 or length(trim(f->>'a')) not between 1 and 600) then raise exception 'Pergunta ou resposta inválida';end if;
  if exists(select 1 from jsonb_array_elements(p_payload->'value'->'faq') f group by lower(trim(f->>'q')) having count(*)>1) then raise exception 'Pergunta duplicada';end if;
  update private.pf_config set training=p_payload->'value' where id and training is not distinct from p_payload->'expected';
  if not found then raise exception 'Treinamento alterado; atualize o painel e revise';end if;
 when 'settings' then$oldrepo$;
 new_block text:=$new$when 'training' then
  perform private.require_role('admin');
  if jsonb_typeof(p_payload->'value') is distinct from 'object'
     or jsonb_typeof(p_payload->'value'->'about') is distinct from 'string'
     or length(p_payload->'value'->>'about')>1500
     or jsonb_typeof(p_payload->'value'->'faq') is distinct from 'array' then
   raise exception 'Treinamento inválido';
  end if;
  if (case when jsonb_typeof(p_payload->'value'->'faq')='array'
          then jsonb_array_length(p_payload->'value'->'faq') else 999 end)>20
     or octet_length((p_payload->'value')::text)>48000 then
   raise exception 'Base de treinamento excede o limite';
  end if;
  if exists(
   select 1 from jsonb_array_elements(
    case when jsonb_typeof(p_payload->'value'->'faq')='array'
         then p_payload->'value'->'faq' else '[]'::jsonb end
   ) f
   where jsonb_typeof(f) is distinct from 'object'
      or jsonb_typeof(f->'q') is distinct from 'string'
      or jsonb_typeof(f->'a') is distinct from 'string'
      or length(trim(f->>'q')) not between 1 and 180
      or length(trim(f->>'a')) not between 1 and 600
  ) then raise exception 'Pergunta ou resposta inválida';end if;
  if exists(
   select 1 from jsonb_array_elements(p_payload->'value'->'faq') f
   group by lower(trim(f->>'q')) having count(*)>1
  ) then raise exception 'Pergunta duplicada';end if;
  if p_payload->'value' ? 'brain_pack' then
   if jsonb_typeof(p_payload->'value'->'brain_pack') is distinct from 'object' then
    raise exception 'Cérebro estruturado inválido';
   end if;
   if jsonb_typeof(p_payload->'value'->'brain_pack'->'business_facts') not in ('object','null')
      and p_payload->'value'->'brain_pack' ? 'business_facts' then
    raise exception 'Fatos do negócio inválidos';
   end if;
   if jsonb_typeof(p_payload->'value'->'brain_pack'->'businessFacts') not in ('object','null')
      and p_payload->'value'->'brain_pack' ? 'businessFacts' then
    raise exception 'Fatos do negócio inválidos';
   end if;
   if exists(
    select 1 from (values
     ('operational_skills',40),('operationalSkills',40),
     ('humanization_skills',40),('humanizationSkills',40),
     ('objections',30),('personas',20),('interlocutorPersonas',20),
     ('reference_responses',80),('referenceResponses',80),
     ('good_bad_pairs',40),('goodBadPairs',40),
     ('approved_messages',50),('approvedMessages',50)
    ) as limits(k,n)
    where p_payload->'value'->'brain_pack' ? limits.k
      and (jsonb_typeof(p_payload->'value'->'brain_pack'->limits.k) is distinct from 'array'
       or (case when jsonb_typeof(p_payload->'value'->'brain_pack'->limits.k)='array'
                then jsonb_array_length(p_payload->'value'->'brain_pack'->limits.k) else 999 end)>limits.n)
   ) then raise exception 'Uma lista do cérebro excede o limite permitido';end if;
   if exists(
    select 1 from (values
     ('operational_skills'),('operationalSkills'),
     ('humanization_skills'),('humanizationSkills'),
     ('objections'),('personas'),('interlocutorPersonas'),
     ('reference_responses'),('referenceResponses'),
     ('good_bad_pairs'),('goodBadPairs'),
     ('approved_messages'),('approvedMessages')
    ) as lists(k),
    lateral jsonb_array_elements(
     case when jsonb_typeof(p_payload->'value'->'brain_pack'->lists.k)='array'
          then p_payload->'value'->'brain_pack'->lists.k else '[]'::jsonb end
    ) item
    where jsonb_typeof(item) is distinct from 'object'
   ) then raise exception 'Os elementos do cérebro precisam ser objetos';end if;
  end if;
  update private.pf_config set training=p_payload->'value' where id and training is not distinct from p_payload->'expected';
  if not found then raise exception 'Treinamento alterado; atualize o painel e revise';end if;
$new$;
training_marker text:='when ''training'' then';
 next_marker text:='when ''aiPolicy'' then';
 settings_marker text:='when ''settings'' then';
 training_start integer;
 next_relative integer;
 next_start integer;
begin
 training_start:=position(lower(training_marker) in lower(definition));
 if training_start=0 then
  raise exception 'Training action not found; migration aborted';
 end if;
 next_relative:=position(lower(next_marker) in lower(substring(definition from training_start+length(training_marker))));
 if next_relative=0 then
  next_relative:=position(lower(settings_marker) in lower(substring(definition from training_start+length(training_marker))));
  if next_relative=0 then
   raise exception 'Next action boundary not found; migration aborted';
  end if;
 end if;
 next_start:=training_start+length(training_marker)+next_relative-1;
 definition:=substring(definition from 1 for training_start-1)
             ||new_block
             ||substring(definition from next_start);
 execute definition;
end
$migration$;
commit;
