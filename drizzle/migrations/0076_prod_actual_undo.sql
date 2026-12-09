CREATE OR REPLACE FUNCTION public.prod_actual_undo(p_session uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE a public.prod_actuals; did uuid; arch timestamptz; staff boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  staff := public.is_editor_or_admin(auth.uid());
  IF NOT staff AND NOT public.prod_is_session_trainer(p_session, auth.uid()) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(7311041);
  SELECT * INTO a FROM public.prod_actuals WHERE session_id = p_session FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROD_ACTUAL_NOT_FOUND'; END IF;
  IF NOT staff AND a.recorded_by IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'PROD_ACTUAL_NOT_OWN' USING ERRCODE = '42501'; END IF;
  SELECT d.id, d.archived_at INTO did, arch FROM public.prod_sessions s JOIN public.prod_deliveries d ON d.id = s.delivery_id WHERE s.id = p_session;
  IF arch IS NOT NULL THEN RAISE EXCEPTION 'PROD_ACTUAL_ARCHIVED' USING ERRCODE = '23514'; END IF;
  IF EXISTS (SELECT 1 FROM public.prod_billing_readiness b WHERE b.delivery_id = did AND b.payment_status <> 'ei_laskutettu') THEN RAISE EXCEPTION 'PROD_ACTUAL_INVOICED' USING ERRCODE = '23514'; END IF;
  DELETE FROM public.prod_actuals WHERE id = a.id;
END $$;
REVOKE ALL ON FUNCTION public.prod_actual_undo(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prod_actual_undo(uuid) TO authenticated, service_role;