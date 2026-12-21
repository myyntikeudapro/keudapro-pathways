-- Pause: no new products and no new product numbers until the confirmed Severa matching list is imported.
CREATE OR REPLACE FUNCTION public.cat_product_create_paused() RETURNS trigger
LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  RAISE EXCEPTION 'CAT_PRODUCT_CREATE_PAUSED';
END $$;
REVOKE ALL ON FUNCTION public.cat_product_create_paused() FROM PUBLIC, anon, authenticated;

-- Named to sort before every other trigger, so the refusal comes before a number is drawn (sequences do not roll back).
DROP TRIGGER IF EXISTS aa_cat_product_create_paused ON public.cat_products;
CREATE TRIGGER aa_cat_product_create_paused BEFORE INSERT ON public.cat_products
FOR EACH ROW EXECUTE FUNCTION public.cat_product_create_paused();

CREATE OR REPLACE FUNCTION public.cat_product_class_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v text := nullif(btrim(coalesce(NEW.netvisor_product_code, '')), '');
BEGIN
  IF TG_OP = 'INSERT' THEN RAISE EXCEPTION 'CAT_PRODUCT_CREATE_PAUSED'; END IF;
  IF v IS NOT NULL THEN
    IF v !~ '^[0-9]{1,3}$' OR v::integer NOT BETWEEN 1 AND 601 THEN RAISE EXCEPTION 'CAT_PRODUCT_CODE_RANGE'; END IF;
    v := v::integer::text;
    IF EXISTS (SELECT 1 FROM public.cat_products WHERE product_code = v AND id <> NEW.id) THEN RAISE EXCEPTION 'CAT_PRODUCT_CODE_TAKEN'; END IF;
    NEW.netvisor_product_code := v;
    NEW.product_code := v;
  ELSE
    NEW.netvisor_product_code := NULL;
    IF OLD.product_code ~ '^[0-9]+$' AND OLD.product_code::integer >= 602 THEN NEW.product_code := OLD.product_code;
    ELSE RAISE EXCEPTION 'CAT_PRODUCT_NUMBER_PAUSED'; END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cat_product_class_guard() FROM PUBLIC, anon, authenticated;

COMMENT ON TRIGGER aa_cat_product_create_paused ON public.cat_products IS 'Pause 21.12.2026: no new products or product numbers until the confirmed Severa matching list is imported. Lift only on the owner''s confirmation.';