-- 1. Severa number unique per sales work (empty allowed)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.booking_requests WHERE nullif(btrim(severa_number), '') IS NOT NULL GROUP BY btrim(severa_number) HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'SEVERA_NUMBER_DUPLICATES: two sales works share a Severa number; resolve before applying';
  END IF;
END $$;
CREATE UNIQUE INDEX booking_requests_severa_number_uidx ON public.booking_requests (btrim(severa_number)) WHERE nullif(btrim(severa_number), '') IS NOT NULL;

CREATE OR REPLACE FUNCTION public.crm_set_severa_number(p_lead uuid, p_number text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE l record; v text := nullif(btrim(coalesce(p_number, '')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'SALES_WORK_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  SELECT * INTO l FROM public.booking_requests WHERE id = p_lead FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SALES_WORK_NOT_FOUND'; END IF;
  IF l.mt_personal THEN RAISE EXCEPTION 'SALES_WORK_PERSONAL'; END IF;
  IF length(v) > 30 THEN RAISE EXCEPTION 'SALES_WORK_FIELD_TOO_LONG'; END IF;
  IF v IS NOT NULL AND EXISTS (SELECT 1 FROM public.booking_requests WHERE btrim(severa_number) = v AND id <> p_lead) THEN RAISE EXCEPTION 'SALES_WORK_SEVERA_TAKEN'; END IF;
  IF v IS DISTINCT FROM l.severa_number THEN
    BEGIN
      UPDATE public.booking_requests SET severa_number = v WHERE id = p_lead;
    EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'SALES_WORK_SEVERA_TAKEN';
    END;
  END IF;
END $$;

-- 2. Severa numbers of a framework agreement: several per agreement, each number on one agreement only
CREATE TABLE public.crm_framework_severa_numbers (
  severa_number text PRIMARY KEY CHECK (severa_number = btrim(severa_number) AND length(severa_number) BETWEEN 1 AND 30),
  framework_id uuid NOT NULL REFERENCES public.crm_frameworks(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crm_framework_severa_numbers_framework_idx ON public.crm_framework_severa_numbers (framework_id);
COMMENT ON TABLE public.crm_framework_severa_numbers IS 'Optional Severa project numbers of a framework agreement; written only through crm_framework_save.';
GRANT SELECT ON public.crm_framework_severa_numbers TO authenticated;
GRANT ALL ON public.crm_framework_severa_numbers TO service_role;
ALTER TABLE public.crm_framework_severa_numbers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read framework severa numbers" ON public.crm_framework_severa_numbers FOR SELECT TO authenticated USING ((select public.is_editor_or_admin((select auth.uid()))));

CREATE OR REPLACE FUNCTION public.crm_framework_save(p_id uuid, p jsonb, p_expected timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE me uuid := public.crm_framework_staff(); f record; draft boolean; k text; t text; nums text[];
BEGIN
  IF p_id IS NULL OR p IS NULL OR jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'FRAMEWORK_INVALID'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-framework:' || p_id, 0));
  SELECT * INTO f FROM public.crm_frameworks WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    IF NOT EXISTS (SELECT 1 FROM public.crm_organizations WHERE id = (p->>'organization_id')::uuid) THEN RAISE EXCEPTION 'FRAMEWORK_CUSTOMER_REQUIRED'; END IF;
    IF length(btrim(coalesce(p->>'name',''))) NOT BETWEEN 2 AND 200 THEN RAISE EXCEPTION 'FRAMEWORK_NAME'; END IF;
    INSERT INTO public.crm_frameworks(id, organization_id, name, sales_owner_id, production_owner_id, created_by)
    VALUES (p_id, (p->>'organization_id')::uuid, btrim(p->>'name'), me, me, me) RETURNING * INTO f;
  ELSIF p_expected IS NOT NULL AND f.updated_at <> p_expected THEN RAISE EXCEPTION 'FRAMEWORK_STALE' USING ERRCODE = 'P0001';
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
  IF p ? 'severa_numbers' THEN
    IF jsonb_typeof(p->'severa_numbers') <> 'array' THEN RAISE EXCEPTION 'FRAMEWORK_SEVERA_INVALID'; END IF;
    SELECT coalesce(array_agg(DISTINCT btrim(x)), '{}') INTO nums FROM jsonb_array_elements_text(p->'severa_numbers') x WHERE btrim(x) <> '';
    IF cardinality(nums) > 10 OR EXISTS (SELECT 1 FROM unnest(nums) n WHERE length(n) > 30) THEN RAISE EXCEPTION 'FRAMEWORK_SEVERA_INVALID'; END IF;
    IF EXISTS (SELECT 1 FROM public.crm_framework_severa_numbers s WHERE s.severa_number = ANY(nums) AND s.framework_id <> f.id) THEN RAISE EXCEPTION 'FRAMEWORK_SEVERA_TAKEN'; END IF;
    DELETE FROM public.crm_framework_severa_numbers s WHERE s.framework_id = f.id AND NOT (s.severa_number = ANY(nums));
    INSERT INTO public.crm_framework_severa_numbers(severa_number, framework_id) SELECT n, f.id FROM unnest(nums) n ON CONFLICT DO NOTHING;
    IF (SELECT count(*) FROM public.crm_framework_severa_numbers s WHERE s.framework_id = f.id) <> cardinality(nums) THEN RAISE EXCEPTION 'FRAMEWORK_SEVERA_TAKEN'; END IF;
  END IF;
  IF p ? 'prices' THEN PERFORM public.crm_framework_write_prices(f.id, 1, NULL, p->'prices'); END IF;
  RETURN f.id;
END $function$;

-- 3. Sales work accepts the service area Noste
CREATE OR REPLACE FUNCTION public.crm_create_sales_work(p_title text, p_organization text, p_contact_name text, p_email text, p_phone text, p_service_key text, p_deal_value numeric, p_owner_id uuid, p_op_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := auth.uid(); existing record; new_id uuid;
  v_title text := nullif(trim(coalesce(p_title,'')),'');
  v_org text := nullif(trim(coalesce(p_organization,'')),'');
  v_name text := nullif(trim(coalesce(p_contact_name,'')),'');
  v_email text := lower(trim(coalesce(p_email,'')));
  v_phone text := nullif(trim(coalesce(p_phone,'')),'');
  v_service text := coalesce(nullif(p_service_key,''),'muu');
BEGIN
  IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE='42501'; END IF;
  IF p_op_key IS NULL OR length(p_op_key) NOT BETWEEN 8 AND 100 THEN RAISE EXCEPTION 'OP_KEY_REQUIRED'; END IF;
  SELECT * INTO existing FROM public.crm_sales_work_ops WHERE op_key = p_op_key;
  IF FOUND THEN
    IF existing.created_by <> me THEN RAISE EXCEPTION 'OP_KEY_REUSED'; END IF;
    RETURN existing.lead_id;
  END IF;
  IF v_title IS NULL OR length(v_title) > 200 THEN RAISE EXCEPTION 'TITLE_REQUIRED'; END IF;
  IF v_org IS NULL AND v_name IS NULL THEN RAISE EXCEPTION 'CUSTOMER_REQUIRED'; END IF;
  IF length(coalesce(v_org,'')) > 200 OR length(coalesce(v_name,'')) > 200 OR length(coalesce(v_phone,'')) > 50 OR length(v_email) > 254 THEN RAISE EXCEPTION 'FIELD_TOO_LONG'; END IF;
  IF v_email <> '' AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'EMAIL_INVALID'; END IF;
  IF v_service NOT IN ('muutosturva','aly','kasvu','hub','osaaminen','noste','muu') THEN RAISE EXCEPTION 'SERVICE_INVALID'; END IF;
  IF p_deal_value IS NOT NULL AND (p_deal_value < 0 OR p_deal_value > 100000000) THEN RAISE EXCEPTION 'VALUE_INVALID'; END IF;

  INSERT INTO public.booking_requests(name, email, phone, organization, meeting_format, message, source, service_key, deal_value, owner_id, status)
  VALUES (coalesce(v_name, v_org), v_email, v_phone, v_org, 'muu', v_title, 'manual', v_service, p_deal_value, coalesce(p_owner_id, me), 'uusi')
  RETURNING id INTO new_id;

  INSERT INTO public.crm_sales_work_ops(op_key, lead_id, created_by) VALUES (p_op_key, new_id, me);
  RETURN new_id;
END $function$;
