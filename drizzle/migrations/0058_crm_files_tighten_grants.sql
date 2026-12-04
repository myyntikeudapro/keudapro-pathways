REVOKE ALL ON public.crm_files FROM anon, public;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.crm_files FROM authenticated;
GRANT SELECT ON public.crm_files TO authenticated;