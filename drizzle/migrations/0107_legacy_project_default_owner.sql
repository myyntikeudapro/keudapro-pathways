DROP TRIGGER IF EXISTS aa_crm_legacy_default_owner ON public.crm_legacy_projects;
CREATE TRIGGER aa_crm_legacy_default_owner BEFORE INSERT OR UPDATE ON public.crm_legacy_projects
FOR EACH ROW EXECUTE FUNCTION public.crm_default_account_owner();