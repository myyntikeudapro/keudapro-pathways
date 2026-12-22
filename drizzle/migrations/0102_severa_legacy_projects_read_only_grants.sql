REVOKE ALL ON public.crm_legacy_projects FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.crm_legacy_projects TO authenticated;