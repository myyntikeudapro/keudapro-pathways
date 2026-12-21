-- Project number: one running number per sales case, given when its first offer is created, starting at 2000
-- so it never collides with the numbers already used in Severa/Netvisor. The number is permanent.
ALTER TABLE public.booking_requests ADD COLUMN project_number integer;
COMMENT ON COLUMN public.booking_requests.project_number IS 'Running project number (from 2000), assigned by trigger at the first offer; immutable.';
CREATE UNIQUE INDEX booking_requests_project_number_key ON public.booking_requests (project_number) WHERE project_number IS NOT NULL;

CREATE SEQUENCE public.crm_project_number_seq AS integer START WITH 2000 MINVALUE 2000;
REVOKE ALL ON SEQUENCE public.crm_project_number_seq FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.crm_project_number_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.project_number IS NOT NULL AND current_user IN ('authenticated', 'anon') THEN
      RAISE EXCEPTION 'PROJECT_NUMBER_LOCKED' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.project_number IS DISTINCT FROM OLD.project_number
    AND (OLD.project_number IS NOT NULL OR current_user IN ('authenticated', 'anon')) THEN
    RAISE EXCEPTION 'PROJECT_NUMBER_LOCKED' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER crm_project_number_guard BEFORE INSERT OR UPDATE ON public.booking_requests
  FOR EACH ROW EXECUTE FUNCTION public.crm_project_number_guard();

CREATE FUNCTION public.crm_assign_project_number() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  UPDATE public.booking_requests SET project_number = nextval('public.crm_project_number_seq')
   WHERE id = NEW.lead_id AND project_number IS NULL;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.crm_assign_project_number() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.crm_project_number_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER crm_offer_project_number AFTER INSERT ON public.crm_offers
  FOR EACH ROW EXECUTE FUNCTION public.crm_assign_project_number();

-- Existing cases with an offer get their numbers in the order the first offer was made.
WITH firsts AS (
  SELECT lead_id, row_number() OVER (ORDER BY min(created_at), lead_id) AS rn FROM public.crm_offers GROUP BY lead_id
)
UPDATE public.booking_requests b SET project_number = 1999 + f.rn FROM firsts f WHERE b.id = f.lead_id;

DO $$
DECLARE m integer;
BEGIN
  SELECT max(project_number) INTO m FROM public.booking_requests;
  IF m IS NOT NULL THEN PERFORM setval('public.crm_project_number_seq', m, true); END IF;
END $$;