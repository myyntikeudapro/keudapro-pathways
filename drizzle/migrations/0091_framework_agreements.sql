CREATE TABLE public.crm_frameworks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.crm_organizations(id),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 2 AND 200),
  contract_ref text,
  valid_from date,
  valid_to date,
  status text NOT NULL DEFAULT 'luonnos' CHECK (status IN ('luonnos','voimassa','paattynyt')),
  sales_owner_id uuid NOT NULL,
  production_owner_id uuid NOT NULL,
  service_key text NOT NULL DEFAULT 'osaaminen',
  vat_basis text CHECK (vat_basis IN ('yleinen','koulutus_veroton','kaannetty','muu')),
  vat_rate numeric CHECK (vat_rate >= 0 AND vat_rate <= 100),
  vat_reason text,
  terms text,
  payment_terms text,
  billing_mode text CHECK (billing_mode IN ('start','end')),
  model jsonb NOT NULL DEFAULT '{}'::jsonb,
  cap_amount numeric CHECK (cap_amount > 0),
  cap_quantity numeric CHECK (cap_quantity > 0),
  estimated_value numeric CHECK (estimated_value >= 0),
  note text,
  source_offer_version_id uuid REFERENCES public.crm_offer_versions(id),
  activated_at timestamptz,
  closed_at timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (valid_to IS NULL OR valid_from IS NULL OR valid_to >= valid_from)
);
CREATE INDEX crm_frameworks_organization_idx ON public.crm_frameworks (organization_id);
CREATE UNIQUE INDEX crm_frameworks_source_version_idx ON public.crm_frameworks (source_offer_version_id) WHERE source_offer_version_id IS NOT NULL;
GRANT SELECT ON public.crm_frameworks TO authenticated;
GRANT ALL ON public.crm_frameworks TO service_role;
ALTER TABLE public.crm_frameworks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read frameworks" ON public.crm_frameworks FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));

CREATE TABLE public.crm_framework_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  framework_id uuid NOT NULL REFERENCES public.crm_frameworks(id) ON DELETE CASCADE,
  version_no integer NOT NULL CHECK (version_no > 0),
  valid_from date,
  line_no integer NOT NULL CHECK (line_no > 0),
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 300),
  unit text NOT NULL DEFAULT 'kpl' CHECK (length(btrim(unit)) BETWEEN 1 AND 40),
  unit_price numeric NOT NULL CHECK (unit_price >= 0 AND unit_price = round(unit_price, 2)),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (framework_id, version_no, line_no)
);
GRANT SELECT ON public.crm_framework_prices TO authenticated;
GRANT ALL ON public.crm_framework_prices TO service_role;
ALTER TABLE public.crm_framework_prices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read framework prices" ON public.crm_framework_prices FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));

CREATE TRIGGER audit_frameworks AFTER INSERT OR DELETE OR UPDATE ON public.crm_frameworks FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();
CREATE TRIGGER audit_framework_prices AFTER INSERT OR DELETE OR UPDATE ON public.crm_framework_prices FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();

ALTER TABLE public.crm_orders ADD COLUMN framework_id uuid REFERENCES public.crm_frameworks(id);
ALTER TABLE public.crm_orders ADD COLUMN framework_price_version integer;
ALTER TABLE public.crm_orders ADD COLUMN framework_exception text;
CREATE INDEX crm_orders_framework_idx ON public.crm_orders (framework_id) WHERE framework_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.crm_order_framework_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF public.company_is_owner(TG_RELID) THEN RETURN NEW; END IF;
  IF (TG_OP = 'INSERT' AND (NEW.framework_id IS NOT NULL OR NEW.framework_price_version IS NOT NULL OR NEW.framework_exception IS NOT NULL))
     OR (TG_OP = 'UPDATE' AND (NEW.framework_id IS DISTINCT FROM OLD.framework_id OR NEW.framework_price_version IS DISTINCT FROM OLD.framework_price_version OR NEW.framework_exception IS DISTINCT FROM OLD.framework_exception)) THEN
    RAISE EXCEPTION 'FRAMEWORK_RPC_REQUIRED' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER crm_order_framework_guard BEFORE INSERT OR UPDATE ON public.crm_orders FOR EACH ROW EXECUTE FUNCTION public.crm_order_framework_guard();

