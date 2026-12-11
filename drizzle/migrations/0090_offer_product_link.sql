ALTER TABLE public.crm_offers ADD COLUMN product_id uuid REFERENCES public.cat_products(id);
CREATE INDEX crm_offers_product_id_idx ON public.crm_offers (product_id) WHERE product_id IS NOT NULL;
COMMENT ON COLUMN public.crm_offers.product_id IS 'Product register entry this offer is about. Not contract content: set only by crm_offer_set_product / crm_offer_create_product_draft, also after approval.';

CREATE OR REPLACE FUNCTION public.crm_offer_product_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF public.company_is_owner(TG_RELID) THEN RETURN NEW; END IF;
  IF (TG_OP = 'INSERT' AND NEW.product_id IS NOT NULL) OR (TG_OP = 'UPDATE' AND NEW.product_id IS DISTINCT FROM OLD.product_id) THEN
    RAISE EXCEPTION 'CRM_OFFER_PRODUCT_RPC' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER crm_offer_product_guard BEFORE INSERT OR UPDATE ON public.crm_offers
  FOR EACH ROW EXECUTE FUNCTION public.crm_offer_product_guard();

-- Shared entry check: staff only, offer locked, personal change-security cases excluded.
CREATE OR REPLACE FUNCTION public.crm_offer_product_require(p_offer uuid) RETURNS public.crm_offers
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o public.crm_offers;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'CRM_OFFER_PRODUCT_DENIED' USING ERRCODE = '42501'; END IF;
  SELECT * INTO o FROM public.crm_offers WHERE id = p_offer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CRM_OFFER_NOT_FOUND'; END IF;
  IF EXISTS (SELECT 1 FROM public.booking_requests l WHERE l.id = o.lead_id AND l.mt_personal) THEN RAISE EXCEPTION 'CRM_OFFER_PRODUCT_PERSONAL'; END IF;
  RETURN o;
