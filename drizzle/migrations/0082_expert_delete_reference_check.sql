CREATE OR REPLACE FUNCTION public.exp_in_use(p_id uuid, p_user uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT EXISTS(SELECT 1 FROM public.prod_programme_versions WHERE responsible_trainer_id IN (p_id, p_user))
  OR EXISTS(SELECT 1 FROM public.prod_training_resources WHERE trainer_ref IN (p_id, p_user))
  OR EXISTS(SELECT 1 FROM public.exp_assignments WHERE expert_id = p_id)
  OR (p_user IS NOT NULL AND EXISTS(SELECT 1 FROM public.prod_trainer_bookings WHERE trainer_id = p_user)) $$;
REVOKE ALL ON FUNCTION public.exp_in_use(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.exp_in_use(uuid,uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.exp_guard_registry() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 -- Direct API writes run as the client role; role-checked functions run as their owner and may change the protected fields.
 IF current_user NOT IN ('authenticated','anon') THEN RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END; END IF;
 IF TG_OP = 'INSERT' THEN
  NEW.portal_user_id := NULL; NEW.source := 'henkilöstö'; NEW.review_state := 'hyväksytty'; NEW.review_note := NULL; NEW.review_by := NULL; NEW.review_changed_at := NULL; NEW.submitted_at := NULL; NEW.consent_at := NULL;
  NEW.verified_at := NULL; NEW.verified_by := NULL; NEW.verification_note := NULL; NEW.recheck_fields := '{}'; NEW.recheck_since := NULL; NEW.profile_confirmed_at := now();
  RETURN NEW;
 END IF;
 IF TG_OP = 'UPDATE' THEN
  IF (NEW.portal_user_id, NEW.source, NEW.review_state, NEW.review_note, NEW.review_by, NEW.review_changed_at, NEW.submitted_at, NEW.consent_at, NEW.verified_at, NEW.verified_by, NEW.verification_note, NEW.recheck_fields, NEW.recheck_since)
   IS DISTINCT FROM (OLD.portal_user_id, OLD.source, OLD.review_state, OLD.review_note, OLD.review_by, OLD.review_changed_at, OLD.submitted_at, OLD.consent_at, OLD.verified_at, OLD.verified_by, OLD.verification_note, OLD.recheck_fields, OLD.recheck_since)
  THEN RAISE EXCEPTION 'EXP_PROTECTED_FIELD' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.review_state = 'hyväksytty' THEN RAISE EXCEPTION 'EXP_DELETE_APPROVED'; END IF;
 IF public.exp_in_use(OLD.id, OLD.user_id) THEN RAISE EXCEPTION 'EXP_DELETE_IN_USE'; END IF;
 RETURN OLD;
END $$;