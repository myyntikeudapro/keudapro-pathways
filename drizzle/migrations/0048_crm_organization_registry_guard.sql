CREATE OR REPLACE FUNCTION public.crm_guard_organization_registry()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF coalesce(auth.role(), '') = 'service_role' THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.registry_name IS NOT NULL OR NEW.registry_company_form IS NOT NULL OR NEW.registry_business_line IS NOT NULL
       OR NEW.registry_street IS NOT NULL OR NEW.registry_postal_code IS NOT NULL OR NEW.registry_city IS NOT NULL
       OR NEW.registry_website IS NOT NULL OR NEW.registry_status IS NOT NULL OR NEW.registry_checked_at IS NOT NULL THEN
      RAISE EXCEPTION 'REGISTRY_FIELDS_SERVER_ONLY' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.business_id IS DISTINCT FROM OLD.business_id THEN
    -- A new business ID invalidates the previous registry snapshot.
    NEW.registry_name := NULL; NEW.registry_company_form := NULL; NEW.registry_business_line := NULL;
    NEW.registry_street := NULL; NEW.registry_postal_code := NULL; NEW.registry_city := NULL;
    NEW.registry_website := NULL; NEW.registry_status := NULL; NEW.registry_checked_at := NULL;
    RETURN NEW;
  END IF;
  IF (NEW.registry_name, NEW.registry_company_form, NEW.registry_business_line, NEW.registry_street, NEW.registry_postal_code,
      NEW.registry_city, NEW.registry_website, NEW.registry_status, NEW.registry_checked_at)
     IS DISTINCT FROM
     (OLD.registry_name, OLD.registry_company_form, OLD.registry_business_line, OLD.registry_street, OLD.registry_postal_code,
      OLD.registry_city, OLD.registry_website, OLD.registry_status, OLD.registry_checked_at) THEN
    RAISE EXCEPTION 'REGISTRY_FIELDS_SERVER_ONLY' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS guard_crm_organization_registry ON public.crm_organizations;
CREATE TRIGGER guard_crm_organization_registry
BEFORE INSERT OR UPDATE ON public.crm_organizations
FOR EACH ROW EXECUTE FUNCTION public.crm_guard_organization_registry();