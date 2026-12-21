-- Product register classification: maintained lists, product codes, order product link, customer size class.

-- ---- maintained lists (staff read; writes only through cat_list_save, admin) ----
CREATE TABLE public.cat_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 120),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX cat_categories_name_key ON public.cat_categories (lower(name));
CREATE TABLE public.cat_focus_areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 120),
  year integer CHECK (year BETWEEN 2020 AND 2100),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON COLUMN public.cat_focus_areas.year IS 'Year the focus area belongs to; NULL = not tied to a year (e.g. "Ei kärki").';
CREATE UNIQUE INDEX cat_focus_areas_name_key ON public.cat_focus_areas (coalesce(year, 0), lower(name));
CREATE TABLE public.crm_billing_line_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 120),
  netvisor_product_code text CHECK (length(netvisor_product_code) <= 50),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX crm_billing_line_types_name_key ON public.crm_billing_line_types (lower(name));

GRANT SELECT ON public.cat_categories, public.cat_focus_areas, public.crm_billing_line_types TO authenticated;
GRANT ALL ON public.cat_categories, public.cat_focus_areas, public.crm_billing_line_types TO service_role;
ALTER TABLE public.cat_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cat_focus_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_billing_line_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff reads categories" ON public.cat_categories FOR SELECT TO authenticated USING ((SELECT public.is_editor_or_admin((SELECT auth.uid()))));
CREATE POLICY "staff reads focus areas" ON public.cat_focus_areas FOR SELECT TO authenticated USING ((SELECT public.is_editor_or_admin((SELECT auth.uid()))));
CREATE POLICY "staff reads line types" ON public.crm_billing_line_types FOR SELECT TO authenticated USING ((SELECT public.is_editor_or_admin((SELECT auth.uid()))));

INSERT INTO public.cat_categories (name, sort_order) VALUES
  ('Johtaminen ja asiantuntijuus', 10), ('Työllistyminen ja urasiirtymät', 20), ('Yrityksen kasvu ja kehittäminen', 30),
  ('Pätevyyskoulutukset', 40), ('Korttikoulutukset', 50), ('Työpaikan kieli ja viestintä', 60);
INSERT INTO public.cat_focus_areas (name, year, sort_order) VALUES
  ('AI-osaaminen ja käyttöönotto', 2027, 10), ('Muutosturva', 2027, 20), ('Strateginen turvallisuusjohtaminen', 2027, 30),
  ('Työllistyminen: ARPRO ja BusinessOulu', 2027, 40), ('Työelämäpätevyydet Keudan kanssa', 2027, 50), ('Ei kärki', NULL, 90);
INSERT INTO public.crm_billing_line_types (name, sort_order) VALUES
  ('Koulutus', 10), ('Asiantuntijatyö', 20), ('Tila', 30), ('Matka', 40), ('Materiaali', 50);

