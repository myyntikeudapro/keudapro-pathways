ALTER TABLE public.crm_offers ADD COLUMN copied_from_offer_id uuid;

-- A copy is always a new draft: no approval, dates, billing installments or order travel with it.
CREATE OR REPLACE FUNCTION public.crm_copy_offer(p_offer uuid, p_lead uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE src public.crm_offers; tgt public.booking_requests; v public.crm_offer_versions; new_offer uuid; new_version uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE='42501'; END IF;
  SELECT * INTO src FROM public.crm_offers WHERE id=p_offer;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kopioitavaa tarjousta ei löydy'; END IF;
  SELECT * INTO tgt FROM public.booking_requests WHERE id=p_lead;
  IF NOT FOUND THEN RAISE EXCEPTION 'Myyntityötä ei löydy'; END IF;
  INSERT INTO public.crm_offers(lead_id, title, amount, expected_close, copied_from_offer_id)
  VALUES (p_lead, src.title, src.amount, current_date + 30, src.id) RETURNING id INTO new_offer;
  SELECT * INTO v FROM public.crm_offer_versions WHERE offer_id=src.id ORDER BY version_no DESC LIMIT 1;
  IF FOUND THEN
    INSERT INTO public.crm_offer_versions(offer_id, version_no, organization_id, contact_id, service_key, content, vat_rate, vat_basis, vat_reason, terms, payment_terms, billing_mode)
    VALUES (new_offer, 1,
      CASE WHEN p_lead = src.lead_id THEN v.organization_id ELSE tgt.organization_id END,
      CASE WHEN p_lead = src.lead_id THEN v.contact_id ELSE tgt.contact_id END,
      v.service_key, v.content, v.vat_rate, v.vat_basis, v.vat_reason, v.terms, v.payment_terms, v.billing_mode)
    RETURNING id INTO new_version;
    INSERT INTO public.crm_offer_version_lines(version_id, line_no, description, quantity, unit_price)
    SELECT new_version, line_no, description, quantity, unit_price FROM public.crm_offer_version_lines WHERE version_id = v.id ORDER BY line_no;
  END IF;
  RETURN new_offer;
END $function$;
REVOKE EXECUTE ON FUNCTION public.crm_copy_offer(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_copy_offer(uuid, uuid) TO authenticated, service_role;

-- A new training is named after the customer's offer; the name stays editable on the training card.
CREATE OR REPLACE FUNCTION public.prod_create_delivery(p_order_id uuid, p_template_key text, p_production_owner uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE o public.crm_orders; existing uuid; new_id uuid; prod_owner uuid; org_name text; offer_title text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE='42501'; END IF;
  SELECT * INTO o FROM public.crm_orders WHERE id=p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vahvistettua tilausta ei löydy'; END IF;
  SELECT id INTO existing FROM public.prod_deliveries WHERE order_id=p_order_id;
  IF existing IS NOT NULL THEN RETURN existing; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.prod_templates WHERE key=p_template_key) THEN RAISE EXCEPTION 'Tuntematon toteutuspohja'; END IF;
  SELECT production_owner_id INTO prod_owner FROM public.crm_production_handoffs WHERE order_id=p_order_id AND cancelled_at IS NULL ORDER BY handed_at DESC LIMIT 1;
  prod_owner := coalesce(p_production_owner, prod_owner, auth.uid());
  IF NOT public.staff_has_editor_role(prod_owner) THEN RAISE EXCEPTION 'Tuotannon vastuuhenkilöllä on oltava henkilöstön käyttöoikeus'; END IF;
  SELECT name INTO org_name FROM public.crm_organizations WHERE id=o.organization_id;
  SELECT nullif(btrim(f.title),'') INTO offer_title FROM public.crm_offer_versions ov JOIN public.crm_offers f ON f.id=ov.offer_id WHERE ov.id=o.offer_version_id;
  INSERT INTO public.prod_deliveries(order_id, template_key, title, production_owner_id, sales_owner_id, created_by)
  VALUES (o.id, p_template_key, coalesce(org_name,'Asiakas') || ' · ' || coalesce(offer_title, (SELECT name FROM public.prod_templates WHERE key=p_template_key)), prod_owner, o.owner_id, auth.uid())
  RETURNING id INTO new_id;
  INSERT INTO public.prod_tasks(delivery_id, template_task_id, code, title, scope, owner_role, anchor, offset_days, blocks_start)
  SELECT new_id, t.id, t.code, t.title, t.scope, t.owner_role, t.anchor, t.offset_days, t.blocks_start
  FROM public.prod_template_tasks t WHERE t.template_key IS NULL OR t.template_key=p_template_key ORDER BY t.scope, t.sort_order;
  INSERT INTO public.prod_billing_readiness(delivery_id) VALUES (new_id);
  PERFORM public.prod_recompute(new_id);
  RETURN new_id;
END $function$;