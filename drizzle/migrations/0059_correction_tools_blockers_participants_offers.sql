ALTER TABLE public.crm_offers DROP CONSTRAINT crm_offers_status_check;
ALTER TABLE public.crm_offers ADD CONSTRAINT crm_offers_status_check CHECK (status = ANY (ARRAY['draft'::text, 'sent'::text, 'accepted'::text, 'declined'::text, 'withdrawn'::text]));

CREATE OR REPLACE FUNCTION public.crm_offer_require_free(p_offer uuid)
RETURNS public.crm_offers
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE o public.crm_offers;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  SELECT * INTO o FROM public.crm_offers WHERE id = p_offer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CRM_OFFER_NOT_FOUND'; END IF;
  IF o.status = 'accepted' OR EXISTS (SELECT 1 FROM public.crm_offer_versions v WHERE v.offer_id = o.id AND v.approved_at IS NOT NULL) THEN RAISE EXCEPTION 'CRM_OFFER_APPROVED'; END IF;
  IF EXISTS (SELECT 1 FROM public.crm_orders r JOIN public.crm_offer_versions v ON v.id IN (r.offer_version_id, r.source_offer_version_id) WHERE v.offer_id = o.id) THEN RAISE EXCEPTION 'CRM_OFFER_ORDERED'; END IF;
  RETURN o;
END $$;

CREATE OR REPLACE FUNCTION public.crm_offer_delete_draft(p_offer uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE o public.crm_offers;
BEGIN
  o := public.crm_offer_require_free(p_offer);
  IF o.status <> 'draft' THEN RAISE EXCEPTION 'CRM_OFFER_NOT_DRAFT'; END IF;
  DELETE FROM public.crm_offer_version_lines WHERE version_id IN (SELECT id FROM public.crm_offer_versions WHERE offer_id = o.id);
  DELETE FROM public.crm_offer_versions WHERE offer_id = o.id;
  INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes) VALUES ('crm_offers', o.id, 'delete', auth.uid(), jsonb_build_object('old', to_jsonb(o)));
  DELETE FROM public.crm_offers WHERE id = o.id;
END $$;

CREATE OR REPLACE FUNCTION public.crm_offer_withdraw(p_offer uuid, p_restore boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE o public.crm_offers; target text;
BEGIN
  o := public.crm_offer_require_free(p_offer);
  IF p_restore THEN
    IF o.status <> 'withdrawn' THEN RAISE EXCEPTION 'CRM_OFFER_NOT_WITHDRAWN'; END IF;
    target := 'draft';
  ELSE
    IF o.status NOT IN ('draft', 'sent') THEN RAISE EXCEPTION 'CRM_OFFER_NOT_OPEN'; END IF;
    target := 'withdrawn';
  END IF;
  UPDATE public.crm_offers SET status = target WHERE id = o.id;
  INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes) VALUES ('crm_offers', o.id, 'update', auth.uid(), jsonb_build_object('old', jsonb_build_object('status', o.status), 'new', jsonb_build_object('status', target)));
END $$;

CREATE OR REPLACE FUNCTION public.prod_blocker_remove(p_blocker uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE b public.prod_blockers;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  SELECT * INTO b FROM public.prod_blockers WHERE id = p_blocker FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROD_BLOCKER_NOT_FOUND'; END IF;
  IF b.resolved_at IS NOT NULL THEN RAISE EXCEPTION 'PROD_BLOCKER_RESOLVED'; END IF;
  DELETE FROM public.prod_blockers WHERE id = b.id;
END $$;

CREATE OR REPLACE FUNCTION public.prod_participant_remove(p_participant uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE p public.prod_participants;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.prod_participants WHERE id = p_participant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROD_PARTICIPANT_NOT_FOUND'; END IF;
  IF p.seat_id IS NOT NULL OR p.registration_id IS NOT NULL OR p.completion_status <> 'ilmoittautunut' OR p.certificate_status <> 'ei_aloitettu'
     OR EXISTS (SELECT 1 FROM public.prod_attendance a WHERE a.participant_id = p.id) THEN
    UPDATE public.prod_participants SET removed_at = coalesce(removed_at, now()) WHERE id = p.id;
    RETURN 'hidden';
  END IF;
  DELETE FROM public.prod_participants WHERE id = p.id;
  RETURN 'deleted';
END $$;

CREATE OR REPLACE FUNCTION public.prod_participant_restore(p_participant uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE p public.prod_participants;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  SELECT * INTO p FROM public.prod_participants WHERE id = p_participant FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROD_PARTICIPANT_NOT_FOUND'; END IF;
  IF p.seat_id IS NOT NULL OR p.registration_id IS NOT NULL THEN RAISE EXCEPTION 'PROD_PARTICIPANT_REGISTRATION'; END IF;
  UPDATE public.prod_participants SET removed_at = NULL WHERE id = p.id;
END $$;

REVOKE EXECUTE ON FUNCTION public.crm_offer_require_free(uuid) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.crm_offer_delete_draft(uuid), public.crm_offer_withdraw(uuid, boolean), public.prod_blocker_remove(uuid), public.prod_participant_remove(uuid), public.prod_participant_restore(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_offer_delete_draft(uuid), public.crm_offer_withdraw(uuid, boolean), public.prod_blocker_remove(uuid), public.prod_participant_remove(uuid), public.prod_participant_restore(uuid) TO authenticated, service_role;