CREATE FUNCTION public.cat_list_save(p_list text, p_id uuid, p_fields jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_name text := btrim(coalesce(p_fields->>'name', ''));
  v_sort integer; v_active boolean; v_year integer; v_code text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'CAT_LIST_DENIED' USING ERRCODE = '42501'; END IF;
  IF p_id IS NULL OR p_list IS NULL OR p_list NOT IN ('categories', 'focus_areas', 'line_types') OR p_fields IS NULL OR jsonb_typeof(p_fields) <> 'object' THEN RAISE EXCEPTION 'CAT_LIST_INVALID'; END IF;
  IF length(v_name) < 2 OR length(v_name) > 120 THEN RAISE EXCEPTION 'CAT_LIST_NAME'; END IF;
  IF (p_fields ? 'sort_order' AND jsonb_typeof(p_fields->'sort_order') <> 'number') OR (p_fields ? 'active' AND jsonb_typeof(p_fields->'active') <> 'boolean') THEN RAISE EXCEPTION 'CAT_LIST_INVALID'; END IF;
  v_sort := coalesce((p_fields->>'sort_order')::numeric::integer, 0);
  v_active := coalesce((p_fields->>'active')::boolean, true);
  BEGIN
    IF p_list = 'categories' THEN
      INSERT INTO public.cat_categories (id, name, sort_order, active) VALUES (p_id, v_name, v_sort, v_active)
      ON CONFLICT (id) DO UPDATE SET name = excluded.name, sort_order = excluded.sort_order, active = excluded.active, updated_at = now();
    ELSIF p_list = 'focus_areas' THEN
      IF p_fields->'year' IS NOT NULL AND jsonb_typeof(p_fields->'year') NOT IN ('number', 'null') THEN RAISE EXCEPTION 'CAT_LIST_YEAR'; END IF;
      v_year := (p_fields->>'year')::numeric::integer;
      IF v_year IS NOT NULL AND (v_year < 2020 OR v_year > 2100) THEN RAISE EXCEPTION 'CAT_LIST_YEAR'; END IF;
      INSERT INTO public.cat_focus_areas (id, name, year, sort_order, active) VALUES (p_id, v_name, v_year, v_sort, v_active)
      ON CONFLICT (id) DO UPDATE SET name = excluded.name, year = excluded.year, sort_order = excluded.sort_order, active = excluded.active, updated_at = now();
    ELSE
      v_code := nullif(btrim(coalesce(p_fields->>'netvisor_product_code', '')), '');
      IF length(v_code) > 50 THEN RAISE EXCEPTION 'CAT_LIST_CODE'; END IF;
      INSERT INTO public.crm_billing_line_types (id, name, netvisor_product_code, sort_order, active) VALUES (p_id, v_name, v_code, v_sort, v_active)
      ON CONFLICT (id) DO UPDATE SET name = excluded.name, netvisor_product_code = excluded.netvisor_product_code, sort_order = excluded.sort_order, active = excluded.active, updated_at = now();
    END IF;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'CAT_LIST_DUPLICATE';
  END;
  RETURN p_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.cat_list_save(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cat_list_save(text, uuid, jsonb) TO authenticated, service_role;

-- ---- product classification ----
ALTER TABLE public.cat_products
  ADD COLUMN product_code text,
  ADD COLUMN category_id uuid REFERENCES public.cat_categories(id),
  ADD COLUMN focus_area_id uuid REFERENCES public.cat_focus_areas(id),
  ADD COLUMN delivery_type text CHECK (delivery_type IN ('koulutus', 'valmennus', 'kehitysprojekti', 'sopimustuotanto')),
  ADD COLUMN production_model text CHECK (production_model IN ('oma', 'kumppani_tuotonjako', 'kuntayhtyma_asiantuntija', 'alihankinta')),
  ADD COLUMN invoicer text CHECK (invoicer IN ('keudapro', 'kuntayhtyma')),
  ADD COLUMN netvisor_product_code text CHECK (length(netvisor_product_code) <= 50);
COMMENT ON COLUMN public.cat_products.product_code IS 'Permanent running product code (T-0001…), assigned by trigger; never typed, changed or reused.';
COMMENT ON COLUMN public.cat_products.invoicer IS 'Who invoices the product: keudapro = KeudaPRO Oy, kuntayhtyma = Keuda kuntayhtymä.';
COMMENT ON COLUMN public.cat_products.netvisor_product_code IS 'Netvisor product code as chosen for the product in Severa; required for a published product invoiced by KeudaPRO Oy.';
CREATE INDEX cat_products_category_idx ON public.cat_products (category_id);
CREATE INDEX cat_products_focus_area_idx ON public.cat_products (focus_area_id);

CREATE SEQUENCE public.cat_product_code_seq AS integer START WITH 1 MINVALUE 1;
REVOKE ALL ON SEQUENCE public.cat_product_code_seq FROM PUBLIC, anon, authenticated;

-- Existing products get their code in creation order, without touching review stamps or history.
ALTER TABLE public.cat_products DISABLE TRIGGER USER;
WITH n AS (SELECT id, row_number() OVER (ORDER BY created_at, id) AS rn FROM public.cat_products)
UPDATE public.cat_products p SET product_code = 'T-' || lpad(n.rn::text, 4, '0') FROM n WHERE p.id = n.id;
ALTER TABLE public.cat_products ENABLE TRIGGER USER;
DO $$
DECLARE c integer;
BEGIN
  SELECT count(*) INTO c FROM public.cat_products;
  IF c > 0 THEN PERFORM setval('public.cat_product_code_seq', c, true); END IF;
END $$;
CREATE UNIQUE INDEX cat_products_product_code_key ON public.cat_products (product_code) WHERE product_code IS NOT NULL;

CREATE FUNCTION public.cat_product_class_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN NEW.product_code := 'T-' || lpad(nextval('public.cat_product_code_seq')::text, 4, '0');
  ELSE NEW.product_code := OLD.product_code; END IF;
  NEW.netvisor_product_code := nullif(btrim(coalesce(NEW.netvisor_product_code, '')), '');
  IF NEW.status = 'julkaistu' AND NEW.invoicer = 'keudapro' AND NEW.netvisor_product_code IS NULL THEN RAISE EXCEPTION 'CAT_PRODUCT_NETVISOR_CODE'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cat_product_class_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER cat_product_class_guard BEFORE INSERT OR UPDATE ON public.cat_products
  FOR EACH ROW EXECUTE FUNCTION public.cat_product_class_guard();

DO $patch$
DECLARE s text;
  cols text := ', category_id, focus_area_id, delivery_type, production_model, invoicer, netvisor_product_code';
  vals text := ', r.category_id, r.focus_area_id, r.delivery_type, r.production_model, r.invoicer, r.netvisor_product_code';
BEGIN
  s := pg_get_functiondef('public.cat_product_apply(public.cat_products,jsonb)'::regprocedure);
  IF position('END IF; RETURN r;' in s) = 0 THEN RAISE EXCEPTION 'Unexpected product apply definition'; END IF;
  EXECUTE replace(s, 'END IF; RETURN r;', $new$END IF;
  IF p ? 'category_id' THEN
    r.category_id := nullif(p->>'category_id', '')::uuid;
    IF r.category_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cat_categories WHERE id = r.category_id) THEN RAISE EXCEPTION 'CAT_PRODUCT_CLASS'; END IF;
  END IF;
  IF p ? 'focus_area_id' THEN
    r.focus_area_id := nullif(p->>'focus_area_id', '')::uuid;
    IF r.focus_area_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cat_focus_areas WHERE id = r.focus_area_id) THEN RAISE EXCEPTION 'CAT_PRODUCT_CLASS'; END IF;
  END IF;
  IF p ? 'delivery_type' THEN
    t := nullif(p->>'delivery_type', '');
    IF t IS NOT NULL AND t NOT IN ('koulutus', 'valmennus', 'kehitysprojekti', 'sopimustuotanto') THEN RAISE EXCEPTION 'CAT_PRODUCT_CLASS'; END IF;
    r.delivery_type := t;
  END IF;
  IF p ? 'production_model' THEN
    t := nullif(p->>'production_model', '');
    IF t IS NOT NULL AND t NOT IN ('oma', 'kumppani_tuotonjako', 'kuntayhtyma_asiantuntija', 'alihankinta') THEN RAISE EXCEPTION 'CAT_PRODUCT_CLASS'; END IF;
    r.production_model := t;
  END IF;
  IF p ? 'invoicer' THEN
    t := nullif(p->>'invoicer', '');
    IF t IS NOT NULL AND t NOT IN ('keudapro', 'kuntayhtyma') THEN RAISE EXCEPTION 'CAT_PRODUCT_CLASS'; END IF;
    r.invoicer := t;
  END IF;
  IF p ? 'netvisor_product_code' THEN
    t := nullif(btrim(coalesce(p->>'netvisor_product_code', '')), '');
    IF length(t) > 50 THEN RAISE EXCEPTION 'CAT_PRODUCT_TOO_LONG'; END IF;
    r.netvisor_product_code := t;
  END IF;
  RETURN r;$new$);

  s := pg_get_functiondef('public.cat_product_create(uuid,jsonb)'::regprocedure);
  IF position('status, listing_kind, pricing_estimate)' in s) = 0 OR position('''luonnos'', ''catalog'', r.pricing_estimate);' in s) = 0 THEN RAISE EXCEPTION 'Unexpected product create definition'; END IF;
  s := replace(s, 'status, listing_kind, pricing_estimate)', 'status, listing_kind, pricing_estimate' || cols || ')');
  EXECUTE replace(s, '''luonnos'', ''catalog'', r.pricing_estimate);', '''luonnos'', ''catalog'', r.pricing_estimate' || vals || ');');

  s := pg_get_functiondef('public.cat_product_update(uuid,timestamptz,jsonb)'::regprocedure);
  IF position('pricing_estimate = r.pricing_estimate' in s) = 0 THEN RAISE EXCEPTION 'Unexpected product update definition'; END IF;
  EXECUTE replace(s, 'pricing_estimate = r.pricing_estimate', 'pricing_estimate = r.pricing_estimate, category_id = r.category_id, focus_area_id = r.focus_area_id, delivery_type = r.delivery_type, production_model = r.production_model, invoicer = r.invoicer, netvisor_product_code = r.netvisor_product_code');

  s := pg_get_functiondef('public.cat_product_copy(uuid,uuid)'::regprocedure);
  IF position('listing_kind, copied_from_id, pricing_estimate)' in s) = 0 OR position('''catalog'', r.id, r.pricing_estimate);' in s) = 0 THEN RAISE EXCEPTION 'Unexpected product copy definition'; END IF;
  s := replace(s, 'listing_kind, copied_from_id, pricing_estimate)', 'listing_kind, copied_from_id, pricing_estimate' || cols || ')');
  EXECUTE replace(s, '''catalog'', r.id, r.pricing_estimate);', '''catalog'', r.id, r.pricing_estimate' || vals || ');');
