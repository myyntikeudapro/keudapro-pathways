-- 1. Product numbers by approval instead of an automatic sequence; the creation pause is lifted.
ALTER TABLE public.cat_products ADD COLUMN approved_code text CHECK (approved_code ~ '^[0-9]{3,6}$');
COMMENT ON COLUMN public.cat_products.approved_code IS 'New product number (602 or above) approved by an admin after the Netvisor check; written only by cat_product_assign_code. NULL for a product that uses an existing Severa code or has no code yet.';
COMMENT ON COLUMN public.cat_products.product_code IS 'The one product code, used in the workspace and in Netvisor: the staff-entered Severa code 1–601, otherwise the admin-approved number (approved_code), otherwise NULL. Set only by cat_product_class_guard.';

DROP TRIGGER IF EXISTS aa_cat_product_create_paused ON public.cat_products;

CREATE OR REPLACE FUNCTION public.cat_product_class_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v text := nullif(btrim(coalesce(NEW.netvisor_product_code, '')), '');
BEGIN
  IF v IS NOT NULL THEN
    IF v !~ '^[0-9]{1,3}$' OR v::integer NOT BETWEEN 1 AND 601 THEN RAISE EXCEPTION 'CAT_PRODUCT_CODE_RANGE'; END IF;
    v := v::integer::text;
    IF EXISTS (SELECT 1 FROM public.cat_products WHERE product_code = v AND id <> NEW.id) THEN RAISE EXCEPTION 'CAT_PRODUCT_CODE_TAKEN'; END IF;
    NEW.netvisor_product_code := v;
    NEW.approved_code := NULL;
    NEW.product_code := v;
  ELSE
    NEW.netvisor_product_code := NULL;
    IF NEW.approved_code IS NOT NULL THEN
      IF NEW.approved_code !~ '^[0-9]{3,6}$' OR NEW.approved_code::integer < 602 THEN RAISE EXCEPTION 'CAT_PRODUCT_CODE_RANGE'; END IF;
      IF EXISTS (SELECT 1 FROM public.cat_products WHERE product_code = NEW.approved_code AND id <> NEW.id) THEN RAISE EXCEPTION 'CAT_PRODUCT_CODE_TAKEN'; END IF;
    END IF;
    NEW.product_code := NEW.approved_code;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cat_product_class_guard() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cat_product_register_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE trusted boolean := public.company_is_owner(TG_RELID);
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT trusted THEN RAISE EXCEPTION 'CAT_PRODUCT_RPC_REQUIRED' USING ERRCODE='42501'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NOT trusted AND (NEW.listing_kind <> 'catalog' OR NEW.reviewed_at IS NOT NULL OR NEW.reviewed_by IS NOT NULL OR NEW.review_note IS NOT NULL
        OR NEW.archived_at IS NOT NULL OR NEW.archived_by IS NOT NULL OR NEW.copied_from_id IS NOT NULL OR NEW.approved_code IS NOT NULL) THEN
      RAISE EXCEPTION 'CAT_PRODUCT_RPC_REQUIRED' USING ERRCODE='42501';
    END IF;
  ELSE
    IF NEW.listing_kind IS DISTINCT FROM OLD.listing_kind THEN RAISE EXCEPTION 'CAT_PRODUCT_KIND_LOCKED'; END IF;
    -- The approved number changes only in cat_product_assign_code, or is dropped when a Severa code replaces it.
    IF NOT trusted AND NEW.approved_code IS DISTINCT FROM OLD.approved_code AND NEW.approved_code IS NOT NULL THEN
      RAISE EXCEPTION 'CAT_PRODUCT_RPC_REQUIRED' USING ERRCODE='42501';
    END IF;
    IF NOT trusted AND (NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
        OR NEW.review_note IS DISTINCT FROM OLD.review_note OR NEW.review_interval_months IS DISTINCT FROM OLD.review_interval_months
        OR NEW.archived_at IS DISTINCT FROM OLD.archived_at OR NEW.archived_by IS DISTINCT FROM OLD.archived_by
        OR NEW.copied_from_id IS DISTINCT FROM OLD.copied_from_id) THEN
      RAISE EXCEPTION 'CAT_PRODUCT_RPC_REQUIRED' USING ERRCODE='42501';
    END IF;
  END IF;
  IF NEW.listing_kind = 'site_page' AND NEW.status NOT IN ('luonnos','arkistoitu') THEN RAISE EXCEPTION 'CAT_PRODUCT_SITE_PAGE'; END IF;
  IF NEW.status = 'arkistoitu' THEN
    IF TG_OP = 'INSERT' OR OLD.status <> 'arkistoitu' THEN NEW.archived_at := now(); NEW.archived_by := auth.uid(); END IF;
  ELSE NEW.archived_at := NULL; NEW.archived_by := NULL; END IF;
  RETURN NEW;