END $$;
REVOKE ALL ON FUNCTION public.crm_offer_product_require(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.crm_offer_set_product(p_offer uuid, p_product uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o public.crm_offers; st text;
BEGIN
  o := public.crm_offer_product_require(p_offer);
  IF o.product_id IS NOT DISTINCT FROM p_product THEN RETURN; END IF;
  IF p_product IS NOT NULL THEN
    SELECT status INTO st FROM public.cat_products WHERE id = p_product;
    IF NOT FOUND THEN RAISE EXCEPTION 'CRM_OFFER_PRODUCT_NOT_FOUND'; END IF;
    IF st = 'arkistoitu' THEN RAISE EXCEPTION 'CRM_OFFER_PRODUCT_ARCHIVED'; END IF;
  END IF;
  UPDATE public.crm_offers SET product_id = p_product WHERE id = o.id;
  INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
  VALUES ('crm_offers', o.id, 'update', auth.uid(), jsonb_build_object('old', jsonb_build_object('product_id', o.product_id), 'new', jsonb_build_object('product_id', p_product)));
END $$;

CREATE OR REPLACE FUNCTION public.crm_offer_create_product_draft(p_offer uuid, p_name text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE o public.crm_offers; v public.crm_offer_versions; new_id uuid := gen_random_uuid(); f jsonb; area text;
BEGIN
  o := public.crm_offer_product_require(p_offer);
  IF o.product_id IS NOT NULL THEN RETURN o.product_id; END IF;
  SELECT * INTO v FROM public.crm_offer_versions WHERE offer_id = o.id ORDER BY version_no DESC LIMIT 1;
  area := CASE WHEN v.service_key IN ('aly','osaaminen','noste','kasvu','muutosturva','hub','muu') THEN v.service_key ELSE 'muu' END;
  f := jsonb_build_object(
    'name', coalesce(nullif(btrim(coalesce(p_name, '')), ''), o.title),
    'service_key', area,
    'description', left(coalesce(v.content, ''), 4000),
    'target_group', left(coalesce(v.delivery_details->>'target_group', ''), 500),
    'duration_text', left(coalesce(substring(v.content from '(?n)^Kesto:[ \t]*([^\n]+)'), ''), 200),
    'delivery_mode', left(coalesce(substring(v.content from '(?n)^Toteutustapa:[ \t]*([^\n]+)'), ''), 200));
  PERFORM public.cat_product_create(new_id, f);
  UPDATE public.crm_offers SET product_id = new_id WHERE id = o.id;
  INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
  VALUES ('crm_offers', o.id, 'update', auth.uid(), jsonb_build_object('old', jsonb_build_object('product_id', NULL), 'new', jsonb_build_object('product_id', new_id), 'created_product_draft', true));
  RETURN new_id;
END $$;

-- What has been offered for a product: one row per offer with its latest version. Offer prices only; never the product's own price versions.
CREATE OR REPLACE FUNCTION public.cat_product_offer_history(p_product uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'CRM_OFFER_PRODUCT_DENIED' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'offer_id', o.id, 'lead_id', o.lead_id, 'title', o.title, 'status', o.status, 'lead_status', l.status,
      'created_at', o.created_at, 'amount', o.amount,
      'customer', coalesce(org.name, nullif(l.organization, ''), l.name),
      'approved_at', v.approved_at, 'starts_on', v.starts_on,
      'participants', v.delivery_details->>'participants',
      'duration', substring(v.content from '(?n)^Kesto:[ \t]*([^\n]+)'),
      'delivery_mode', substring(v.content from '(?n)^Toteutustapa:[ \t]*([^\n]+)'),
      'lines', coalesce((SELECT jsonb_agg(jsonb_build_object('description', x.description, 'quantity', x.quantity, 'unit_price', x.unit_price) ORDER BY x.line_no)
                         FROM public.crm_offer_version_lines x WHERE x.version_id = v.id), '[]'::jsonb)
    ) ORDER BY o.created_at DESC, o.id)
    FROM public.crm_offers o
    JOIN public.booking_requests l ON l.id = o.lead_id AND NOT coalesce(l.mt_personal, false)
    LEFT JOIN LATERAL (SELECT * FROM public.crm_offer_versions vv WHERE vv.offer_id = o.id ORDER BY vv.version_no DESC LIMIT 1) v ON true
    LEFT JOIN public.crm_organizations org ON org.id = coalesce(v.organization_id, l.organization_id)
    WHERE o.product_id = p_product), '[]'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.crm_offer_set_product(uuid, uuid), public.crm_offer_create_product_draft(uuid, text), public.cat_product_offer_history(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_offer_set_product(uuid, uuid), public.crm_offer_create_product_draft(uuid, text), public.cat_product_offer_history(uuid) TO authenticated;

-- A copy keeps the product so the register shows it under the same product.
CREATE OR REPLACE FUNCTION public.crm_copy_offer(p_offer uuid, p_lead uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE src public.crm_offers; tgt public.booking_requests; v public.crm_offer_versions; new_offer uuid; new_version uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE='42501'; END IF;
  SELECT * INTO src FROM public.crm_offers WHERE id=p_offer;
  IF NOT FOUND THEN RAISE EXCEPTION 'Kopioitavaa tarjousta ei löydy'; END IF;
  SELECT * INTO tgt FROM public.booking_requests WHERE id=p_lead;
  IF NOT FOUND THEN RAISE EXCEPTION 'Myyntityötä ei löydy'; END IF;
  INSERT INTO public.crm_offers(lead_id, title, amount, expected_close, copied_from_offer_id, created_by, product_id)
  VALUES (p_lead, src.title, src.amount, current_date + 30, src.id, auth.uid(),
    CASE WHEN tgt.mt_personal THEN NULL ELSE (SELECT p.id FROM public.cat_products p WHERE p.id = src.product_id AND p.status <> 'arkistoitu') END) RETURNING id INTO new_offer;
  SELECT * INTO v FROM public.crm_offer_versions WHERE offer_id=src.id ORDER BY version_no DESC LIMIT 1;
  IF FOUND THEN
    INSERT INTO public.crm_offer_versions(offer_id, version_no, organization_id, contact_id, service_key, content, vat_rate, vat_basis, vat_reason, terms, payment_terms, billing_mode, created_by)
    VALUES (new_offer, 1,
      CASE WHEN p_lead = src.lead_id THEN v.organization_id ELSE tgt.organization_id END,
      CASE WHEN p_lead = src.lead_id THEN v.contact_id ELSE tgt.contact_id END,
      v.service_key, v.content, v.vat_rate, v.vat_basis, v.vat_reason, v.terms, v.payment_terms, v.billing_mode, auth.uid())
    RETURNING id INTO new_version;
    INSERT INTO public.crm_offer_version_lines(version_id, line_no, description, quantity, unit_price)
    SELECT new_version, line_no, description, quantity, unit_price FROM public.crm_offer_version_lines WHERE version_id = v.id ORDER BY line_no;
  END IF;
  RETURN new_offer;
END $function$;

CREATE OR REPLACE FUNCTION public.cat_product_delete_draft(p_id uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r public.cat_products;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'CAT_PRODUCT_DENIED' USING ERRCODE='42501'; END IF;
  SELECT * INTO r FROM public.cat_products WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CAT_PRODUCT_NOT_FOUND'; END IF;
  IF r.listing_kind <> 'catalog' THEN RAISE EXCEPTION 'CAT_PRODUCT_SITE_PAGE'; END IF;
  IF r.status NOT IN ('luonnos','tarkistettavana') OR r.published_at IS NOT NULL THEN RAISE EXCEPTION 'CAT_PRODUCT_NOT_DRAFT'; END IF;
  IF EXISTS (SELECT 1 FROM public.cat_offerings WHERE product_id = p_id) THEN RAISE EXCEPTION 'CAT_PRODUCT_HAS_OFFERINGS'; END IF;
  IF EXISTS (SELECT 1 FROM public.cat_price_versions WHERE product_id = p_id AND locked_at IS NOT NULL) THEN RAISE EXCEPTION 'CAT_PRODUCT_PRICE_LOCKED'; END IF;
  IF EXISTS (SELECT 1 FROM public.crm_offers WHERE product_id = p_id) THEN RAISE EXCEPTION 'CAT_PRODUCT_HAS_OFFERS'; END IF;
  DELETE FROM public.cat_price_versions WHERE product_id = p_id;
  DELETE FROM public.cat_products WHERE id = p_id;
END $function$;