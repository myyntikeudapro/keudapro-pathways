CREATE OR REPLACE FUNCTION public.crm_default_account_owner() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.owner_id IS NULL THEN
    IF NOT public.staff_has_editor_role('af9d2416-a27e-418e-ad13-a806ffdaba33'::uuid) THEN
      RAISE EXCEPTION 'DEFAULT_ACCOUNT_OWNER_UNAVAILABLE' USING ERRCODE='22023';
    END IF;
    NEW.owner_id := 'af9d2416-a27e-418e-ad13-a806ffdaba33'::uuid;
  END IF;
  IF (TG_OP = 'INSERT' OR NEW.owner_id IS DISTINCT FROM OLD.owner_id) AND NOT public.staff_has_editor_role(NEW.owner_id) THEN
    RAISE EXCEPTION 'INVALID_ACCOUNT_OWNER' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.crm_default_account_owner() FROM public, anon, authenticated;
CREATE TRIGGER aa_crm_default_account_owner BEFORE INSERT OR UPDATE ON public.crm_organizations FOR EACH ROW EXECUTE FUNCTION public.crm_default_account_owner();
COMMENT ON FUNCTION public.crm_default_account_owner() IS 'Missing account owner defaults to the validated Heikki Kallunki staff identity; existing named owners remain unchanged.';