END $function$;

-- Owner-confirmed codes (29.12.2026); the former automatic numbers were temporary.
ALTER TABLE public.cat_products DISABLE TRIGGER USER;
UPDATE public.cat_products SET netvisor_product_code = '561', product_code = '561' WHERE id = '99f5a4b2-a349-48c2-9789-b4fdd3392369' AND product_code = '627';
UPDATE public.cat_products SET netvisor_product_code = '577', product_code = '577' WHERE id = 'ec6361e4-76cb-4cee-9d27-9fd8a53a76c0' AND product_code = '631';
UPDATE public.cat_products SET netvisor_product_code = '236', product_code = '236' WHERE id = '8646c184-aeaa-4777-a939-495f5a2c9b37' AND product_code = '632';
UPDATE public.cat_products SET product_code = NULL WHERE netvisor_product_code IS NULL AND approved_code IS NULL;
ALTER TABLE public.cat_products ENABLE TRIGGER USER;

UPDATE public.crm_billing_line_types SET netvisor_product_code = 'Tilavuokra', updated_at = now() WHERE name = 'Tila';
UPDATE public.crm_billing_line_types SET active = false, updated_at = now() WHERE name IN ('Asiantuntijatyö', 'Matka', 'Materiaali');

-- 2. Which workspace product was created in, or linked to, which Netvisor company.
CREATE TABLE public.crm_netvisor_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.cat_products(id) ON DELETE RESTRICT,
  product_code text NOT NULL CHECK (product_code ~ '^[0-9]{3,6}$'),
  environment text NOT NULL CHECK (environment IN ('test')),
  organisation_id text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','verified')),
  netvisor_key text CHECK (netvisor_key ~ '^[1-9][0-9]{0,14}$'),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  last_error text,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz,
  UNIQUE (product_id, environment, organisation_id),
  CHECK (state <> 'verified' OR netvisor_key IS NOT NULL)
);
COMMENT ON TABLE public.crm_netvisor_products IS 'Which workspace product was created in, or linked to, which Netvisor company. The pending row is written before the external request, so an unclear answer blocks a second creation. Written only by crm_netvisor_product_begin / crm_netvisor_product_finish (service role, admin actor).';
GRANT SELECT ON public.crm_netvisor_products TO authenticated;
GRANT ALL ON public.crm_netvisor_products TO service_role;
ALTER TABLE public.crm_netvisor_products ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff reads Netvisor products" ON public.crm_netvisor_products FOR SELECT TO authenticated
  USING ((select public.is_editor_or_admin((select auth.uid()))));

