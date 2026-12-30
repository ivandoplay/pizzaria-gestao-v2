-- A table represents on-premises consumption. A residential delivery must never
-- be silently converted into a dine-in tab, even if the customer later arrives.
-- Pickup and dine-in WhatsApp orders may be attached to a table; delivery orders
-- must remain delivery orders and retain their delivery fee/address semantics.
begin;

do $migration$
declare
  d text;
  needle text := 'and fulfillment in (''delivery'',''pickup'',''dine_in'')';
  replacement text := 'and fulfillment in (''pickup'',''dine_in'')';
begin
  d := pg_get_functiondef('private.pf_action(text,jsonb,uuid)'::regprocedure);
  if strpos(d, needle) = 0 then
    raise exception 'Could not locate WhatsApp table attachment fulfillment allowlist';
  end if;
  d := replace(d, needle, replacement);
  execute d;
end
$migration$;

commit;
