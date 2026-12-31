-- Structured, contextual AI brain inspired by Ienvia Novo.
-- The pack is optional and lives inside the existing admin-managed training JSON.
begin;
do $migration$
declare
 definition text:=pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
 old_block text:=$old$ when 'training' then
  perform private.require_role('admin');
  if jsonb_typeof(p_payload->'value') is distinct from 'object' or jsonb_typeof(p_payload->'value'->'about') is distinct from 'string' or length(p_payload->'value'->>'about')>1500 or jsonb_typeof(p_payload->'value'->'faq') is distinct from 'array' then raise exception 'Treinamento inválido';end if;
  if jsonb_array_length(p_payload->'value'->'faq')>20 or octet_length((p_payload->'value')::text)>16000 then raise exception 'Base de treinamento excede o limite';end if;
  if exists(select 1 from jsonb_array_elements(p_payload->'value'->'faq') f where jsonb_typeof(f) is distinct from 'object' or jsonb_typeof(f->'q') is distinct from 'string' or jsonb_typeof(f->'a') is distinct from 'string' or length(trim(f->>'q')) not between 1 and 180 or length(trim(f->>'a')) not between 1 and 600) then raise exception 'Pergunta ou resposta inválida';end if;
  if exists(select 1 from jsonb_array_elements(p_payload->'value'->'faq') f group by lower(trim(f->>'q')) having count(*)>1) then raise exception 'Pergunta duplicada';end if;
  update private.pf_config set training=p_payload->'value' where id and training is not distinct from p_payload->'expected';
  if not found then raise exception 'Treinamento alterado; atualize o painel e revise';end if;
$old$;
 new_block text:=$new$ when 'training' then
  perform private.require_role('admin');
  if jsonb_typeof(p_payload->'value') is distinct from 'object'
     or jsonb_typeof(p_payload->'value'->'about') is distinct from 'string'
     or length(p_payload->'value'->>'about')>1500
     or jsonb_typeof(p_payload->'value'->'faq') is distinct from 'array' then raise exception 'Treinamento inválido';end if;
  if jsonb_array_length(p_payload->'value'->'faq')>20 or octet_length((p_payload->'value')::text)>48000 then raise exception 'Base de treinamento excede o limite';end if;
  if exists(select 1 from jsonb_array_elements(p_payload->'value'->'faq') f where jsonb_typeof(f) is distinct from 'object' or jsonb_typeof(f->'q') is distinct from 'string' or jsonb_typeof(f->'a') is distinct from 'string' or length(trim(f->>'q')) not between 1 and 180 or length(trim(f->>'a')) not between 1 and 600) then raise exception 'Pergunta ou resposta inválida';end if;
  if exists(select 1 from jsonb_array_elements(p_payload->'value'->'faq') f group by lower(trim(f->>'q')) having count(*)>1) then raise exception 'Pergunta duplicada';end if;
  if p_payload->'value' ? 'brain_pack' then
   if jsonb_typeof(p_payload->'value'->'brain_pack') is distinct from 'object' then raise exception 'Cérebro estruturado inválido';end if;
   if length(coalesce(p_payload->'value'->'brain_pack'->>'playbook',''))>6000 or length(coalesce(p_payload->'value'->'brain_pack'->>'canonical_rules',''))>6000 then raise exception 'Playbook ou regras canônicas excedem o limite';end if;
   if p_payload->'value'->'brain_pack' ? 'business_facts' and jsonb_typeof(p_payload->'value'->'brain_pack'->'business_facts') is distinct from 'object' then raise exception 'Fatos do negócio inválidos';end if;
   if exists(select 1 from (values
    ('operational_skills',40),('humanization_skills',40),('objections',30),('personas',20),
    ('reference_responses',80),('good_bad_pairs',40),('approved_messages',50)
   ) as limits(k,n) where p_payload->'value'->'brain_pack' ? limits.k
    and (jsonb_typeof(p_payload->'value'->'brain_pack'->limits.k) is distinct from 'array'
     or (case when jsonb_typeof(p_payload->'value'->'brain_pack'->limits.k)='array' then jsonb_array_length(p_payload->'value'->'brain_pack'->limits.k) else 0 end)>limits.n)) then raise exception 'Uma lista do cérebro excede o limite permitido';end if;
   if exists(select 1 from (values
    ('operational_skills'),('humanization_skills'),('objections'),('personas'),
    ('reference_responses'),('good_bad_pairs'),('approved_messages')
   ) as lists(k), lateral jsonb_array_elements(case when jsonb_typeof(p_payload->'value'->'brain_pack'->lists.k)='array' then p_payload->'value'->'brain_pack'->lists.k else '[]'::jsonb end) item
    where jsonb_typeof(item) is distinct from 'object') then raise exception 'Os elementos do cérebro precisam ser objetos';end if;
  end if;
  update private.pf_config set training=p_payload->'value' where id and training is not distinct from p_payload->'expected';
  if not found then raise exception 'Treinamento alterado; atualize o painel e revise';end if;
$new$;
begin
 if position(old_block in definition)=0 then raise exception 'Training action guard drift; migration aborted';end if;
 definition:=replace(definition,old_block,new_block);
 execute definition;
end
$migration$;
commit;
