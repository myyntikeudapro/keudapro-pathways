CREATE OR REPLACE FUNCTION public.crm_sales_work_update_basics(p_lead uuid, p_organization text, p_contact_name text, p_email text, p_phone text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  me uuid := auth.uid(); l public.booking_requests;
  v_org text := nullif(trim(coalesce(p_organization,'')),'');
  v_name text := nullif(trim(coalesce(p_contact_name,'')),'');
  v_email text := lower(trim(coalesce(p_email,'')));
  v_phone text := nullif(trim(coalesce(p_phone,'')),'');
BEGIN
  IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'SALES_WORK_FORBIDDEN' USING ERRCODE='42501'; END IF;
  SELECT * INTO l FROM public.booking_requests WHERE id = p_lead FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SALES_WORK_NOT_FOUND'; END IF;
  IF l.mt_personal THEN RAISE EXCEPTION 'SALES_WORK_PERSONAL'; END IF;
  IF v_org IS NULL AND v_name IS NULL THEN RAISE EXCEPTION 'SALES_WORK_CUSTOMER_REQUIRED'; END IF;
  IF length(coalesce(v_org,'')) > 200 OR length(coalesce(v_name,'')) > 200 OR length(coalesce(v_phone,'')) > 50 OR length(v_email) > 254 THEN RAISE EXCEPTION 'SALES_WORK_FIELD_TOO_LONG'; END IF;
  IF v_email <> '' AND v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'SALES_WORK_EMAIL_INVALID'; END IF;
  -- Linked data belongs to the customer register; this card may not drift from it.
  IF l.organization_id IS NOT NULL AND v_org IS DISTINCT FROM nullif(trim(coalesce(l.organization,'')),'') THEN RAISE EXCEPTION 'SALES_WORK_ORG_LINKED'; END IF;
  IF l.contact_id IS NOT NULL AND (coalesce(v_name, v_org) IS DISTINCT FROM l.name OR v_email IS DISTINCT FROM lower(trim(coalesce(l.email,'')))) THEN RAISE EXCEPTION 'SALES_WORK_CONTACT_LINKED'; END IF;
  UPDATE public.booking_requests SET organization = v_org, name = coalesce(v_name, v_org), email = v_email, phone = v_phone WHERE id = l.id;
END $$;

CREATE OR REPLACE FUNCTION public.crm_sales_work_delete(p_lead uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE me uuid := auth.uid(); l public.booking_requests;
BEGIN
  IF me IS NULL OR NOT public.is_editor_or_admin(me) THEN RAISE EXCEPTION 'SALES_WORK_FORBIDDEN' USING ERRCODE='42501'; END IF;
  SELECT * INTO l FROM public.booking_requests WHERE id = p_lead FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SALES_WORK_NOT_FOUND'; END IF;
  IF l.mt_personal THEN RAISE EXCEPTION 'SALES_WORK_PERSONAL'; END IF;
  IF l.source IS DISTINCT FROM 'manual' OR NOT EXISTS (SELECT 1 FROM public.crm_sales_work_ops WHERE lead_id = l.id) THEN RAISE EXCEPTION 'SALES_WORK_NOT_MANUAL'; END IF;
  IF EXISTS (SELECT 1 FROM public.crm_offers WHERE lead_id = l.id) THEN RAISE EXCEPTION 'SALES_WORK_HAS_OFFER'; END IF;
  IF EXISTS (SELECT 1 FROM public.crm_orders WHERE lead_id = l.id) THEN RAISE EXCEPTION 'SALES_WORK_HAS_ORDER'; END IF;
  IF l.company_programme_id IS NOT NULL OR EXISTS (SELECT 1 FROM public.prod_programme_versions WHERE case_lead_id = l.id) OR EXISTS (SELECT 1 FROM public.prod_training_resources WHERE case_lead_id = l.id) THEN RAISE EXCEPTION 'SALES_WORK_HAS_PROGRAMME'; END IF;
  IF EXISTS (SELECT 1 FROM public.crm_interactions WHERE lead_id = l.id) THEN RAISE EXCEPTION 'SALES_WORK_HAS_HISTORY'; END IF;
  IF EXISTS (SELECT 1 FROM public.crm_files WHERE lead_id = l.id) OR EXISTS (SELECT 1 FROM public.crm_source_documents WHERE lead_id = l.id) THEN RAISE EXCEPTION 'SALES_WORK_HAS_FILES'; END IF;
  DELETE FROM public.crm_customer_link_ops WHERE lead_id = l.id;
  DELETE FROM public.booking_requests WHERE id = l.id;
  INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
  VALUES ('booking_requests', l.id, 'sales_work_deleted', me, jsonb_build_object('organization', l.organization, 'title', l.message, 'created_at', l.created_at));
END $$;

REVOKE ALL ON FUNCTION public.crm_sales_work_update_basics(uuid,text,text,text,text), public.crm_sales_work_delete(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_sales_work_update_basics(uuid,text,text,text,text), public.crm_sales_work_delete(uuid) TO authenticated, service_role;