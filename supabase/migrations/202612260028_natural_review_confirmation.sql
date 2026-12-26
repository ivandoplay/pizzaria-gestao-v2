-- Keep the commercial database authorization aligned with the explicit natural
-- confirmations accepted in cart.js. Do not relax any other commit condition.
-- This migration does not confirm an order or modify customer data.
do $migration$
declare
 definition text := pg_get_functiondef('private.pf_service_event(text,jsonb)'::regprocedure);
 old_guard text := $old$lower(regexp_replace(trim(c.last_message),'[.! ]+$','','g')) !~ '^(sim|pode sim|sim pode|sim, pode|sim pode confirmar|sim, pode confirmar|confirmo|confirmar|pode confirmar|pode fechar|isso mesmo|correto|fechado|confirmado|pode fazer|pode mandar|pode finalizar|pode ser)$'$old$;
 new_guard text := $new$translate(lower(regexp_replace(trim(c.last_message),'[.! ]+$','','g')),'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc') !~ '^((sim|pode sim|sim pode|sim, pode|sim pode confirmar|sim, pode confirmar|confirmo|confirmar|pode confirmar|pode fechar|isso mesmo|correto|fechado|confirmado|pode fazer|pode mandar|pode finalizar|pode ser)|((sim[, ]+)?(esta tudo certo|ta tudo certo|tudo certo|esta correto|ta correto|esta tudo correto|tudo correto|esta certinho|ta certinho|esta tudo certinho|ta tudo certinho|tudo certinho)([, ]+(pode confirmar|pode fechar))?))$'$new$;
begin
 if (length(definition)-length(replace(definition,old_guard,'')))<>length(old_guard) then
   raise exception 'Unexpected confirmation guard; review migration manually';
 end if;
 execute replace(definition,old_guard,new_guard);
end;
$migration$;
