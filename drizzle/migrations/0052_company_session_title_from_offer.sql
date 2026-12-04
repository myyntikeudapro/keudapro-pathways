-- The first session of a company training is named after the customer's offer instead of a generic label.
CREATE OR REPLACE FUNCTION public.company_attach_order(p_id uuid, p_order uuid, p_template text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions; result uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(7311041); v:=public.company_require(p_id,'sales'); v:=public.company_latest(p_id);
 IF NOT EXISTS(SELECT 1 FROM public.crm_orders WHERE id=p_order AND lead_id=v.case_lead_id) THEN RAISE EXCEPTION 'COMPANY_CONFIRMED_ORDER_REQUIRED'; END IF;
 SELECT id INTO result FROM public.prod_deliveries WHERE order_id=p_order FOR UPDATE;
 IF result IS NOT NULL THEN
  IF EXISTS(SELECT 1 FROM public.prod_deliveries WHERE id=result AND training_model='company' AND company_programme_id=p_id) THEN RETURN result; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.prod_deliveries WHERE id=result AND production_status='suunnittelu' AND offering_group IS NULL AND (company_programme_id IS NULL OR company_programme_id=p_id)) THEN
   RAISE EXCEPTION 'COMPANY_LEGACY_DELIVERY_REVIEW_REQUIRED';
  END IF;
 ELSE
  result:=public.prod_create_delivery(p_order,p_template,v.production_owner_id);
  IF EXISTS(SELECT 1 FROM public.prod_deliveries WHERE id=result AND (offering_group IS NOT NULL OR production_status<>'suunnittelu')) THEN RAISE EXCEPTION 'COMPANY_EXISTING_DELIVERY_CONFLICT'; END IF;
 END IF;
 UPDATE public.prod_deliveries SET training_model='company',company_programme_id=p_id WHERE id=result;
 IF NOT EXISTS(SELECT 1 FROM public.prod_sessions WHERE delivery_id=result) THEN
 INSERT INTO public.prod_sessions(delivery_id,seq,title,starts_at,ends_at) VALUES(result,1,coalesce((SELECT nullif(btrim(f.title),'') FROM public.crm_orders o JOIN public.crm_offer_versions ov ON ov.id=o.offer_version_id JOIN public.crm_offers f ON f.id=ov.offer_id WHERE o.id=p_order),'Yrityskoulutus'),(v.programme->>'startsAt')::timestamptz,(v.programme->>'endsAt')::timestamptz);
 END IF;
 RETURN result;
END $function$;