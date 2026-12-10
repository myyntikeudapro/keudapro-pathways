DO $mig$
DECLARE
  r record; def text; n int := 0;
  edits text[][] := ARRAY[
    ['company_require', 'IF NOT public.is_editor_or_admin(auth.uid()) OR auth.uid() IS DISTINCT FROM v.sales_owner_id OR b.owner_id IS DISTINCT FROM v.sales_owner_id THEN', 'IF NOT public.is_editor_or_admin(auth.uid()) THEN'],
    ['company_require', 'OR (auth.uid()=v.production_owner_id AND public.is_editor_or_admin(auth.uid()))', 'OR public.is_editor_or_admin(auth.uid())'],
    ['company_require', 'IF auth.uid() IS DISTINCT FROM v.production_owner_id OR NOT public.is_editor_or_admin(auth.uid()) THEN', 'IF NOT public.is_editor_or_admin(auth.uid()) THEN'],
    ['company_programme_save', 'IF b.id IS NULL OR b.mt_personal OR b.owner_id IS DISTINCT FROM auth.uid() THEN', 'IF b.id IS NULL OR b.mt_personal THEN'],
    ['company_programme_save', 'VALUES(result,p_case,coalesce(p_source,p_expected),rev,auth.uid(),p_receiver,', 'VALUES(result,p_case,coalesce(p_source,p_expected),rev,coalesce(b.owner_id,auth.uid()),p_receiver,'],
    ['company_sessions_save', 'IF NOT public.is_editor_or_admin(auth.uid()) OR (auth.uid() IS DISTINCT FROM v.production_owner_id AND auth.uid() IS DISTINCT FROM v.sales_owner_id) THEN', 'IF NOT public.is_editor_or_admin(auth.uid()) THEN'],
    ['company_handoff_respond', ' OR h.production_owner_id IS DISTINCT FROM auth.uid() OR h.cancelled_at IS NOT NULL THEN', ' OR h.cancelled_at IS NOT NULL THEN'],
    ['company_team_case', 'THEN RAISE EXCEPTION ''COMPANY_TEAM_OWNER_REQUIRED'' USING ERRCODE=''42501''; END IF;', 'THEN NULL; END IF;'],
    ['company_programme_history_guard', 'IF TG_TABLE_NAME=''prod_programme_approvals'' OR TG_OP=''DELETE'' OR to_jsonb(OLD)->>''state'' IS DISTINCT FROM ''draft'' THEN RAISE EXCEPTION ''Programme history immutable''; END IF;',
      'IF TG_TABLE_NAME=''prod_programme_approvals'' OR TG_OP=''DELETE'' THEN RAISE EXCEPTION ''Programme history immutable''; END IF;
 -- Responsibility transfer: only the owner columns may change on an existing version.
 IF (to_jsonb(NEW)-''sales_owner_id''-''production_owner_id'') IS NOT DISTINCT FROM (to_jsonb(OLD)-''sales_owner_id''-''production_owner_id'') THEN RETURN NEW; END IF;
 IF to_jsonb(OLD)->>''state'' IS DISTINCT FROM ''draft'' THEN RAISE EXCEPTION ''Programme history immutable''; END IF;']
  ];
BEGIN
  FOR i IN 1..array_length(edits,1) LOOP
    SELECT p.oid INTO STRICT r FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname=edits[i][1];
    def := pg_get_functiondef(r.oid);
    IF strpos(def, edits[i][2]) = 0 THEN RAISE EXCEPTION 'responsibility_transfer: pattern % not found in %', i, edits[i][1]; END IF;
    EXECUTE replace(def, edits[i][2], edits[i][3]);
    n := n + 1;
  END LOOP;
END $mig$;

CREATE OR REPLACE FUNCTION public.company_take_responsibility(p_case uuid, p_side text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.booking_requests; me uuid := auth.uid();
BEGIN
 PERFORM pg_advisory_xact_lock(7311041);
 IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'COMPANY_ACCESS_DENIED' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM public.booking_requests WHERE id=p_case FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMPANY_NOT_FOUND'; END IF;
 IF b.mt_personal THEN RAISE EXCEPTION 'COMPANY_PERSONAL_CASE_DENIED' USING ERRCODE='42501'; END IF;
 IF p_side='sales' THEN
  UPDATE public.booking_requests SET owner_id=me WHERE id=p_case AND owner_id IS DISTINCT FROM me;
  UPDATE public.crm_orders SET owner_id=me WHERE lead_id=p_case AND owner_id IS DISTINCT FROM me;
  UPDATE public.prod_programme_versions SET sales_owner_id=me WHERE id=b.company_programme_id AND sales_owner_id IS DISTINCT FROM me;
  UPDATE public.prod_deliveries SET sales_owner_id=me WHERE training_model='company' AND sales_owner_id IS DISTINCT FROM me AND order_id IN (SELECT id FROM public.crm_orders WHERE lead_id=p_case);
 ELSIF p_side='production' THEN
  IF b.company_programme_id IS NULL THEN RAISE EXCEPTION 'COMPANY_NOT_FOUND'; END IF;
  UPDATE public.prod_programme_versions SET production_owner_id=me WHERE id=b.company_programme_id AND production_owner_id IS DISTINCT FROM me;
  UPDATE public.crm_production_handoffs SET production_owner_id=me WHERE company_programme_id IS NOT NULL AND cancelled_at IS NULL AND production_owner_id IS DISTINCT FROM me AND order_id IN (SELECT id FROM public.crm_orders WHERE lead_id=p_case);
  UPDATE public.prod_deliveries SET production_owner_id=me WHERE training_model='company' AND production_owner_id IS DISTINCT FROM me AND order_id IN (SELECT id FROM public.crm_orders WHERE lead_id=p_case);
 ELSE RAISE EXCEPTION 'COMPANY_DATA_INVALID';
 END IF;
END $function$;

REVOKE ALL ON FUNCTION public.company_take_responsibility(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_take_responsibility(uuid, text) TO authenticated;