CREATE OR REPLACE FUNCTION public.crm_framework_staff() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'FRAMEWORK_DENIED' USING ERRCODE = '42501'; END IF;
  RETURN auth.uid();
END $$;

-- Price lines for one version from a JSON array of {description, unit, unit_price}.
CREATE OR REPLACE FUNCTION public.crm_framework_write_prices(p_framework uuid, p_version integer, p_valid_from date, p_lines jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r jsonb; n integer := 0; price numeric;
BEGIN
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) > 60 THEN RAISE EXCEPTION 'FRAMEWORK_PRICES_INVALID'; END IF;
  DELETE FROM public.crm_framework_prices WHERE framework_id = p_framework AND version_no = p_version;
  FOR r IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
    n := n + 1;
    IF jsonb_typeof(r) <> 'object' OR jsonb_typeof(r->'unit_price') IS DISTINCT FROM 'number' OR length(btrim(coalesce(r->>'description',''))) NOT BETWEEN 1 AND 300 THEN RAISE EXCEPTION 'FRAMEWORK_PRICES_INVALID'; END IF;
    price := (r->>'unit_price')::numeric;
    IF price < 0 OR price <> round(price, 2) THEN RAISE EXCEPTION 'FRAMEWORK_PRICES_INVALID'; END IF;
    INSERT INTO public.crm_framework_prices(framework_id, version_no, valid_from, line_no, description, unit, unit_price)
    VALUES (p_framework, p_version, p_valid_from, n, btrim(r->>'description'), left(coalesce(nullif(btrim(coalesce(r->>'unit','')), ''), 'kpl'), 40), price);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.crm_framework_write_prices(uuid, integer, date, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.crm_framework_save(p_id uuid, p jsonb, p_expected timestamptz DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE me uuid := public.crm_framework_staff(); f public.crm_frameworks; draft boolean; k text; t text;
BEGIN
  IF p_id IS NULL OR p IS NULL OR jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'FRAMEWORK_INVALID'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-framework:' || p_id, 0));
  SELECT * INTO f FROM public.crm_frameworks WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    IF NOT EXISTS (SELECT 1 FROM public.crm_organizations WHERE id = (p->>'organization_id')::uuid) THEN RAISE EXCEPTION 'FRAMEWORK_CUSTOMER_REQUIRED'; END IF;
    IF length(btrim(coalesce(p->>'name',''))) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'FRAMEWORK_NAME'; END IF;
    INSERT INTO public.crm_frameworks(id, organization_id, name, sales_owner_id, production_owner_id, created_by)
    VALUES (p_id, (p->>'organization_id')::uuid, btrim(p->>'name'), me, me, me) RETURNING * INTO f;
  ELSIF p_expected IS NOT NULL AND f.updated_at <> p_expected THEN RAISE EXCEPTION 'FRAMEWORK_STALE' USING ERRCODE = '40001';
  END IF;
  draft := f.status = 'luonnos';
  IF NOT draft THEN
    FOREACH k IN ARRAY ARRAY['organization_id','vat_basis','vat_rate','vat_reason','terms','payment_terms','billing_mode','service_key','prices'] LOOP
      IF p ? k THEN RAISE EXCEPTION 'FRAMEWORK_LOCKED'; END IF;
    END LOOP;
  END IF;
  IF p ? 'name' THEN
    t := btrim(coalesce(p->>'name',''));
    IF length(t) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'FRAMEWORK_NAME'; END IF;
    f.name := t;
  END IF;
  IF p ? 'organization_id' AND draft THEN
    IF NOT EXISTS (SELECT 1 FROM public.crm_organizations WHERE id = (p->>'organization_id')::uuid) THEN RAISE EXCEPTION 'FRAMEWORK_CUSTOMER_REQUIRED'; END IF;
    f.organization_id := (p->>'organization_id')::uuid;
  END IF;
  IF p ? 'contract_ref' THEN f.contract_ref := nullif(left(btrim(coalesce(p->>'contract_ref','')), 200), ''); END IF;
  IF p ? 'valid_from' THEN f.valid_from := nullif(p->>'valid_from','')::date; END IF;
  IF p ? 'valid_to' THEN f.valid_to := nullif(p->>'valid_to','')::date; END IF;
  IF f.valid_from IS NOT NULL AND f.valid_to IS NOT NULL AND f.valid_to < f.valid_from THEN RAISE EXCEPTION 'FRAMEWORK_DATES'; END IF;
  IF NOT draft AND (f.valid_from IS NULL OR f.valid_to IS NULL) THEN RAISE EXCEPTION 'FRAMEWORK_DATES'; END IF;
  IF p ? 'sales_owner_id' THEN f.sales_owner_id := (p->>'sales_owner_id')::uuid; END IF;
  IF p ? 'production_owner_id' THEN f.production_owner_id := (p->>'production_owner_id')::uuid; END IF;
  IF NOT public.staff_has_editor_role(f.sales_owner_id) OR NOT public.staff_has_editor_role(f.production_owner_id) THEN RAISE EXCEPTION 'FRAMEWORK_OWNER'; END IF;
  IF p ? 'service_key' THEN
    IF coalesce(p->>'service_key','') NOT IN ('aly','osaaminen','noste','kasvu','muutosturva','hub','muu') THEN RAISE EXCEPTION 'FRAMEWORK_SERVICE'; END IF;
    f.service_key := p->>'service_key';
  END IF;
  IF p ? 'vat_basis' THEN f.vat_basis := nullif(p->>'vat_basis',''); END IF;
  IF p ? 'vat_rate' THEN f.vat_rate := nullif(p->>'vat_rate','')::numeric; END IF;
  IF p ? 'vat_reason' THEN f.vat_reason := nullif(left(btrim(coalesce(p->>'vat_reason','')), 500), ''); END IF;
  IF p ? 'terms' THEN f.terms := nullif(left(btrim(coalesce(p->>'terms','')), 4000), ''); END IF;
  IF p ? 'payment_terms' THEN f.payment_terms := nullif(left(btrim(coalesce(p->>'payment_terms','')), 500), ''); END IF;
  IF p ? 'billing_mode' THEN f.billing_mode := nullif(p->>'billing_mode',''); END IF;
  IF p ? 'model' THEN
    IF jsonb_typeof(p->'model') <> 'object' OR length((p->'model')::text) > 12000 THEN RAISE EXCEPTION 'FRAMEWORK_INVALID'; END IF;
    f.model := jsonb_build_object('duration', left(coalesce(p->'model'->>'duration',''), 200), 'delivery', left(coalesce(p->'model'->>'delivery',''), 200),
      'participants', left(coalesce(p->'model'->>'participants',''), 200), 'programme', left(coalesce(p->'model'->>'programme',''), 8000));
  END IF;
  IF p ? 'cap_amount' THEN f.cap_amount := nullif(p->>'cap_amount','')::numeric; END IF;
  IF p ? 'cap_quantity' THEN f.cap_quantity := nullif(p->>'cap_quantity','')::numeric; END IF;
  IF p ? 'estimated_value' THEN f.estimated_value := nullif(p->>'estimated_value','')::numeric; END IF;
  IF p ? 'note' THEN f.note := nullif(left(btrim(coalesce(p->>'note','')), 2000), ''); END IF;
  UPDATE public.crm_frameworks SET organization_id = f.organization_id, name = f.name, contract_ref = f.contract_ref, valid_from = f.valid_from, valid_to = f.valid_to,
    sales_owner_id = f.sales_owner_id, production_owner_id = f.production_owner_id, service_key = f.service_key, vat_basis = f.vat_basis, vat_rate = f.vat_rate,
    vat_reason = f.vat_reason, terms = f.terms, payment_terms = f.payment_terms, billing_mode = f.billing_mode, model = f.model, cap_amount = f.cap_amount,
    cap_quantity = f.cap_quantity, estimated_value = f.estimated_value, note = f.note, updated_at = clock_timestamp() WHERE id = f.id;
  IF p ? 'prices' THEN PERFORM public.crm_framework_write_prices(f.id, 1, NULL, p->'prices'); END IF;
  RETURN f.id;
END $$;

-- Draft → active locks the commercial terms and price list; active ⇄ ended only changes whether new orders are allowed.
CREATE OR REPLACE FUNCTION public.crm_framework_set_status(p_id uuid, p_status text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE me uuid := public.crm_framework_staff(); f public.crm_frameworks;
BEGIN
  SELECT * INTO f FROM public.crm_frameworks WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'FRAMEWORK_NOT_FOUND'; END IF;
  IF p_status = 'paattynyt' THEN
    IF f.status <> 'voimassa' THEN RAISE EXCEPTION 'FRAMEWORK_NOT_ACTIVE'; END IF;
    UPDATE public.crm_frameworks SET status = 'paattynyt', closed_at = now(), updated_at = clock_timestamp() WHERE id = f.id;
    RETURN;
  END IF;
  IF p_status <> 'voimassa' OR f.status = 'voimassa' THEN RAISE EXCEPTION 'FRAMEWORK_INVALID'; END IF;
  IF f.status = 'luonnos' THEN
    IF NOT EXISTS (SELECT 1 FROM public.crm_organizations o WHERE o.id = f.organization_id AND public.crm_normalize_business_id(o.business_id) IS NOT NULL) THEN RAISE EXCEPTION 'FRAMEWORK_BUSINESS_ID'; END IF;
    IF f.valid_from IS NULL OR f.valid_to IS NULL THEN RAISE EXCEPTION 'FRAMEWORK_DATES'; END IF;
    IF f.vat_basis IS NULL OR f.vat_rate IS NULL OR (f.vat_basis = 'yleinen' AND f.vat_rate <> 25.5) OR (f.vat_basis IN ('koulutus_veroton','kaannetty') AND f.vat_rate <> 0)
       OR (f.vat_basis <> 'yleinen' AND public.crm_contract_text(f.vat_reason) = '') THEN RAISE EXCEPTION 'FRAMEWORK_VAT'; END IF;
    IF public.crm_contract_text(f.terms) = '' OR public.crm_contract_text(f.payment_terms) = '' THEN RAISE EXCEPTION 'FRAMEWORK_TERMS'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.crm_framework_prices WHERE framework_id = f.id AND version_no = 1) THEN RAISE EXCEPTION 'FRAMEWORK_PRICES_REQUIRED'; END IF;
    UPDATE public.crm_framework_prices SET valid_from = f.valid_from WHERE framework_id = f.id AND version_no = 1;
  END IF;
  UPDATE public.crm_frameworks SET status = 'voimassa', activated_at = coalesce(activated_at, now()), closed_at = NULL, updated_at = clock_timestamp() WHERE id = f.id;
END $$;

CREATE OR REPLACE FUNCTION public.crm_framework_new_prices(p_id uuid, p_valid_from date, p_lines jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE me uuid := public.crm_framework_staff(); f public.crm_frameworks; n integer; last date;
BEGIN
  SELECT * INTO f FROM public.crm_frameworks WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'FRAMEWORK_NOT_FOUND'; END IF;
  IF f.status <> 'voimassa' THEN RAISE EXCEPTION 'FRAMEWORK_NOT_ACTIVE'; END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) < 1 THEN RAISE EXCEPTION 'FRAMEWORK_PRICES_REQUIRED'; END IF;
  SELECT max(version_no), max(valid_from) INTO n, last FROM public.crm_framework_prices WHERE framework_id = f.id;
  IF p_valid_from IS NULL OR p_valid_from <= last THEN RAISE EXCEPTION 'FRAMEWORK_PRICE_DATE'; END IF;
  PERFORM public.crm_framework_write_prices(f.id, n + 1, p_valid_from, p_lines);
  UPDATE public.crm_frameworks SET updated_at = clock_timestamp() WHERE id = f.id;
  RETURN n + 1;
END $$;

CREATE OR REPLACE FUNCTION public.crm_framework_delete_draft(p_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE me uuid := public.crm_framework_staff(); f public.crm_frameworks;
BEGIN
  SELECT * INTO f FROM public.crm_frameworks WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'FRAMEWORK_NOT_FOUND'; END IF;
  IF f.status <> 'luonnos' OR f.activated_at IS NOT NULL OR EXISTS (SELECT 1 FROM public.crm_orders WHERE framework_id = f.id) THEN RAISE EXCEPTION 'FRAMEWORK_NOT_DRAFT'; END IF;
  DELETE FROM public.crm_frameworks WHERE id = f.id;
END $$;

-- A draft from an approved offer: its customer, VAT, terms and price lines become the starting point. Nothing is approved.
CREATE OR REPLACE FUNCTION public.crm_framework_from_offer(p_version uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE me uuid := public.crm_framework_staff(); v public.crm_offer_versions; o public.crm_offers; l public.booking_requests; fid uuid;
BEGIN
  SELECT * INTO v FROM public.crm_offer_versions WHERE id = p_version AND approved_at IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'FRAMEWORK_OFFER_NOT_APPROVED'; END IF;
  SELECT * INTO o FROM public.crm_offers WHERE id = v.offer_id;
  SELECT * INTO l FROM public.booking_requests WHERE id = o.lead_id;
  IF l.mt_personal THEN RAISE EXCEPTION 'FRAMEWORK_DENIED' USING ERRCODE = '42501'; END IF;
  IF v.organization_id IS NULL THEN RAISE EXCEPTION 'FRAMEWORK_CUSTOMER_REQUIRED'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-framework-offer:' || p_version, 0));
  SELECT id INTO fid FROM public.crm_frameworks WHERE source_offer_version_id = p_version;
  IF fid IS NOT NULL THEN RETURN fid; END IF;
  INSERT INTO public.crm_frameworks(organization_id, name, valid_from, sales_owner_id, production_owner_id, service_key, vat_basis, vat_rate, vat_reason, terms, payment_terms, billing_mode, model, source_offer_version_id, created_by)
  VALUES (v.organization_id, left(o.title, 200), v.starts_on,
    CASE WHEN l.owner_id IS NOT NULL AND public.staff_has_editor_role(l.owner_id) THEN l.owner_id ELSE me END, me,
    CASE WHEN coalesce(v.service_key, l.service_key) IN ('aly','osaaminen','noste','kasvu','muutosturva','hub','muu') THEN coalesce(v.service_key, l.service_key) ELSE 'osaaminen' END,
    v.vat_basis, v.vat_rate, v.vat_reason, v.terms, v.payment_terms, CASE WHEN v.billing_mode IN ('start','end') THEN v.billing_mode END,
    jsonb_build_object('duration', coalesce(substring(v.content from '(?n)^Kesto:[ \t]*([^\n]+)'), ''), 'delivery', coalesce(substring(v.content from '(?n)^Toteutustapa:[ \t]*([^\n]+)'), ''),
      'participants', coalesce(substring(v.content from '(?n)^Osallistujia:[ \t]*([^\n]+)'), ''), 'programme', left(coalesce(btrim(substring(v.content from 'Sisältö:\s*(.*)$')), ''), 8000)),
    p_version, me) RETURNING id INTO fid;
  INSERT INTO public.crm_framework_prices(framework_id, version_no, line_no, description, unit, unit_price)
  SELECT fid, 1, row_number() OVER (ORDER BY x.line_no), left(x.description, 300), 'kpl', round(x.unit_price, 2) FROM public.crm_offer_version_lines x WHERE x.version_id = v.id;
  RETURN fid;
END $$;

-- A call-off order: prices, VAT and terms come from the locked agreement; the customer's order confirmation is recorded,
-- and the order itself is created by the existing confirmation function so every order rule stays in one place.
CREATE OR REPLACE FUNCTION public.crm_framework_order(p_framework uuid, p jsonb, p_op_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE me uuid := public.crm_framework_staff(); f public.crm_frameworks; op public.crm_register_ops; h text; res jsonb; key text;
  d1 date; d2 date; ver integer; contact uuid; title text; lines jsonb := '[]'::jsonb; r jsonb; pr public.crm_framework_prices; n integer := 0; q numeric; total numeric := 0; qty numeric := 0;
  used_amount numeric; used_qty numeric; why text; content text; lead uuid; l public.booking_requests; offer uuid; vid uuid; oid uuid;
BEGIN
  IF p_op_key IS NULL OR length(p_op_key) NOT BETWEEN 8 AND 100 THEN RAISE EXCEPTION 'OP_KEY_REQUIRED'; END IF;
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'FRAMEWORK_INVALID'; END IF;
  h := md5(concat_ws('|', 'framework_order', p_framework, p::text));
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-register-op:' || p_op_key, 0));
  SELECT * INTO op FROM public.crm_register_ops WHERE op_key = p_op_key;
  IF FOUND THEN
    IF op.request_hash = h AND op.actor_id = me THEN RETURN op.result || jsonb_build_object('replayed', true); END IF;
    RAISE EXCEPTION 'OP_KEY_REUSED' USING ERRCODE = '23505';
  END IF;
  key := 'fw:' || md5(p_op_key);
  SELECT * INTO f FROM public.crm_frameworks WHERE id = p_framework FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'FRAMEWORK_NOT_FOUND'; END IF;
  IF f.status <> 'voimassa' THEN RAISE EXCEPTION 'FRAMEWORK_NOT_ACTIVE'; END IF;
  d1 := nullif(p->>'starts_on','')::date; d2 := nullif(p->>'ends_on','')::date;
  IF d1 IS NULL OR d2 IS NULL OR d2 < d1 THEN RAISE EXCEPTION 'ORDER_DATES_INVALID'; END IF;
  contact := nullif(p->>'contact_id','')::uuid;
  IF contact IS NULL OR NOT EXISTS (SELECT 1 FROM public.crm_contacts WHERE id = contact AND organization_id = f.organization_id) THEN RAISE EXCEPTION 'CONTACT_NOT_LINKED'; END IF;
  title := btrim(coalesce(p->>'title',''));
  IF length(title) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'FRAMEWORK_ORDER_TITLE'; END IF;
  IF coalesce(p->>'approval_method','') NOT IN ('sahkoposti','allekirjoitus','suullinen_muistio') OR public.crm_contract_text(p->>'approval_note') = '' THEN RAISE EXCEPTION 'ORDER_APPROVAL_REQUIRED'; END IF;
  -- The price list in force on the first training day.
  SELECT coalesce((SELECT max(version_no) FROM public.crm_framework_prices WHERE framework_id = f.id AND valid_from <= d1), (SELECT min(version_no) FROM public.crm_framework_prices WHERE framework_id = f.id)) INTO ver;
  IF ver IS NULL THEN RAISE EXCEPTION 'FRAMEWORK_PRICES_REQUIRED'; END IF;
  IF (p->>'price_version')::integer IS DISTINCT FROM ver THEN RAISE EXCEPTION 'FRAMEWORK_PRICES_CHANGED' USING ERRCODE = '40001'; END IF;
  IF jsonb_typeof(p->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'lines') NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'ORDER_LINES_REQUIRED'; END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(p->'lines') LOOP
    IF jsonb_typeof(r->'quantity') IS DISTINCT FROM 'number' OR jsonb_typeof(r->'line_no') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'ORDER_LINE_INVALID'; END IF;
    q := (r->>'quantity')::numeric;
    SELECT * INTO pr FROM public.crm_framework_prices WHERE framework_id = f.id AND version_no = ver AND line_no = (r->>'line_no')::integer;
    IF NOT FOUND OR q <= 0 OR q > 100000 THEN RAISE EXCEPTION 'ORDER_LINE_INVALID'; END IF;
    n := n + 1; total := total + q * pr.unit_price; qty := qty + q;
    lines := lines || jsonb_build_array(jsonb_build_object('line_no', n, 'description', pr.description || ' (' || pr.unit || ')', 'quantity', q, 'unit_price', pr.unit_price));
  END LOOP;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p->'lines') x GROUP BY x->>'line_no' HAVING count(*) > 1) THEN RAISE EXCEPTION 'ORDER_LINE_INVALID'; END IF;
  total := round(total, 2);
  IF total <= 0 THEN RAISE EXCEPTION 'AMOUNT_REQUIRED'; END IF;
  why := nullif(left(btrim(coalesce(p->>'exception','')), 1000), '');
  IF d1 < f.valid_from OR d2 > f.valid_to THEN
    IF why IS NULL THEN RAISE EXCEPTION 'FRAMEWORK_OUTSIDE_VALIDITY'; END IF;
  END IF;
  SELECT coalesce(sum(o.total_net), 0), coalesce(sum((SELECT sum(x.quantity) FROM public.crm_order_lines x WHERE x.order_id = o.id)), 0) INTO used_amount, used_qty
    FROM public.crm_orders o WHERE o.framework_id = f.id AND o.cancelled_at IS NULL;
  IF (f.cap_amount IS NOT NULL AND used_amount + total > f.cap_amount) OR (f.cap_quantity IS NOT NULL AND used_qty + qty > f.cap_quantity) THEN
    IF why IS NULL THEN RAISE EXCEPTION 'FRAMEWORK_CAP_EXCEEDED'; END IF;
  ELSIF NOT (d1 < f.valid_from OR d2 > f.valid_to) THEN why := NULL;
  END IF;
  content := concat_ws(E'\n', 'Palvelu: ' || title,
    'Puitesopimus: ' || f.name || coalesce(' (' || f.contract_ref || ')', ''),
    'Toteutuksia: 1',
    'Kesto: ' || nullif(f.model->>'duration', ''), 'Toteutustapa: ' || nullif(f.model->>'delivery', ''), 'Osallistujia: ' || nullif(f.model->>'participants', ''),
    'Muut toiveet: ' || nullif(left(regexp_replace(btrim(coalesce(p->>'note','')), '\s+', ' ', 'g'), 1000), ''),
    E'\nSisältö:\n' || coalesce(nullif(f.model->>'programme', ''), title));
  lead := public.crm_create_customer_sales_work(f.organization_id, contact, title, f.service_key, total, f.sales_owner_id, key);
  SELECT * INTO l FROM public.booking_requests WHERE id = lead;
  IF l.organization_id IS DISTINCT FROM f.organization_id OR l.contact_id IS DISTINCT FROM contact THEN RAISE EXCEPTION 'FRAMEWORK_CUSTOMER_LINK'; END IF;
  INSERT INTO public.crm_offers(lead_id, title, amount, probability, expected_close, status, created_by) VALUES (lead, title, total, 100, current_date, 'accepted', me) RETURNING id INTO offer;
  INSERT INTO public.crm_offer_versions(offer_id, version_no, organization_id, contact_id, service_key, content, vat_rate, vat_basis, vat_reason, starts_on, ends_on, terms, payment_terms, billing_mode)
  VALUES (offer, 1, f.organization_id, contact, f.service_key, content, f.vat_rate, f.vat_basis, f.vat_reason, d1, d2, f.terms, f.payment_terms, f.billing_mode) RETURNING id INTO vid;
  INSERT INTO public.crm_offer_version_lines(version_id, line_no, description, quantity, unit_price)
  SELECT vid, (x->>'line_no')::integer, x->>'description', (x->>'quantity')::numeric, (x->>'unit_price')::numeric FROM jsonb_array_elements(lines) x;
  UPDATE public.crm_offer_versions SET approved_at = now(), approval_method = p->>'approval_method', approval_note = btrim(p->>'approval_note') WHERE id = vid;
  oid := public.crm_confirm_company_order(lead, offer, content, total, f.vat_basis, d1, d2, f.terms, f.payment_terms, p->>'approval_method', btrim(p->>'approval_note'), key || ':o',
    vid, f.vat_rate, f.vat_reason, lines, f.billing_mode, '[]'::jsonb, false, NULL, NULL, f.organization_id, contact);
  UPDATE public.crm_orders SET framework_id = f.id, framework_price_version = ver, framework_exception = why WHERE id = oid;
  res := jsonb_build_object('order_id', oid, 'lead_id', lead, 'offer_id', offer, 'total_net', total);
  INSERT INTO public.crm_register_ops(op_key, kind, request_hash, result, actor_id) VALUES (p_op_key, 'framework_order', h, res, me);
  RETURN res;
END $$;

REVOKE ALL ON FUNCTION public.crm_framework_staff(), public.crm_framework_save(uuid, jsonb, timestamptz), public.crm_framework_set_status(uuid, text), public.crm_framework_new_prices(uuid, date, jsonb),
  public.crm_framework_delete_draft(uuid), public.crm_framework_from_offer(uuid), public.crm_framework_order(uuid, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.crm_framework_staff() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.crm_framework_save(uuid, jsonb, timestamptz), public.crm_framework_set_status(uuid, text), public.crm_framework_new_prices(uuid, date, jsonb),
  public.crm_framework_delete_draft(uuid), public.crm_framework_from_offer(uuid), public.crm_framework_order(uuid, jsonb, text) TO authenticated;