END $patch$;

-- ---- the order keeps the product of its offer ----
ALTER TABLE public.crm_orders ADD COLUMN product_id uuid REFERENCES public.cat_products(id);
COMMENT ON COLUMN public.crm_orders.product_id IS 'Product register link inherited from the offer when the order is confirmed (trigger); filled later only while empty.';
CREATE INDEX crm_orders_product_idx ON public.crm_orders (product_id);

CREATE FUNCTION public.crm_order_inherit_product() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  NEW.product_id := (SELECT o.product_id FROM public.crm_offer_versions v JOIN public.crm_offers o ON o.id = v.offer_id WHERE v.id = NEW.offer_version_id);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.crm_order_inherit_product() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER crm_order_inherit_product BEFORE INSERT ON public.crm_orders
  FOR EACH ROW EXECUTE FUNCTION public.crm_order_inherit_product();

-- A product linked to the offer after the order was confirmed fills the order's empty link; an existing link is never replaced.
CREATE FUNCTION public.crm_offer_product_to_orders() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.product_id IS NOT NULL AND NEW.product_id IS DISTINCT FROM OLD.product_id THEN
    UPDATE public.crm_orders SET product_id = NEW.product_id
     WHERE product_id IS NULL AND offer_version_id IN (SELECT id FROM public.crm_offer_versions WHERE offer_id = NEW.id);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.crm_offer_product_to_orders() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER crm_offer_product_to_orders AFTER UPDATE OF product_id ON public.crm_offers
  FOR EACH ROW EXECUTE FUNCTION public.crm_offer_product_to_orders();

