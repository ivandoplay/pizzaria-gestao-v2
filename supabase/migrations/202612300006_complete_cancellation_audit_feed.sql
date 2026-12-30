-- Keep every cancellation available to financial/operational reports.
-- The general audit feed remains bounded to its 300 newest non-cancellation events.
begin;

do $migration$
declare
  d text;
  old_text text;
begin
  d := pg_get_functiondef('private.pf_snapshot()'::regprocedure);
  old_text := $old$'audit',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'action',case when x.action='cancel_item' then 'cancel' else x.action end,'actor',u.name,'at',x.created_at,'detail',case when x.action='cancel_item' then x.detail||jsonb_build_object('name',i.name) else x.detail end) order by x.id) from (select * from public.pf_audit where r='admin' and action<>'cancel' order by id desc limit 300) x join public.pf_profiles u on u.id=x.actor left join public.pf_items i on x.action='cancel_item' and i.id=x.entity),'[]'::jsonb),$old$;

  if (length(d)-length(replace(d,old_text,''))) <> length(old_text) then
    raise exception 'Unexpected audit projection; cancellation completeness migration aborted';
  end if;

  d := replace(d,old_text,$new$'audit',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'action',case when x.action='cancel_item' then 'cancel' else x.action end,'actor',u.name,'at',x.created_at,'detail',case when x.action='cancel_item' then x.detail||jsonb_build_object('name',i.name) else x.detail end) order by x.id) from (
    select * from public.pf_audit
     where r='admin'
       and action in ('cancel','cancel_item','cancel_salon_order','cancelSalonOrder','cancelDelivery','cancel_delivery')
    union all
    select * from (
      select * from public.pf_audit
       where r='admin'
         and action not in ('cancel','cancel_item','cancel_salon_order','cancelSalonOrder','cancelDelivery','cancel_delivery')
       order by id desc
       limit 300
    ) recent
  ) x join public.pf_profiles u on u.id=x.actor left join public.pf_items i on x.action='cancel_item' and i.id=x.entity),'[]'::jsonb),$new$);

  execute d;
end
$migration$;

commit;
