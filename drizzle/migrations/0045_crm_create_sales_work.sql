CREATE TABLE public.crm_sales_work_ops (
  op_key text PRIMARY KEY,
  lead_id uuid NOT NULL REFERENCES public.booking_requests(id) ON DELETE CASCADE,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX crm_sales_work_ops_lead_id_idx ON public.crm_sales_work_ops (lead_id);
GRANT ALL ON public.crm_sales_work_ops TO service_role;
ALTER TABLE public.crm_sales_work_ops ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.crm_create_sales_work(
  p_title text, p_organization text, p_contact_name text, p_email text, p_phone text,
  p_service_key text, p_deal_value numeric, p_owner_id uuid, p_op_key text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  me uuid := auth.uid(); existing public.crm_sales_work_ops; new_id uuid;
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
  IF v_service NOT IN ('muutosturva','aly','kasvu','hub','osaaminen','muu') THEN RAISE EXCEPTION 'SERVICE_INVALID'; END IF;
  IF p_deal_value IS NOT NULL AND (p_deal_value < 0 OR p_deal_value > 100000000) THEN RAISE EXCEPTION 'VALUE_INVALID'; END IF;

  INSERT INTO public.booking_requests(name, email, phone, organization, meeting_format, message, source, service_key, deal_value, owner_id, status)
  VALUES (coalesce(v_name, v_org), v_email, v_phone, v_org, 'muu', v_title, 'manual', v_service, p_deal_value, coalesce(p_owner_id, me), 'uusi')
  RETURNING id INTO new_id;

  INSERT INTO public.crm_sales_work_ops(op_key, lead_id, created_by) VALUES (p_op_key, new_id, me);
  RETURN new_id;
END $$;

REVOKE ALL ON FUNCTION public.crm_create_sales_work(text,text,text,text,text,text,numeric,uuid,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.crm_create_sales_work(text,text,text,text,text,text,numeric,uuid,text) TO authenticated, service_role;