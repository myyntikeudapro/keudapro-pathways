ALTER TABLE public.cat_products
  ADD COLUMN listing_kind text NOT NULL DEFAULT 'catalog' CHECK (listing_kind IN ('catalog','site_page')),
  ADD COLUMN public_path text,
  ADD COLUMN target_group text,
  ADD COLUMN duration_text text,
  ADD COLUMN delivery_mode text,
  ADD COLUMN price_text text,
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN reviewed_by uuid,
  ADD COLUMN review_interval_months integer NOT NULL DEFAULT 6 CHECK (review_interval_months BETWEEN 1 AND 36),
  ADD COLUMN review_note text,
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN archived_by uuid,
  ADD COLUMN copied_from_id uuid REFERENCES public.cat_products(id) ON DELETE SET NULL;
CREATE INDEX cat_products_copied_from_idx ON public.cat_products(copied_from_id);
COMMENT ON COLUMN public.cat_products.listing_kind IS 'catalog = workspace product (may get prices, offerings and a /kurssit page); site_page = entry for an existing website page, never published through the catalogue';
COMMENT ON COLUMN public.cat_products.price_text IS 'Free-text price information for the register; not a locked price version';

-- Register rules: protected columns change only inside the role-checked functions below.
CREATE FUNCTION public.cat_product_register_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE trusted boolean := public.company_is_owner(TG_RELID);
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF NOT trusted THEN RAISE EXCEPTION 'CAT_PRODUCT_RPC_REQUIRED' USING ERRCODE='42501'; END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NOT trusted AND (NEW.listing_kind <> 'catalog' OR NEW.reviewed_at IS NOT NULL OR NEW.reviewed_by IS NOT NULL OR NEW.review_note IS NOT NULL
        OR NEW.archived_at IS NOT NULL OR NEW.archived_by IS NOT NULL OR NEW.copied_from_id IS NOT NULL) THEN
      RAISE EXCEPTION 'CAT_PRODUCT_RPC_REQUIRED' USING ERRCODE='42501';
    END IF;
  ELSE
    IF NEW.listing_kind IS DISTINCT FROM OLD.listing_kind THEN RAISE EXCEPTION 'CAT_PRODUCT_KIND_LOCKED'; END IF;
    IF NOT trusted AND (NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by
        OR NEW.review_note IS DISTINCT FROM OLD.review_note OR NEW.review_interval_months IS DISTINCT FROM OLD.review_interval_months
        OR NEW.archived_at IS DISTINCT FROM OLD.archived_at OR NEW.archived_by IS DISTINCT FROM OLD.archived_by
        OR NEW.copied_from_id IS DISTINCT FROM OLD.copied_from_id) THEN
      RAISE EXCEPTION 'CAT_PRODUCT_RPC_REQUIRED' USING ERRCODE='42501';
    END IF;
  END IF;
  IF NEW.listing_kind = 'site_page' AND NEW.status NOT IN ('luonnos','arkistoitu') THEN RAISE EXCEPTION 'CAT_PRODUCT_SITE_PAGE'; END IF;
  -- Archive stamps always follow the status, whoever changed it.
  IF NEW.status = 'arkistoitu' THEN
    IF TG_OP = 'INSERT' OR OLD.status <> 'arkistoitu' THEN NEW.archived_at := now(); NEW.archived_by := auth.uid(); END IF;
  ELSE NEW.archived_at := NULL; NEW.archived_by := NULL; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cat_product_register_guard BEFORE INSERT OR UPDATE OR DELETE ON public.cat_products
  FOR EACH ROW EXECUTE FUNCTION public.cat_product_register_guard();

-- Website entries never get prices or offerings, so they cannot reach the public course page or sign-up.
CREATE FUNCTION public.cat_guard_site_page_child() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.cat_products p WHERE p.id = NEW.product_id AND p.listing_kind = 'site_page') THEN
    RAISE EXCEPTION 'CAT_PRODUCT_SITE_PAGE';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER cat_offering_site_page_guard BEFORE INSERT OR UPDATE OF product_id ON public.cat_offerings
  FOR EACH ROW EXECUTE FUNCTION public.cat_guard_site_page_child();
