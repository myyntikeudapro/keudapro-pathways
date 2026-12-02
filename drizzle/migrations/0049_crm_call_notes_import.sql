ALTER TABLE public.crm_source_documents DROP CONSTRAINT crm_source_documents_kind_check;
ALTER TABLE public.crm_source_documents ADD CONSTRAINT crm_source_documents_kind_check CHECK (kind IN ('pdf','email','call'));

DROP FUNCTION public.crm_import_offer_with_sources(jsonb, text, jsonb);

CREATE FUNCTION public.crm_import_offer_with_sources(p jsonb, p_op_key text, p_sources jsonb, p_call jsonb DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  me uuid := auth.uid(); res jsonb; s jsonb; kinds text[] := '{}'; k text; path text; nm text; txt text; sz int;
  existing int; want text; have text; l public.booking_requests; summ text; step jsonb; steps jsonb; owner uuid;
  tasks_saved int := 0; summary_saved boolean := false; pp jsonb := p;
BEGIN
  IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE='42501'; END IF;
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'IMPORT_INVALID'; END IF;
  IF p_sources IS NULL OR jsonb_typeof(p_sources) <> 'array' OR jsonb_array_length(p_sources) NOT BETWEEN 1 AND 3 THEN RAISE EXCEPTION 'SOURCES_INVALID'; END IF;
  FOR s IN SELECT value FROM jsonb_array_elements(p_sources) LOOP
    k := s->>'kind'; txt := s->>'text'; nm := nullif(trim(coalesce(s->>'name','')),''); path := nullif(s->>'storage_path','');
    IF k IS NULL OR k NOT IN ('pdf','email','call') OR k = ANY(kinds) THEN RAISE EXCEPTION 'SOURCES_INVALID'; END IF;
    kinds := kinds || k;
    IF coalesce(length(trim(txt)),0) NOT BETWEEN 1 AND 60000 THEN RAISE EXCEPTION 'SOURCES_INVALID'; END IF;
    IF k = 'pdf' AND nm IS NULL THEN RAISE EXCEPTION 'SOURCES_INVALID'; END IF;
    IF k <> 'pdf' AND path IS NOT NULL THEN RAISE EXCEPTION 'SOURCES_INVALID'; END IF;
    IF path IS NOT NULL THEN
      IF path !~ ('^' || p_op_key || '/[A-Za-z0-9-]+\.pdf$') THEN RAISE EXCEPTION 'SOURCE_FILE_INVALID'; END IF;
      IF NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'crm-source-files' AND o.name = path) THEN RAISE EXCEPTION 'SOURCE_FILE_MISSING'; END IF;
    END IF;
  END LOOP;

  -- Call extras (summary + agreed next steps) only come with a dictated call source.
  IF p_call IS NOT NULL THEN
    IF jsonb_typeof(p_call) <> 'object' OR NOT ('call' = ANY(kinds)) THEN RAISE EXCEPTION 'CALL_INVALID'; END IF;
    summ := nullif(trim(coalesce(p_call->>'summary','')),'');
    IF summ IS NOT NULL AND length(summ) > 1800 THEN RAISE EXCEPTION 'CALL_INVALID'; END IF;
    steps := coalesce(p_call->'next_steps','[]'::jsonb);
    IF jsonb_typeof(steps) <> 'array' OR jsonb_array_length(steps) > 10 THEN RAISE EXCEPTION 'CALL_INVALID'; END IF;
    FOR step IN SELECT value FROM jsonb_array_elements(steps) LOOP
      IF jsonb_typeof(step) <> 'object' OR coalesce(length(trim(step->>'title')),0) NOT BETWEEN 1 AND 200
         OR coalesce(step->>'due_on','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'CALL_INVALID'; END IF;
      PERFORM (step->>'due_on')::date;
    END LOOP;
    pp := p || jsonb_build_object('call_extras', p_call);
  END IF;

  -- A card-started import is locked to that card's already linked customer.
  IF coalesce((p->>'locked_to_lead')::boolean, false) THEN
    IF (p->>'lead_id') IS NULL THEN RAISE EXCEPTION 'LEAD_LOCK_INVALID'; END IF;
    SELECT * INTO l FROM public.booking_requests b WHERE b.id = (p->>'lead_id')::uuid;
    IF NOT FOUND OR l.organization_id IS NULL THEN RAISE EXCEPTION 'LEAD_NOT_LINKED'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.crm_organizations o WHERE o.id = l.organization_id
                   AND o.business_id = public.crm_normalize_business_id(p->>'business_id')) THEN
      RAISE EXCEPTION 'LEAD_LINKED_ELSEWHERE';
    END IF;
  END IF;

  -- Locks the op key and replays identical imports; raises OP_KEY_REUSED on changed payloads (call extras included).
  res := public.crm_import_offer(pp, p_op_key);

  SELECT count(*) INTO existing FROM public.crm_source_documents WHERE import_op_key = p_op_key;
  IF existing > 0 THEN
    SELECT string_agg(x->>'kind' || ':' || md5(x->>'text'), ',' ORDER BY x->>'kind') INTO want FROM jsonb_array_elements(p_sources) x;
    SELECT string_agg(kind || ':' || md5(text_content), ',' ORDER BY kind) INTO have FROM public.crm_source_documents WHERE import_op_key = p_op_key;
    IF want IS DISTINCT FROM have THEN RAISE EXCEPTION 'OP_KEY_REUSED' USING ERRCODE='23505'; END IF;
    RETURN res || jsonb_build_object('sources_saved', existing, 'replayed', true);
  END IF;

  FOR s IN SELECT value FROM jsonb_array_elements(p_sources) LOOP
    sz := NULL; path := nullif(s->>'storage_path','');
    IF path IS NOT NULL THEN
      SELECT nullif((o.metadata->>'size'),'')::int INTO sz FROM storage.objects o WHERE o.bucket_id='crm-source-files' AND o.name=path;
    END IF;
    INSERT INTO public.crm_source_documents(lead_id, offer_id, import_op_key, kind, original_name, text_content, storage_path, file_size, created_by)
    VALUES ((res->>'lead_id')::uuid, (res->>'offer_id')::uuid, p_op_key, s->>'kind',
      CASE WHEN s->>'kind'='pdf' THEN left(trim(s->>'name'),255) ELSE nullif(left(trim(coalesce(s->>'name','')),255),'') END,
      s->>'text', path, sz, me);
  END LOOP;

  IF p_call IS NOT NULL THEN
    IF summ IS NOT NULL THEN
      INSERT INTO public.crm_interactions(lead_id, kind, summary)
      VALUES ((res->>'lead_id')::uuid, 'call', left('Puhelun yhteenveto (sanelu, myyjä tarkisti tekoälyn ehdotuksen):' || E'\n' || summ, 2000));
      summary_saved := true;
    END IF;
    SELECT b.owner_id INTO owner FROM public.booking_requests b WHERE b.id = (res->>'lead_id')::uuid;
    FOR step IN SELECT value FROM jsonb_array_elements(steps) LOOP
      INSERT INTO public.crm_tasks(lead_id, title, owner_id, due_at)
      VALUES ((res->>'lead_id')::uuid, trim(step->>'title'), coalesce(owner, me),
              ((step->>'due_on')::date + time '09:00') AT TIME ZONE 'Europe/Helsinki');
      tasks_saved := tasks_saved + 1;
    END LOOP;
  END IF;

  RETURN res || jsonb_build_object('sources_saved', jsonb_array_length(p_sources), 'call_summary_saved', summary_saved, 'tasks_saved', tasks_saved);
END $$;
REVOKE ALL ON FUNCTION public.crm_import_offer_with_sources(jsonb,text,jsonb,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_import_offer_with_sources(jsonb,text,jsonb,jsonb) TO authenticated;