ALTER TABLE public.crm_orders DISABLE TRIGGER USER;
UPDATE public.crm_orders o SET product_id = f.product_id
  FROM public.crm_offer_versions v JOIN public.crm_offers f ON f.id = v.offer_id
 WHERE v.id = o.offer_version_id AND f.product_id IS NOT NULL AND o.product_id IS NULL;
ALTER TABLE public.crm_orders ENABLE TRIGGER USER;

-- ---- order line types ----
ALTER TABLE public.crm_order_lines ADD COLUMN line_type_id uuid REFERENCES public.crm_billing_line_types(id);
CREATE INDEX crm_order_lines_line_type_idx ON public.crm_order_lines (line_type_id);

CREATE FUNCTION public.crm_order_line_set_type(p_line uuid, p_type uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'ORDER_LINE_DENIED' USING ERRCODE = '42501'; END IF;
  IF p_type IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.crm_billing_line_types WHERE id = p_type AND active) THEN RAISE EXCEPTION 'ORDER_LINE_TYPE_INVALID'; END IF;
  UPDATE public.crm_order_lines SET line_type_id = p_type WHERE id = p_line;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_LINE_NOT_FOUND'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.crm_order_line_set_type(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_order_line_set_type(uuid, uuid) TO authenticated, service_role;

-- ---- customer size class ----
ALTER TABLE public.crm_organizations ADD COLUMN size_class text NOT NULL DEFAULT 'ei_maaritelty'
  CHECK (size_class IN ('kaynnistys', 'skaalaus', 'teollistuminen', 'ei_maaritelty'));

CREATE FUNCTION public.crm_organization_set_size(p_id uuid, p_size text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE = '42501'; END IF;
  IF p_size IS NULL OR p_size NOT IN ('kaynnistys', 'skaalaus', 'teollistuminen', 'ei_maaritelty') THEN RAISE EXCEPTION 'ORGANIZATION_SIZE_INVALID' USING ERRCODE = '22023'; END IF;
  UPDATE public.crm_organizations SET size_class = p_size WHERE id = p_id AND size_class IS DISTINCT FROM p_size;
  IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.crm_organizations WHERE id = p_id) THEN RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.crm_organization_set_size(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_organization_set_size(uuid, text) TO authenticated, service_role;

-- ---- Severa number for projects brought over from Severa ----
ALTER TABLE public.booking_requests ADD COLUMN severa_number text CHECK (length(severa_number) <= 30);
COMMENT ON COLUMN public.booking_requests.severa_number IS 'Optional Severa project number for work imported from Severa; the workspace project number stays project_number.';

CREATE FUNCTION public.crm_set_severa_number(p_lead uuid, p_number text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE l public.booking_requests; v text := nullif(btrim(coalesce(p_number, '')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'SALES_WORK_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  SELECT * INTO l FROM public.booking_requests WHERE id = p_lead FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SALES_WORK_NOT_FOUND'; END IF;
  IF l.mt_personal THEN RAISE EXCEPTION 'SALES_WORK_PERSONAL'; END IF;
  IF length(v) > 30 THEN RAISE EXCEPTION 'SALES_WORK_FIELD_TOO_LONG'; END IF;
  IF v IS DISTINCT FROM l.severa_number THEN UPDATE public.booking_requests SET severa_number = v WHERE id = p_lead; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.crm_set_severa_number(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_set_severa_number(uuid, text) TO authenticated, service_role;