CREATE TRIGGER cat_price_site_page_guard BEFORE INSERT OR UPDATE OF product_id ON public.cat_price_versions
  FOR EACH ROW EXECUTE FUNCTION public.cat_guard_site_page_child();

CREATE OR REPLACE FUNCTION public.cat_public_catalog(p_slug text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object('slug', p.slug, 'name', p.name, 'description', p.description, 'service_key', p.service_key,
    'offerings', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'starts_at', o.starts_at, 'ends_at', o.ends_at, 'location', o.location,
        'reg_opens_at', o.reg_opens_at, 'reg_closes_at', o.reg_closes_at, 'capacity', o.capacity,
        'free_seats', greatest(o.capacity - public.cat_active_seats(o.id), 0), 'waitlist_enabled', o.waitlist_enabled,
        'registration_enabled', o.registration_enabled AND o.go_status <> 'peruttu',
        'free_cancel_days', o.free_cancel_days, 'late_cancel_pct', o.late_cancel_pct,
        'unit_price', v.unit_price, 'vat_basis', v.vat_basis) ORDER BY o.starts_at)
      FROM public.cat_offerings o JOIN public.cat_price_versions v ON v.id = o.price_version_id
      WHERE o.product_id = p.id AND o.status = 'julkaistu' AND o.ends_at > now()), '[]'::jsonb))
  FROM public.cat_products p WHERE p.slug = p_slug AND p.status = 'julkaistu' AND p.listing_kind = 'catalog' $function$;

