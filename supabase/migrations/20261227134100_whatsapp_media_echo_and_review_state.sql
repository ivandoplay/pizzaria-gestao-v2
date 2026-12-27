-- Treat a media echo immediately following a successful bot send as bot output,
-- not as an operator takeover. Text sent manually still triggers the human pause.
ALTER FUNCTION private.pf_queue(text,jsonb) RENAME TO pf_queue_v1;

CREATE OR REPLACE FUNCTION private.pf_queue(p_op text,p_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $$
DECLARE
  target_target_target_jid text := p_data->>'jid';
  message_text text := left(coalesce(p_data->>'text',''),4000);
BEGIN
  IF p_op='outbound'
     AND message_text='[Mídia]'
     AND EXISTS (
       SELECT 1
       FROM private.pf_outgoing o
       WHERE o.jid=target_jid
         AND o.created_at >= clock_timestamp()-interval '8 seconds'
         AND o.external_id IS NOT NULL
     )
  THEN
    RETURN jsonb_build_object('status','bot');
  END IF;

  RETURN private.pf_queue_v1(p_op,p_data);
END;
$$;

REVOKE ALL ON FUNCTION private.pf_queue(text,jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.pf_queue(text,jsonb) TO service_role;