CREATE FUNCTION public.cat_product_assign_code(p_product uuid, p_actor uuid, p_code text, p_expected text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.cat_products;
BEGIN
  IF p_actor IS NULL OR NOT public.staff_user_has_role(p_actor, 'admin'::public.app_role) THEN RAISE EXCEPTION 'CAT_PRODUCT_DENIED' USING ERRCODE = '42501'; END IF;
  IF coalesce(p_code, '') !~ '^[0-9]{3,6}$' OR p_code::integer < 602 THEN RAISE EXCEPTION 'CAT_PRODUCT_CODE_RANGE'; END IF;
  SELECT * INTO r FROM public.cat_products WHERE id = p_product FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CAT_PRODUCT_NOT_FOUND'; END IF;
  IF r.status = 'arkistoitu' THEN RAISE EXCEPTION 'CAT_PRODUCT_ARCHIVED'; END IF;
  IF r.netvisor_product_code IS NOT NULL THEN RAISE EXCEPTION 'CAT_PRODUCT_HAS_SEVERA_CODE'; END IF;
  IF r.product_code IS DISTINCT FROM nullif(p_expected, '') THEN RAISE EXCEPTION 'CAT_PRODUCT_CHANGED'; END IF;
  -- A number already created in or linked to Netvisor, or one being created, stays.
  IF EXISTS (SELECT 1 FROM public.crm_netvisor_products WHERE product_id = p_product) THEN RAISE EXCEPTION 'CAT_PRODUCT_CODE_IN_NETVISOR'; END IF;
  IF EXISTS (SELECT 1 FROM public.cat_products WHERE product_code = p_code AND id <> p_product) THEN RAISE EXCEPTION 'CAT_PRODUCT_CODE_TAKEN'; END IF;
  UPDATE public.cat_products SET approved_code = p_code WHERE id = p_product;
  INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
  VALUES ('cat_products', p_product, 'product_code_approved', p_actor, jsonb_build_object('from', r.product_code, 'to', p_code));
  RETURN p_code;
END $$;
REVOKE ALL ON FUNCTION public.cat_product_assign_code(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cat_product_assign_code(uuid, uuid, text, text) TO service_role;

CREATE FUNCTION public.crm_netvisor_product_begin(p_product uuid, p_actor uuid, p_snapshot jsonb, p_hash text, p_environment text, p_organisation text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.crm_netvisor_products; r public.cat_products;
BEGIN
  IF p_actor IS NULL OR NOT public.staff_user_has_role(p_actor, 'admin'::public.app_role) THEN RAISE EXCEPTION 'NETVISOR_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_snapshot IS NULL OR jsonb_typeof(p_snapshot) <> 'object' OR coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' OR p_environment IS DISTINCT FROM 'test' OR coalesce(p_organisation, '') = '' THEN
    RAISE EXCEPTION 'NETVISOR_INVALID_REQUEST';
  END IF;
  SELECT * INTO r FROM public.cat_products WHERE id = p_product FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NETVISOR_PRODUCT_SOURCE_NOT_FOUND'; END IF;
  -- Only a product with an approved new number: codes 1–601 already exist in Netvisor and are never created from here.
  IF r.approved_code IS NULL OR r.product_code IS DISTINCT FROM r.approved_code OR r.status = 'arkistoitu' THEN RAISE EXCEPTION 'NETVISOR_PRODUCT_NOT_NEW'; END IF;
  SELECT * INTO c FROM public.crm_netvisor_products WHERE product_id = p_product AND environment = p_environment AND organisation_id = p_organisation FOR UPDATE;
  IF FOUND THEN
    IF c.state = 'verified' THEN RAISE EXCEPTION 'NETVISOR_PRODUCT_EXISTS'; END IF;
    IF c.started_at > now() - interval '5 minutes' THEN RAISE EXCEPTION 'NETVISOR_PRODUCT_IN_PROGRESS'; END IF;
    UPDATE public.crm_netvisor_products SET snapshot = p_snapshot, payload_hash = p_hash, product_code = r.product_code, started_at = now(), created_by = p_actor, last_error = NULL WHERE id = c.id;
  ELSE
    INSERT INTO public.crm_netvisor_products(product_id, product_code, environment, organisation_id, snapshot, payload_hash, created_by)
    VALUES (p_product, r.product_code, p_environment, p_organisation, p_snapshot, p_hash, p_actor) RETURNING * INTO c;
  END IF;
  INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
  VALUES ('crm_netvisor_products', c.id, 'netvisor_product_begin', p_actor, jsonb_build_object('product_id', p_product, 'product_code', r.product_code, 'environment', p_environment));
  RETURN c.id;
END $$;
REVOKE ALL ON FUNCTION public.crm_netvisor_product_begin(uuid, uuid, jsonb, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_netvisor_product_begin(uuid, uuid, jsonb, text, text, text) TO service_role;

CREATE FUNCTION public.crm_netvisor_product_finish(p_id uuid, p_actor uuid, p_outcome text, p_key text, p_error text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.crm_netvisor_products;
BEGIN
  IF p_actor IS NULL OR NOT public.staff_user_has_role(p_actor, 'admin'::public.app_role) THEN RAISE EXCEPTION 'NETVISOR_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('verified','rejected','uncertain') THEN RAISE EXCEPTION 'NETVISOR_INVALID_OUTCOME'; END IF;
  SELECT * INTO c FROM public.crm_netvisor_products WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NETVISOR_PRODUCT_ROW_NOT_FOUND'; END IF;
  IF c.state = 'verified' THEN RETURN 'verified'; END IF;
  IF p_outcome = 'verified' THEN
    IF coalesce(p_key, '') !~ '^[1-9][0-9]{0,14}$' THEN RAISE EXCEPTION 'NETVISOR_KEY_REQUIRED'; END IF;
    UPDATE public.crm_netvisor_products SET state = 'verified', netvisor_key = p_key, last_error = nullif(left(coalesce(p_error, ''), 200), ''), verified_at = now() WHERE id = c.id;
    INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
    VALUES ('crm_netvisor_products', c.id, 'netvisor_product_verified', p_actor, jsonb_build_object('product_id', c.product_id, 'product_code', c.product_code, 'netvisor_key', p_key, 'environment', c.environment));
  ELSIF p_outcome = 'rejected' THEN
    DELETE FROM public.crm_netvisor_products WHERE id = c.id;
    INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
    VALUES ('crm_netvisor_products', c.id, 'netvisor_product_rejected', p_actor, jsonb_build_object('product_id', c.product_id, 'error', left(coalesce(p_error, ''), 200)));
  ELSE
    UPDATE public.crm_netvisor_products SET last_error = left(coalesce(p_error, 'NETVISOR_NO_RESPONSE'), 200) WHERE id = c.id;
  END IF;
  RETURN p_outcome;
END $$;
REVOKE ALL ON FUNCTION public.crm_netvisor_product_finish(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_netvisor_product_finish(uuid, uuid, text, text, text) TO service_role;

-- 3. VAT rates in force and the log of checks against the Tax Administration's page.
CREATE TABLE public.crm_vat_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rate numeric(5,2) NOT NULL UNIQUE CHECK (rate > 0 AND rate < 100),
  kind text NOT NULL CHECK (kind IN ('yleinen','alennettu')),
  active boolean NOT NULL DEFAULT true,
  confirmed_by uuid,
  confirmed_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX crm_vat_rates_one_general ON public.crm_vat_rates ((true)) WHERE kind = 'yleinen' AND active;
COMMENT ON TABLE public.crm_vat_rates IS 'VAT rates selectable on a Netvisor invoice line. The active general rate is the default. Changed only by crm_vat_rates_save after an admin confirms what the Tax Administration page shows.';
INSERT INTO public.crm_vat_rates(rate, kind) VALUES (25.5, 'yleinen'), (13.5, 'alennettu'), (10, 'alennettu');

CREATE TABLE public.crm_vat_rate_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  checked_at timestamptz NOT NULL DEFAULT now(),
  checked_by uuid NOT NULL,
  found jsonb NOT NULL CHECK (jsonb_typeof(found) = 'array'),
  differs boolean NOT NULL,
  applied boolean NOT NULL DEFAULT false
);
CREATE INDEX crm_vat_rate_checks_at ON public.crm_vat_rate_checks (checked_at DESC);
GRANT SELECT ON public.crm_vat_rates, public.crm_vat_rate_checks TO authenticated;
GRANT ALL ON public.crm_vat_rates, public.crm_vat_rate_checks TO service_role;
ALTER TABLE public.crm_vat_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_vat_rate_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff reads VAT rates" ON public.crm_vat_rates FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));
CREATE POLICY "Staff reads VAT rate checks" ON public.crm_vat_rate_checks FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));

CREATE FUNCTION public.crm_vat_rates_save(p_actor uuid, p_found jsonb, p_apply boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer; g integer; d boolean;
BEGIN
  IF p_actor IS NULL OR NOT public.staff_user_has_role(p_actor, 'admin'::public.app_role) THEN RAISE EXCEPTION 'VAT_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_found IS NULL OR jsonb_typeof(p_found) <> 'array' THEN RAISE EXCEPTION 'VAT_INVALID'; END IF;
  SELECT count(*), count(*) FILTER (WHERE e->>'kind' = 'yleinen') INTO n, g FROM jsonb_array_elements(p_found) e;
  IF n NOT BETWEEN 1 AND 6 OR g <> 1 OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_found) e
      WHERE jsonb_typeof(e->'rate') <> 'number' OR (e->>'rate')::numeric <= 0 OR (e->>'rate')::numeric >= 100
        OR (e->>'rate')::numeric <> round((e->>'rate')::numeric, 2) OR coalesce(e->>'kind', '') NOT IN ('yleinen','alennettu'))
     OR (SELECT count(DISTINCT (e->>'rate')::numeric) FROM jsonb_array_elements(p_found) e) <> n THEN
    RAISE EXCEPTION 'VAT_INVALID';
  END IF;
  LOCK TABLE public.crm_vat_rates IN SHARE ROW EXCLUSIVE MODE;
  d := EXISTS (
    SELECT 1 FROM (SELECT (e->>'rate')::numeric AS rate, e->>'kind' AS kind FROM jsonb_array_elements(p_found) e) f
    FULL JOIN (SELECT rate, kind FROM public.crm_vat_rates WHERE active) a ON a.rate = f.rate AND a.kind = f.kind
    WHERE f.rate IS NULL OR a.rate IS NULL);
  IF p_apply AND d THEN
    UPDATE public.crm_vat_rates SET active = false, confirmed_by = p_actor, confirmed_at = now() WHERE active;
    INSERT INTO public.crm_vat_rates(rate, kind, active, confirmed_by)
    SELECT (e->>'rate')::numeric, e->>'kind', true, p_actor FROM jsonb_array_elements(p_found) e
    ON CONFLICT (rate) DO UPDATE SET kind = EXCLUDED.kind, active = true, confirmed_by = EXCLUDED.confirmed_by, confirmed_at = now();
    INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
    VALUES ('crm_vat_rates', gen_random_uuid(), 'vat_rates_confirmed', p_actor, jsonb_build_object('rates', p_found));
  END IF;
  INSERT INTO public.crm_vat_rate_checks(checked_by, found, differs, applied) VALUES (p_actor, p_found, d, coalesce(p_apply, false) AND d);
  RETURN jsonb_build_object('differs', d, 'applied', coalesce(p_apply, false) AND d);
END $$;
REVOKE ALL ON FUNCTION public.crm_vat_rates_save(uuid, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_vat_rates_save(uuid, jsonb, boolean) TO service_role;