CREATE OR REPLACE FUNCTION public.cat_public_slugs()
 RETURNS TABLE(slug text, name text, description text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT p.slug, p.name, p.description FROM public.cat_products p WHERE p.status = 'julkaistu' AND p.listing_kind = 'catalog' ORDER BY p.name $function$;

-- ---- helpers (not callable by clients) ----
CREATE FUNCTION public.cat_product_free_slug(p_name text, p_id uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE base text; s text; n integer := 1;
BEGIN
  base := btrim(regexp_replace(translate(lower(coalesce(p_name,'')), 'äåö', 'aao'), '[^a-z0-9]+', '-', 'g'), '-');
  base := btrim(left(base, 70), '-');
  IF length(base) < 3 THEN base := 'tuote-' || left(p_id::text, 8); END IF;
  s := base;
  WHILE EXISTS (SELECT 1 FROM public.cat_products WHERE slug = s) LOOP n := n + 1; s := base || '-' || n; END LOOP;
  RETURN s;
END $$;

CREATE FUNCTION public.cat_product_apply(r public.cat_products, p jsonb) RETURNS public.cat_products
LANGUAGE plpgsql SET search_path TO 'public' AS $$
DECLARE t text;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'CAT_PRODUCT_INVALID'; END IF;
  IF p ? 'name' THEN
    t := btrim(coalesce(p->>'name',''));
    IF length(t) < 2 OR length(t) > 200 THEN RAISE EXCEPTION 'CAT_PRODUCT_NAME'; END IF;
    r.name := t;
  END IF;
  IF p ? 'service_key' THEN
    IF coalesce(p->>'service_key','') NOT IN ('aly','osaaminen','noste','kasvu','muutosturva','hub','muu') THEN RAISE EXCEPTION 'CAT_PRODUCT_AREA'; END IF;
    r.service_key := p->>'service_key';
  END IF;
  IF p ? 'description' THEN
    t := btrim(coalesce(p->>'description',''));
    IF length(t) > 4000 THEN RAISE EXCEPTION 'CAT_PRODUCT_TOO_LONG'; END IF;
    r.description := t;
  END IF;
  IF p ? 'target_group' THEN t := nullif(btrim(coalesce(p->>'target_group','')), ''); IF length(t) > 500 THEN RAISE EXCEPTION 'CAT_PRODUCT_TOO_LONG'; END IF; r.target_group := t; END IF;
  IF p ? 'duration_text' THEN t := nullif(btrim(coalesce(p->>'duration_text','')), ''); IF length(t) > 200 THEN RAISE EXCEPTION 'CAT_PRODUCT_TOO_LONG'; END IF; r.duration_text := t; END IF;
  IF p ? 'delivery_mode' THEN t := nullif(btrim(coalesce(p->>'delivery_mode','')), ''); IF length(t) > 200 THEN RAISE EXCEPTION 'CAT_PRODUCT_TOO_LONG'; END IF; r.delivery_mode := t; END IF;
  IF p ? 'price_text' THEN t := nullif(btrim(coalesce(p->>'price_text','')), ''); IF length(t) > 200 THEN RAISE EXCEPTION 'CAT_PRODUCT_TOO_LONG'; END IF; r.price_text := t; END IF;
  IF p ? 'public_path' THEN
    t := nullif(btrim(coalesce(p->>'public_path','')), '');
    IF t IS NOT NULL AND (length(t) > 300 OR t !~ '^(/[^[:space:]]*|https://[^[:space:]]+)$') THEN RAISE EXCEPTION 'CAT_PRODUCT_PATH'; END IF;
    r.public_path := t;
  END IF;
  IF p ? 'review_interval_months' THEN
    IF jsonb_typeof(p->'review_interval_months') <> 'number' OR (p->>'review_interval_months')::numeric NOT IN (1,2,3,4,5,6,7,8,9,10,11,12,18,24,36) THEN RAISE EXCEPTION 'CAT_PRODUCT_INTERVAL'; END IF;
    r.review_interval_months := (p->>'review_interval_months')::integer;
  END IF;
  IF p ? 'sales_owner_id' THEN r.sales_owner_id := (p->>'sales_owner_id')::uuid; END IF;
  IF p ? 'production_owner_id' THEN r.production_owner_id := (p->>'production_owner_id')::uuid; END IF;
  RETURN r;
END $$;

-- ---- role-checked register functions ----
CREATE FUNCTION public.cat_product_create(p_id uuid, p_fields jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.cat_products;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'CAT_PRODUCT_DENIED' USING ERRCODE='42501'; END IF;
  IF p_id IS NULL OR NOT (coalesce(p_fields, '{}'::jsonb) ? 'name') OR NOT (p_fields ? 'service_key') THEN RAISE EXCEPTION 'CAT_PRODUCT_INVALID'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('cat-product-register', 0));
  IF EXISTS (SELECT 1 FROM public.cat_products WHERE id = p_id) THEN RETURN p_id; END IF;
  r.description := ''; r.review_interval_months := 6;
  r.sales_owner_id := auth.uid(); r.production_owner_id := auth.uid();
  r := public.cat_product_apply(r, p_fields);
  INSERT INTO public.cat_products (id, slug, name, service_key, description, target_group, duration_text, delivery_mode, price_text, public_path,
      review_interval_months, sales_owner_id, production_owner_id, status, listing_kind)
  VALUES (p_id, public.cat_product_free_slug(r.name, p_id), r.name, r.service_key, r.description, r.target_group, r.duration_text, r.delivery_mode, r.price_text, r.public_path,
      r.review_interval_months, r.sales_owner_id, r.production_owner_id, 'luonnos', 'catalog');
  RETURN p_id;
END $$;

CREATE FUNCTION public.cat_product_update(p_id uuid, p_expected_updated_at timestamptz, p_fields jsonb) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.cat_products; result timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'CAT_PRODUCT_DENIED' USING ERRCODE='42501'; END IF;
  SELECT * INTO r FROM public.cat_products WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CAT_PRODUCT_NOT_FOUND'; END IF;
  IF r.updated_at IS DISTINCT FROM p_expected_updated_at THEN RAISE EXCEPTION 'CAT_PRODUCT_STALE'; END IF;
  IF r.status = 'arkistoitu' THEN RAISE EXCEPTION 'CAT_PRODUCT_ARCHIVED'; END IF;
  r := public.cat_product_apply(r, p_fields);
  UPDATE public.cat_products SET name = r.name, service_key = r.service_key, description = r.description, target_group = r.target_group,
      duration_text = r.duration_text, delivery_mode = r.delivery_mode, price_text = r.price_text, public_path = r.public_path,
      review_interval_months = r.review_interval_months, sales_owner_id = r.sales_owner_id, production_owner_id = r.production_owner_id
    WHERE id = p_id RETURNING updated_at INTO result;
  RETURN result;
END $$;

CREATE FUNCTION public.cat_product_mark_reviewed(p_id uuid, p_note text DEFAULT NULL) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.cat_products; result timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'CAT_PRODUCT_DENIED' USING ERRCODE='42501'; END IF;
  SELECT * INTO r FROM public.cat_products WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CAT_PRODUCT_NOT_FOUND'; END IF;
  IF r.status = 'arkistoitu' THEN RAISE EXCEPTION 'CAT_PRODUCT_ARCHIVED'; END IF;
  IF length(btrim(coalesce(p_note, ''))) > 500 THEN RAISE EXCEPTION 'CAT_PRODUCT_TOO_LONG'; END IF;
  UPDATE public.cat_products SET reviewed_at = now(), reviewed_by = auth.uid(), review_note = nullif(btrim(coalesce(p_note, '')), '')
    WHERE id = p_id RETURNING reviewed_at INTO result;
  RETURN result;
END $$;

CREATE FUNCTION public.cat_product_archive(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.cat_products;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'CAT_PRODUCT_DENIED' USING ERRCODE='42501'; END IF;
  SELECT * INTO r FROM public.cat_products WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CAT_PRODUCT_NOT_FOUND'; END IF;
  IF r.status = 'arkistoitu' THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM public.cat_offerings o WHERE o.product_id = p_id AND o.status = 'julkaistu' AND o.ends_at > now()) THEN RAISE EXCEPTION 'CAT_PRODUCT_OPEN_OFFERINGS'; END IF;
  UPDATE public.cat_products SET status = 'arkistoitu' WHERE id = p_id;
END $$;

CREATE FUNCTION public.cat_product_restore(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.cat_products;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'CAT_PRODUCT_DENIED' USING ERRCODE='42501'; END IF;
  SELECT * INTO r FROM public.cat_products WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CAT_PRODUCT_NOT_FOUND'; END IF;
  IF r.status <> 'arkistoitu' THEN RETURN; END IF;
  UPDATE public.cat_products SET status = 'luonnos' WHERE id = p_id;
END $$;

CREATE FUNCTION public.cat_product_delete_draft(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.cat_products;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'CAT_PRODUCT_DENIED' USING ERRCODE='42501'; END IF;
  SELECT * INTO r FROM public.cat_products WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CAT_PRODUCT_NOT_FOUND'; END IF;
  IF r.listing_kind <> 'catalog' THEN RAISE EXCEPTION 'CAT_PRODUCT_SITE_PAGE'; END IF;
  IF r.status NOT IN ('luonnos','tarkistettavana') OR r.published_at IS NOT NULL THEN RAISE EXCEPTION 'CAT_PRODUCT_NOT_DRAFT'; END IF;
  IF EXISTS (SELECT 1 FROM public.cat_offerings WHERE product_id = p_id) THEN RAISE EXCEPTION 'CAT_PRODUCT_HAS_OFFERINGS'; END IF;
  IF EXISTS (SELECT 1 FROM public.cat_price_versions WHERE product_id = p_id AND locked_at IS NOT NULL) THEN RAISE EXCEPTION 'CAT_PRODUCT_PRICE_LOCKED'; END IF;
  DELETE FROM public.cat_price_versions WHERE product_id = p_id;
  DELETE FROM public.cat_products WHERE id = p_id;
END $$;

CREATE FUNCTION public.cat_product_copy(p_id uuid, p_new_id uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.cat_products; v_name text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'CAT_PRODUCT_DENIED' USING ERRCODE='42501'; END IF;
  IF p_new_id IS NULL THEN RAISE EXCEPTION 'CAT_PRODUCT_INVALID'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('cat-product-register', 0));
  IF EXISTS (SELECT 1 FROM public.cat_products WHERE id = p_new_id) THEN RETURN p_new_id; END IF;
  SELECT * INTO r FROM public.cat_products WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'CAT_PRODUCT_NOT_FOUND'; END IF;
  v_name := left(r.name, 192) || ' (kopio)';
  -- A copy is always a new unreviewed draft: no page link, prices, offerings, review or publication.
  INSERT INTO public.cat_products (id, slug, name, service_key, description, target_group, duration_text, delivery_mode, price_text,
      review_interval_months, sales_owner_id, production_owner_id, status, listing_kind, copied_from_id)
  VALUES (p_new_id, public.cat_product_free_slug(v_name, p_new_id), v_name, r.service_key, r.description, r.target_group, r.duration_text, r.delivery_mode, r.price_text,
      r.review_interval_months, auth.uid(), auth.uid(), 'luonnos', 'catalog', r.id);
  RETURN p_new_id;
END $$;

REVOKE EXECUTE ON FUNCTION public.cat_product_free_slug(text, uuid), public.cat_product_apply(public.cat_products, jsonb), public.cat_guard_site_page_child() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.cat_product_create(uuid, jsonb), public.cat_product_update(uuid, timestamptz, jsonb), public.cat_product_mark_reviewed(uuid, text),
  public.cat_product_archive(uuid), public.cat_product_restore(uuid), public.cat_product_delete_draft(uuid), public.cat_product_copy(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cat_product_create(uuid, jsonb), public.cat_product_update(uuid, timestamptz, jsonb), public.cat_product_mark_reviewed(uuid, text),
  public.cat_product_archive(uuid), public.cat_product_restore(uuid), public.cat_product_delete_draft(uuid), public.cat_product_copy(uuid, uuid) TO authenticated, service_role;

-- Current website offering, imported once as unreviewed entries (sales owner = sales lead, production owner = production lead).
DO $$
DECLARE v_sales uuid; v_prod uuid;
BEGIN
  SELECT user_id INTO v_sales FROM public.user_roles WHERE role IN ('admin','editor') ORDER BY (user_id = 'af9d2416-a27e-418e-ad13-a806ffdaba33') DESC, user_id LIMIT 1;
  SELECT user_id INTO v_prod FROM public.user_roles WHERE role IN ('admin','editor') ORDER BY (user_id = '00265ed7-e256-497c-81a4-dac0a1a2989c') DESC, user_id LIMIT 1;
  IF v_sales IS NULL OR v_prod IS NULL THEN RETURN; END IF;
  INSERT INTO public.cat_products (slug, name, service_key, description, public_path, sales_owner_id, production_owner_id, status, listing_kind)
  SELECT v.slug, v.name, v.service_key, v.description, v.public_path, v_sales, v_prod, 'luonnos', 'site_page'
  FROM (VALUES
('osaaminen-aseptiikka', 'Aseptiikka hoitotyössä', 'osaaminen', 'Kahden tunnin Teams-koulutus hoiva- ja hoitohenkilöstölle. Yhteinen aseptinen osaaminen koko organisaatiolle ilman osallistujarajaa.', '/koulutukset/aseptiikka-hoitotyossa'),
('noste-tyohonvalmennus-pks', 'Työnhakijan yksilövalmennus', 'noste', 'Maksuton työnhakijan yksilövalmennus Helsingin, Espoon ja Vantaan työllisyyspalveluiden asiakkaille. Tukea työnhakuun 1–9 kuukaudeksi oman asiantuntijan ohjauksella.', '/tyohonvalmennus-pks'),
('aly-ai-director', 'AI-Director', 'aly', 'Strateginen tekoälyjohtaminen ja organisaation uudistaminen.', '/aly#prog-ai-director'),
('aly-ai-manager', 'AI-Manager', 'aly', 'Tekoälyn käyttöönotto esihenkilötyössä ja tiiminvedossa.', '/aly#prog-ai-manager'),
('aly-ai-coordinator', 'AI-Coordinator', 'aly', 'Tekoälyn käytännön hyödyntäminen asiantuntijatyössä.', '/aly#prog-ai-coordinator'),
('aly-hyper-engineering', 'Hyper Engineering Program', 'aly', 'Insinöörien ja teknisen alan ammattilaisten tekoälyvalmennus.', '/aly#prog-hyper-engineering'),
('aly-valmennusohjelmat', 'Johtamisen valmennusohjelmat', 'aly', 'Johtamisen ja esihenkilötyön valmennukset eri rooleille.', '/aly#esihenkilo-johtaminen'),
('aly-turvallisuus', 'Turvallisuusjohtaminen', 'aly', 'Työturvallisuuden ja organisaation turvallisuuden kehittäminen.', '/aly#turvallisuusjohtaminen'),
('pat-tyoturvallisuus', 'Työturvallisuuskortti', 'osaaminen', 'Lakisääteinen kortti yhteisille työpaikoille.', '/osaaminen'),
('pat-ilmastointi-m1', 'Ajoneuvoilmastoinnin pätevyys M1 (Mäntsälä)', 'osaaminen', 'Ajoneuvojen ilmastointilaitteiden huollon M1-pätevyyskoulutus kokeineen, Keudan todistus.', '/koulutukset/ilmastointipatevyys-m1-mantsala'),
('pat-tulityo', 'Tulityökortti', 'osaaminen', 'Tulitöiden tekemiseen vaadittava pätevyys.', '/osaaminen'),
('pat-sahkotyo', 'Sähkötyöturvallisuus SFS 6002', 'osaaminen', 'Sähkötöiden turvallisuuspätevyys.', '/osaaminen'),
('pat-ea', 'EA1 & EA2 Ensiapukoulutukset', 'osaaminen', 'Ensiavun perus- ja jatkokurssit.', '/osaaminen'),
('pat-hygienia', 'Hygieniapassi', 'osaaminen', 'Elintarviketyössä vaadittava osaamistodistus.', '/osaaminen'),
('pat-anniskelu', 'Anniskelupassi', 'osaaminen', 'Anniskeluravintolan vastaavan hoitajan pätevyys.', '/osaaminen'),
('pat-laakehoito', 'Lääkehoitopassi', 'osaaminen', 'Lääkehoidon osaamisen todentaminen.', '/osaaminen'),
('pat-tyohyvinvointi', 'Työhyvinvointikortti', 'osaaminen', 'Työhyvinvoinnin perusteet työyhteisöille.', '/osaaminen'),
('pat-3t', '3T-kortti & Tekoälyn ammattiosaaja', 'osaaminen', 'AI- ja digitaitojen perusosaamiskortit työelämään.', '/osaaminen'),
('pat-suomi', 'Suomi työkielenä & Selkosuomi', 'osaaminen', 'Suomen kielen koulutukset työelämään.', '/osaaminen'),
('kasvu-kartoitus', 'Kasvukartoitus', 'kasvu', '15 min itsearviointi yrityksen kasvun nykytilasta ja seuraavista askeleista.', '/kasvu#aloita'),
('kasvu-paths', 'Kasvupolut', 'kasvu', 'Räätälöidyt kasvupolut myynnille, skaalaukselle ja uudistumiselle.', '/kasvu#tilanteet'),
('kasvu-ratkaisuperheet', 'Ratkaisuperheet ja digiloikka', 'kasvu', 'Tekoälyn ja digitalisaation käyttöönotto yrityksessä.', '/kasvu#ratkaisuperheet'),
('noste-muutosturva', 'Muutosturva', 'muutosturva', 'Tuki ja palvelut irtisanotuille sekä muutostilanteissa.', '/noste'),
('noste-yrittajyys', 'Yrittäjyysvalmennus', 'noste', 'Tuki yrittäjäksi ryhtyville ja kevytyrittäjille.', '/noste'),
('noste-kotoutuminen', 'Kotoutuminen ja KV-osaajat', 'noste', 'Suomen kielen ja työelämävalmiuksien tuki maahanmuuttajille.', '/noste')
  ) AS v(slug, name, service_key, description, public_path)
  ON CONFLICT (slug) DO NOTHING;
END $$;

-- Change history from here on (review marks, edits, archive, delete).
CREATE TRIGGER audit_cat_products AFTER INSERT OR UPDATE OR DELETE ON public.cat_products
  FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();