CREATE FUNCTION public.cat_netvisor_code_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.product_code IS DISTINCT FROM OLD.product_code OR NEW.netvisor_product_code IS DISTINCT FROM OLD.netvisor_product_code)
    AND EXISTS (SELECT 1 FROM public.crm_netvisor_products WHERE product_id = OLD.id) THEN
    RAISE EXCEPTION 'CAT_PRODUCT_CODE_IN_NETVISOR';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cat_netvisor_code_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER zz_cat_netvisor_code_guard BEFORE UPDATE ON public.cat_products FOR EACH ROW EXECUTE FUNCTION public.cat_netvisor_code_guard();

-- The approved code is never supplied via cat_product_* fields: protect direct writes and prevent dropping it silently.
CREATE FUNCTION public.cat_approved_code_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT public.company_is_owner(TG_RELID) THEN
    IF TG_OP = 'INSERT' AND NEW.approved_code IS NOT NULL THEN RAISE EXCEPTION 'CAT_PRODUCT_RPC_REQUIRED' USING ERRCODE = '42501'; END IF;
    IF TG_OP = 'UPDATE' AND NEW.approved_code IS DISTINCT FROM OLD.approved_code AND NEW.netvisor_product_code IS NULL THEN RAISE EXCEPTION 'CAT_PRODUCT_RPC_REQUIRED' USING ERRCODE = '42501'; END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cat_approved_code_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER ab_cat_approved_code_guard BEFORE INSERT OR UPDATE ON public.cat_products FOR EACH ROW EXECUTE FUNCTION public.cat_approved_code_guard();