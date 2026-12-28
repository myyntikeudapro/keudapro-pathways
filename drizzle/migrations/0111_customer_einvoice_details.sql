ALTER TABLE public.crm_organizations ADD COLUMN einvoice_address text, ADD COLUMN einvoice_operator text;
ALTER TABLE public.crm_organizations ADD CONSTRAINT crm_einvoice_pair CHECK ((einvoice_address IS NULL AND einvoice_operator IS NULL) OR (einvoice_address ~ '^[A-Za-z0-9]{1,50}$' AND einvoice_operator ~ '^[A-Za-z0-9]{1,50}$' AND einvoice_address IS NOT NULL AND einvoice_operator IS NOT NULL));
CREATE FUNCTION public.crm_update_organization_billing(p_id uuid,p_expected_updated_at timestamptz,p_name text,p_business_id text,p_owner_id uuid,p_einvoice_address text,p_einvoice_operator text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE='42501'; END IF;
 r := public.crm_update_organization(p_id,p_expected_updated_at,p_name,p_business_id,p_owner_id);
 UPDATE public.crm_organizations SET einvoice_address=nullif(upper(btrim(p_einvoice_address)),''),einvoice_operator=nullif(upper(btrim(p_einvoice_operator)),'') WHERE id=p_id;
 RETURN jsonb_build_object('id',p_id,'updated_at',(SELECT updated_at FROM public.crm_organizations WHERE id=p_id));
END $$;
CREATE FUNCTION public.crm_create_organization_billing(p_name text,p_business_id text,p_owner_id uuid,p_contact jsonb,p_op_key text,p_einvoice_address text,p_einvoice_operator text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r jsonb; o public.crm_organizations; a text := nullif(upper(btrim(p_einvoice_address)),''); b text := nullif(upper(btrim(p_einvoice_operator)),'');
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'Ei käyttöoikeutta' USING ERRCODE='42501'; END IF;
 r := public.crm_create_organization(p_name,p_business_id,p_owner_id,p_contact,p_op_key);
 SELECT * INTO o FROM public.crm_organizations WHERE id=(r->>'organization_id')::uuid FOR UPDATE;
 IF coalesce((r->>'replayed')::boolean,false) THEN
  IF o.einvoice_address IS DISTINCT FROM a OR o.einvoice_operator IS DISTINCT FROM b THEN RAISE EXCEPTION 'OP_KEY_REUSED' USING ERRCODE='23505'; END IF;
 ELSE UPDATE public.crm_organizations SET einvoice_address=a,einvoice_operator=b WHERE id=o.id; END IF;
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.crm_update_organization_billing(uuid,timestamptz,text,text,uuid,text,text),public.crm_create_organization_billing(text,text,uuid,jsonb,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.crm_update_organization_billing(uuid,timestamptz,text,text,uuid,text,text),public.crm_create_organization_billing(text,text,uuid,jsonb,text,text,text) TO authenticated;