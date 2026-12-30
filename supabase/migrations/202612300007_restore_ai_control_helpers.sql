-- Restore the helpers referenced by the existing admin action router.
-- These operations are only reachable through pf_action, which authenticates
-- the current user and records the request/audit event in the same transaction.

create or replace function private.pf_toggle_ai(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform private.require_role('admin');
  if p_enabled is null then
    raise exception 'Estado da IA inválido';
  end if;

  update private.pf_config
     set enabled = p_enabled
   where id = true;

  if not found then
    raise exception 'Configuração da IA indisponível';
  end if;
end
$function$;

create or replace function private.pf_toggle_thread(p_conversation_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  was_paused boolean;
  v_busy_event text;
  v_busy_until timestamptz;
  v_pause_hours integer;
begin
  perform private.require_role('admin');
  if p_conversation_id is null or p_conversation_id <= 0 then
    raise exception 'Conversa inválida';
  end if;

  -- Serialize against webhook processing and other administrative actions.
  perform pg_advisory_xact_lock(6042501);

  select paused
    into was_paused
    from public.pf_conversations
   where id = p_conversation_id
   for update;

  if not found then
    raise exception 'Conversa inválida';
  end if;

  insert into private.pf_threads(conversation_id)
  values (p_conversation_id)
  on conflict (conversation_id) do nothing;

  select t.busy_event, t.busy_until
    into v_busy_event, v_busy_until
    from private.pf_threads t
   where t.conversation_id = p_conversation_id
   for update;

  if v_busy_event is not null and v_busy_until > now() then
    raise exception 'Aguarde o processamento da mensagem antes de alterar a conversa';
  end if;

  select coalesce(human_pause_hours, 12)
    into v_pause_hours
    from private.pf_config
   where id = true;

  if was_paused then
    update public.pf_conversations
       set paused = false, updated_at = now()
     where id = p_conversation_id;

    update private.pf_threads
       set pause_until = null, draft = null
     where conversation_id = p_conversation_id;
  else
    update public.pf_conversations
       set paused = true, updated_at = now()
     where id = p_conversation_id;

    update private.pf_threads
       set pause_until = now() + make_interval(hours => v_pause_hours),
           draft = null
     where conversation_id = p_conversation_id;
  end if;
end
$function$;

revoke all on function private.pf_toggle_ai(boolean) from public, anon, authenticated;
revoke all on function private.pf_toggle_thread(bigint) from public, anon, authenticated;
