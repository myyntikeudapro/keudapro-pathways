ALTER TABLE public.cat_products ADD COLUMN pricing_estimate jsonb;
COMMENT ON COLUMN public.cat_products.pricing_estimate IS 'Staff-only planning inputs; never part of public catalog or contractual price versions. Money in euro cents, percentages in basis points.';

CREATE FUNCTION public.cat_validate_pricing(p jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path=public AS $$
DECLARE k text; v jsonb; n numeric;
BEGIN
 IF p IS NULL OR p = 'null'::jsonb THEN RETURN NULL; END IF;
 IF jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'CAT_PRODUCT_PRICING'; END IF;
 FOR k,v IN SELECT * FROM jsonb_each(p) LOOP
  IF k NOT IN ('unit_cents','unit','tax','vat_bps','tax_reason','fixed_cents','variable_cents','planned_count','max_count','target_bps','note') THEN RAISE EXCEPTION 'CAT_PRODUCT_PRICING'; END IF;
  IF v = 'null'::jsonb THEN CONTINUE; END IF;
  IF k IN ('unit_cents','vat_bps','fixed_cents','variable_cents','planned_count','max_count','target_bps') THEN
   IF jsonb_typeof(v) <> 'number' THEN RAISE EXCEPTION 'CAT_PRODUCT_PRICING'; END IF;
   n := v::text::numeric;
   IF n <> trunc(n) OR n < 0 OR n > 100000000000 THEN RAISE EXCEPTION 'CAT_PRODUCT_PRICING'; END IF;
   IF k IN ('planned_count','max_count') AND (n < 1 OR n > 1000000) THEN RAISE EXCEPTION 'CAT_PRODUCT_PRICING'; END IF;
   IF k='vat_bps' AND (n <= 0 OR n > 10000) THEN RAISE EXCEPTION 'CAT_PRODUCT_PRICING'; END IF;
   IF k='target_bps' AND n >= 10000 THEN RAISE EXCEPTION 'CAT_PRODUCT_PRICING'; END IF;
  ELSE
   IF jsonb_typeof(v) <> 'string' THEN RAISE EXCEPTION 'CAT_PRODUCT_PRICING'; END IF;
   IF k='unit' AND p->>k NOT IN ('participant','group') THEN RAISE EXCEPTION 'CAT_PRODUCT_PRICING'; END IF;
   IF k='tax' AND p->>k NOT IN ('taxable','zero','exempt') THEN RAISE EXCEPTION 'CAT_PRODUCT_PRICING'; END IF;
   IF k IN ('note','tax_reason') AND length(p->>k)>1000 THEN RAISE EXCEPTION 'CAT_PRODUCT_PRICING'; END IF;
  END IF;
 END LOOP;
 IF p->>'tax' IN ('zero','exempt') THEN p := jsonb_set(p,'{vat_bps}','null'::jsonb); END IF;
 RETURN p;
END $$;
REVOKE ALL ON FUNCTION public.cat_validate_pricing(jsonb) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cat_validate_pricing(jsonb) TO service_role;

CREATE FUNCTION public.cat_pricing_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.pricing_estimate IS NOT NULL AND NOT public.company_is_owner(TG_RELID) THEN RAISE EXCEPTION 'CAT_PRODUCT_RPC_REQUIRED' USING ERRCODE='42501'; END IF;
 ELSIF NEW.pricing_estimate IS DISTINCT FROM OLD.pricing_estimate AND NOT public.company_is_owner(TG_RELID) THEN
  RAISE EXCEPTION 'CAT_PRODUCT_RPC_REQUIRED' USING ERRCODE='42501';
 END IF;
 IF NEW.pricing_estimate IS NOT NULL THEN NEW.pricing_estimate := public.cat_validate_pricing(NEW.pricing_estimate); END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cat_pricing_guard() FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.cat_pricing_guard() TO service_role;
CREATE TRIGGER cat_pricing_guard BEFORE INSERT OR UPDATE ON public.cat_products FOR EACH ROW EXECUTE FUNCTION public.cat_pricing_guard();

DO $$
DECLARE s text;
BEGIN
 s := pg_get_functiondef('public.cat_product_apply(public.cat_products,jsonb)'::regprocedure);
 IF position('  RETURN r;' in s)=0 THEN RAISE EXCEPTION 'Unexpected product apply definition'; END IF;
 EXECUTE replace(s,'  RETURN r;', '  IF p ? ''pricing_estimate'' THEN r.pricing_estimate := public.cat_validate_pricing(p->''pricing_estimate''); END IF; RETURN r;');
 s := pg_get_functiondef('public.cat_product_create(uuid,jsonb)'::regprocedure);
 IF position('status, listing_kind)' in s)=0 THEN RAISE EXCEPTION 'Unexpected product create definition'; END IF;
 s := replace(s,'status, listing_kind)', 'status, listing_kind, pricing_estimate)');
 EXECUTE replace(s,'''luonnos'', ''catalog'');', '''luonnos'', ''catalog'', r.pricing_estimate);');
 s := pg_get_functiondef('public.cat_product_update(uuid,timestamptz,jsonb)'::regprocedure);
 IF position('production_owner_id = r.production_owner_id' in s)=0 THEN RAISE EXCEPTION 'Unexpected product update definition'; END IF;
 EXECUTE replace(s,'production_owner_id = r.production_owner_id','production_owner_id = r.production_owner_id, pricing_estimate = r.pricing_estimate');
 s := pg_get_functiondef('public.cat_product_copy(uuid,uuid)'::regprocedure);
 IF position('listing_kind, copied_from_id)' in s)=0 THEN RAISE EXCEPTION 'Unexpected product copy definition'; END IF;
 s := replace(s,'listing_kind, copied_from_id)', 'listing_kind, copied_from_id, pricing_estimate)');
 EXECUTE replace(s,'''catalog'', r.id);', '''catalog'', r.id, r.pricing_estimate);');
END $$;