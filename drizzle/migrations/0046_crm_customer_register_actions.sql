CREATE TABLE public.crm_register_ops (
  op_key text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('organization','contact')),
  request_hash text NOT NULL,
  result jsonb NOT NULL,
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.crm_register_ops TO service_role;
ALTER TABLE public.crm_register_ops ENABLE ROW LEVEL SECURITY;

-- Internal: validated contact + affiliation insert shared by the create functions (not client-callable).
CREATE OR REPLACE FUNCTION public.crm_insert_contact_core(p_org uuid, p jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_name text := btrim(coalesce(p->>'name',''));
  v_email text := lower(btrim(coalesce(p->>'email','')));
  v_phone text := nullif(btrim(coalesce(p->>'phone','')),'');
  v_title text := nullif(btrim(coalesce(p->>'job_title','')),'');
  v_roles text[]; existing uuid; new_id uuid;
BEGIN
  IF v_name = '' THEN RAISE EXCEPTION 'CONTACT_NAME_REQUIRED' USING ERRCODE='22023'; END IF;
  IF length(v_name) > 160 OR length(v_email) > 254 OR length(coalesce(v_phone,'')) > 40 OR length(coalesce(v_title,'')) > 160 THEN RAISE EXCEPTION 'FIELD_TOO_LONG' USING ERRCODE='22023'; END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'CONTACT_EMAIL_REQUIRED' USING ERRCODE='22023'; END IF;
  SELECT coalesce(array_agg(DISTINCT x ORDER BY x), '{}') INTO v_roles FROM jsonb_array_elements_text(coalesce(p->'roles','[]'::jsonb)) x;
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-contact:' || p_org || ':' || v_email, 0));
  SELECT id INTO existing FROM public.crm_contacts WHERE organization_id = p_org AND lower(email) = v_email;
  IF existing IS NOT NULL THEN RAISE EXCEPTION 'CONTACT_EXISTS' USING DETAIL = existing::text, ERRCODE='23505'; END IF;
  INSERT INTO public.crm_contacts(organization_id, name, email, phone) VALUES (p_org, v_name, v_email, v_phone) RETURNING id INTO new_id;
  INSERT INTO public.crm_contact_affiliations(contact_id, organization_id, job_title, roles, is_key_person)
  VALUES (new_id, p_org, v_title, v_roles, coalesce((p->>'is_key_person')::boolean, false));
  RETURN new_id;
END $$;
REVOKE ALL ON FUNCTION public.crm_insert_contact_core(uuid, jsonb) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_insert_contact_core(uuid, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.crm_create_organization(p_name text, p_business_id text, p_owner_id uuid, p_contact jsonb, p_op_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); op public.crm_register_ops; h text; bid text; v_name text := btrim(coalesce(p_name,'')); existing uuid; org uuid; con uuid; res jsonb;
BEGIN
  IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE='42501'; END IF;
  IF p_op_key IS NULL OR length(p_op_key) NOT BETWEEN 8 AND 100 THEN RAISE EXCEPTION 'OP_KEY_REQUIRED'; END IF;
  h := md5(concat_ws('|', 'organization', v_name, public.crm_normalize_business_id(p_business_id), p_owner_id, coalesce(p_contact::text,'')));
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-register-op:' || p_op_key, 0));
  SELECT * INTO op FROM public.crm_register_ops WHERE op_key = p_op_key;
  IF FOUND THEN
    IF op.request_hash = h AND op.actor_id = me THEN RETURN op.result || jsonb_build_object('replayed', true); END IF;
    RAISE EXCEPTION 'OP_KEY_REUSED' USING ERRCODE='23505';
  END IF;
  IF v_name = '' THEN RAISE EXCEPTION 'ORGANIZATION_NAME_REQUIRED' USING ERRCODE='22023'; END IF;
  IF length(v_name) > 200 THEN RAISE EXCEPTION 'FIELD_TOO_LONG' USING ERRCODE='22023'; END IF;
  bid := public.crm_normalize_business_id(p_business_id);
  IF bid IS NULL THEN RAISE EXCEPTION 'INVALID_BUSINESS_ID' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-business-id:' || bid, 0));
  SELECT id INTO existing FROM public.crm_organizations WHERE business_id = bid;
  IF existing IS NOT NULL THEN RAISE EXCEPTION 'ORGANIZATION_EXISTS' USING DETAIL = existing::text, ERRCODE='23505'; END IF;
  INSERT INTO public.crm_organizations(name, business_id, owner_id) VALUES (v_name, bid, p_owner_id) RETURNING id INTO org;
  IF p_contact IS NOT NULL AND (btrim(coalesce(p_contact->>'name','')) <> '' OR btrim(coalesce(p_contact->>'email','')) <> '') THEN
    con := public.crm_insert_contact_core(org, p_contact);
  END IF;
  res := jsonb_build_object('organization_id', org, 'contact_id', con);
  INSERT INTO public.crm_register_ops(op_key, kind, request_hash, result, actor_id) VALUES (p_op_key, 'organization', h, res, me);
  RETURN res;
END $$;
REVOKE ALL ON FUNCTION public.crm_create_organization(text, text, uuid, jsonb, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_create_organization(text, text, uuid, jsonb, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.crm_create_contact(p_organization_id uuid, p jsonb, p_op_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); op public.crm_register_ops; h text; con uuid; res jsonb;
BEGIN
  IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE='42501'; END IF;
  IF p_op_key IS NULL OR length(p_op_key) NOT BETWEEN 8 AND 100 THEN RAISE EXCEPTION 'OP_KEY_REQUIRED'; END IF;
  h := md5(concat_ws('|', 'contact', p_organization_id, coalesce(p::text,'')));
  PERFORM pg_advisory_xact_lock(hashtextextended('crm-register-op:' || p_op_key, 0));
  SELECT * INTO op FROM public.crm_register_ops WHERE op_key = p_op_key;
  IF FOUND THEN
    IF op.request_hash = h AND op.actor_id = me THEN RETURN op.result || jsonb_build_object('replayed', true); END IF;
    RAISE EXCEPTION 'OP_KEY_REUSED' USING ERRCODE='23505';
  END IF;
  PERFORM 1 FROM public.crm_organizations WHERE id = p_organization_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  con := public.crm_insert_contact_core(p_organization_id, coalesce(p, '{}'::jsonb));
  res := jsonb_build_object('organization_id', p_organization_id, 'contact_id', con);
  INSERT INTO public.crm_register_ops(op_key, kind, request_hash, result, actor_id) VALUES (p_op_key, 'contact', h, res, me);
  RETURN res;
END $$;
REVOKE ALL ON FUNCTION public.crm_create_contact(uuid, jsonb, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_create_contact(uuid, jsonb, text) TO authenticated, service_role;

-- Name and business ID of an organisation with contract history stay fixed, also for direct table updates.
CREATE OR REPLACE FUNCTION public.crm_guard_organization()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.business_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.business_id IS DISTINCT FROM OLD.business_id) THEN
    NEW.business_id := public.crm_normalize_business_id(NEW.business_id);
    IF NEW.business_id IS NULL THEN RAISE EXCEPTION 'INVALID_BUSINESS_ID' USING ERRCODE = '22023'; END IF;
  END IF;
  IF NEW.owner_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.owner_id IS DISTINCT FROM OLD.owner_id)
     AND NOT public.staff_has_editor_role(NEW.owner_id) THEN
    RAISE EXCEPTION 'INVALID_ACCOUNT_OWNER' USING ERRCODE = '22023';
  END IF;
  NEW.name := trim(NEW.name);
  IF TG_OP = 'UPDATE' AND (NEW.name IS DISTINCT FROM OLD.name OR NEW.business_id IS DISTINCT FROM OLD.business_id)
     AND (EXISTS (SELECT 1 FROM public.crm_orders WHERE organization_id = OLD.id)
          OR EXISTS (SELECT 1 FROM public.crm_offer_versions WHERE organization_id = OLD.id AND approved_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'ORGANIZATION_HISTORY_LOCKED' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.crm_update_organization(p_id uuid, p_expected_updated_at timestamptz, p_name text, p_business_id text, p_owner_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); o public.crm_organizations; v_name text := btrim(coalesce(p_name,'')); bid text; existing uuid;
BEGIN
  IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE='42501'; END IF;
  SELECT * INTO o FROM public.crm_organizations WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  IF p_expected_updated_at IS NULL OR o.updated_at <> p_expected_updated_at THEN RAISE EXCEPTION 'ORGANIZATION_CHANGED' USING ERRCODE='40001'; END IF;
  IF v_name = '' THEN RAISE EXCEPTION 'ORGANIZATION_NAME_REQUIRED' USING ERRCODE='22023'; END IF;
  IF length(v_name) > 200 THEN RAISE EXCEPTION 'FIELD_TOO_LONG' USING ERRCODE='22023'; END IF;
  bid := public.crm_normalize_business_id(p_business_id);
  IF bid IS NULL THEN RAISE EXCEPTION 'INVALID_BUSINESS_ID' USING ERRCODE='22023'; END IF;
  IF bid IS DISTINCT FROM o.business_id THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('crm-business-id:' || bid, 0));
    SELECT id INTO existing FROM public.crm_organizations WHERE business_id = bid AND id <> o.id;
    IF existing IS NOT NULL THEN RAISE EXCEPTION 'ORGANIZATION_EXISTS' USING DETAIL = existing::text, ERRCODE='23505'; END IF;
  END IF;
  UPDATE public.crm_organizations SET name = v_name, business_id = bid, owner_id = p_owner_id WHERE id = o.id;
  RETURN jsonb_build_object('id', o.id, 'updated_at', (SELECT updated_at FROM public.crm_organizations WHERE id = o.id));
END $$;
REVOKE ALL ON FUNCTION public.crm_update_organization(uuid, timestamptz, text, text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_update_organization(uuid, timestamptz, text, text, uuid) TO authenticated, service_role;

-- New sales work for a known customer: created and linked in one transaction through the existing commands.
CREATE OR REPLACE FUNCTION public.crm_create_customer_sales_work(p_organization_id uuid, p_contact_id uuid, p_title text, p_service_key text, p_deal_value numeric, p_owner_id uuid, p_op_key text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid(); org public.crm_organizations; c public.crm_contacts; lead uuid; l public.booking_requests;
BEGIN
  IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE='42501'; END IF;
  IF p_op_key IS NULL OR length(p_op_key) NOT BETWEEN 8 AND 60 THEN RAISE EXCEPTION 'OP_KEY_REQUIRED'; END IF;
  SELECT * INTO org FROM public.crm_organizations WHERE id = p_organization_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORGANIZATION_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  IF p_contact_id IS NOT NULL THEN
    SELECT * INTO c FROM public.crm_contacts WHERE id = p_contact_id AND organization_id = org.id;
    IF NOT FOUND THEN RAISE EXCEPTION 'CONTACT_ORGANIZATION_MISMATCH' USING ERRCODE='23514'; END IF;
  END IF;
  lead := public.crm_create_sales_work(p_title, org.name, c.name, c.email, c.phone, p_service_key, p_deal_value, p_owner_id, p_op_key);
  SELECT * INTO l FROM public.booking_requests WHERE id = lead;
  IF l.organization_id IS NULL THEN
    PERFORM public.crm_link_lead_customer(lead, NULL, NULL, org.id, NULL, NULL, p_contact_id, NULL, NULL, NULL, p_op_key || ':link');
  ELSIF l.organization_id IS DISTINCT FROM org.id THEN
    RAISE EXCEPTION 'OP_KEY_REUSED' USING ERRCODE='23505';
  END IF;
  RETURN lead;
END $$;
REVOKE ALL ON FUNCTION public.crm_create_customer_sales_work(uuid, uuid, text, text, numeric, uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_create_customer_sales_work(uuid, uuid, text, text, numeric, uuid, text) TO authenticated, service_role;