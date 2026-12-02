ALTER TABLE public.crm_organizations
  ADD COLUMN IF NOT EXISTS registry_name text,
  ADD COLUMN IF NOT EXISTS registry_company_form text,
  ADD COLUMN IF NOT EXISTS registry_business_line text,
  ADD COLUMN IF NOT EXISTS registry_street text,
  ADD COLUMN IF NOT EXISTS registry_postal_code text,
  ADD COLUMN IF NOT EXISTS registry_city text,
  ADD COLUMN IF NOT EXISTS registry_website text,
  ADD COLUMN IF NOT EXISTS registry_status text,
  ADD COLUMN IF NOT EXISTS registry_checked_at timestamptz;

COMMENT ON COLUMN public.crm_organizations.registry_name IS 'Official name from the PRH/YTJ open data API; written only by the ytj-lookup edge function (service role).';
COMMENT ON COLUMN public.crm_organizations.registry_checked_at IS 'When registry_* fields were last fetched from PRH/YTJ for the stored business_id.';