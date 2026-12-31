-- Keep the training editor's optimistic concurrency token authoritative.
-- The initial structured-brain migration may run against either the legacy live
-- function or the clean migration-chain function; this follow-up converges both.
begin;
do $migration$
declare
 d text:=pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
 old_update text:=$old$update private.pf_config set training=p_payload->'value' where id;$old$;
 new_update text:=$new$update private.pf_config set training=p_payload->'value' where id and training is not distinct from p_payload->'expected';
  if not found then raise exception 'Treinamento alterado; atualize o painel e revise';end if;$new$;
begin
 if position(new_update in d)>0 then
  null;
 elsif position(old_update in d)>0 then
  d:=replace(d,old_update,new_update);
  execute d;
 else
  raise exception 'Training concurrency guard drift';
 end if;
end
$migration$;
commit;
