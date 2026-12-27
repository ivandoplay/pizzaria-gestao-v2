-- Restrict gallery RPCs to administrators and index the alert conversation foreign key.
CREATE OR REPLACE FUNCTION public.pf_gallery_add(p_mime text, p_data text, p_legend text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  n integer;
  nid bigint;
BEGIN
  PERFORM private.require_role('admin');
  IF p_mime IS NULL OR p_mime NOT IN ('image/jpeg','image/png') THEN
    RAISE EXCEPTION 'Formato inválido';
  END IF;
  IF p_data IS NULL OR length(p_data) > 800000
     OR p_data !~ '^[A-Za-z0-9+/]+={0,2}$'
     OR (p_mime='image/jpeg' AND left(p_data,4)<>'/9j/')
     OR (p_mime='image/png' AND left(p_data,11)<>'iVBORw0KGgo') THEN
    RAISE EXCEPTION 'Imagem inválida ou muito grande';
  END IF;
  IF length(coalesce(p_legend,'')) > 120 THEN
    RAISE EXCEPTION 'Legenda muito longa';
  END IF;
  SELECT count(*) INTO n FROM private.pf_gallery;
  IF n >= 8 THEN RAISE EXCEPTION 'Limite de 8 imagens'; END IF;
  INSERT INTO private.pf_gallery (mime, data, legend, sort)
  VALUES (p_mime, p_data, coalesce(p_legend,''), n)
  RETURNING id INTO nid;
  RETURN jsonb_build_object('id', nid);
END
$function$;

CREATE OR REPLACE FUNCTION public.pf_gallery_list()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  result jsonb;
BEGIN
  PERFORM private.require_role('admin');
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object('id',id,'mime',mime,'data',data,'legend',legend,'sort',sort,'updated_at',updated_at)
      ORDER BY sort, id
    ),
    '[]'::jsonb
  ) INTO result
  FROM private.pf_gallery;
  RETURN result;
END
$function$;

CREATE OR REPLACE FUNCTION public.pf_gallery_remove(p_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  PERFORM private.require_role('admin');
  DELETE FROM private.pf_gallery WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Imagem não encontrada'; END IF;
END
$function$;

CREATE OR REPLACE FUNCTION public.pf_gallery_update(p_id bigint, p_legend text, p_sort integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  PERFORM private.require_role('admin');
  IF p_legend IS NOT NULL AND length(p_legend) > 120 THEN
    RAISE EXCEPTION 'Legenda muito longa';
  END IF;
  IF p_sort IS NOT NULL AND p_sort < 0 THEN
    RAISE EXCEPTION 'Ordem inválida';
  END IF;
  UPDATE private.pf_gallery
  SET legend = coalesce(p_legend, legend),
      sort = coalesce(p_sort, sort),
      updated_at = now()
  WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Imagem não encontrada'; END IF;
END
$function$;

CREATE INDEX IF NOT EXISTS pf_alerts_conversation_id_idx
  ON private.pf_alerts(conversation_id);
