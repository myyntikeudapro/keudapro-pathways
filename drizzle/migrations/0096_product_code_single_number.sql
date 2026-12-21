-- One product code: an existing Severa/Netvisor code (1–601) entered by staff, or the next number from 602.
ALTER TABLE public.cat_products DISABLE TRIGGER USER;
WITH n AS (SELECT id, row_number() OVER (ORDER BY product_code NULLS LAST, created_at, id) AS rn FROM public.cat_products)
UPDATE public.cat_products p SET product_code = (601 + n.rn)::text, netvisor_product_code = NULL FROM n WHERE p.id = n.id;
ALTER TABLE public.cat_products ENABLE TRIGGER USER;
DO $$
DECLARE c integer;
BEGIN
  SELECT count(*) INTO c FROM public.cat_products;
  PERFORM setval('public.cat_product_code_seq', 601 + c, true);
END $$;

COMMENT ON COLUMN public.cat_products.product_code IS 'The one product code, used in the workspace and in Netvisor: the staff-entered Severa code 1–601, otherwise the next number from 602 (trigger). Never typed directly.';
COMMENT ON COLUMN public.cat_products.netvisor_product_code IS 'Input only: the existing Severa/Netvisor code (1–601) staff entered for this product, or NULL for an automatically numbered product. Read product_code instead.';

CREATE OR REPLACE FUNCTION public.cat_product_class_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v text := nullif(btrim(coalesce(NEW.netvisor_product_code, '')), '');
BEGIN
  IF v IS NOT NULL THEN
    IF v !~ '^[0-9]{1,3}$' OR v::integer NOT BETWEEN 1 AND 601 THEN RAISE EXCEPTION 'CAT_PRODUCT_CODE_RANGE'; END IF;
    v := v::integer::text;
    IF EXISTS (SELECT 1 FROM public.cat_products WHERE product_code = v AND id <> NEW.id) THEN RAISE EXCEPTION 'CAT_PRODUCT_CODE_TAKEN'; END IF;
    NEW.netvisor_product_code := v;
    NEW.product_code := v;
  ELSE
    NEW.netvisor_product_code := NULL;
    IF TG_OP = 'UPDATE' AND OLD.product_code ~ '^[0-9]+$' AND OLD.product_code::integer >= 602 THEN NEW.product_code := OLD.product_code;
    ELSE NEW.product_code := nextval('public.cat_product_code_seq')::text; END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.cat_product_class_guard() FROM PUBLIC, anon, authenticated;

-- A copy is a new product: it never takes the original's Severa code.
DO $patch$
DECLARE s text;
BEGIN
  s := pg_get_functiondef('public.cat_product_copy(uuid,uuid)'::regprocedure);
  IF position('r.invoicer, r.netvisor_product_code);' in s) = 0 THEN RAISE EXCEPTION 'Unexpected product copy definition'; END IF;
  EXECUTE replace(s, 'r.invoicer, r.netvisor_product_code);', 'r.invoicer, NULL);');
END $patch$;