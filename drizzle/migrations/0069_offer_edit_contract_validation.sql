CREATE FUNCTION public.crm_offer_validate_draft_billing(p jsonb,p_total numeric) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
DECLARE mode text:=nullif(p->>'billing_mode',''); inst jsonb:=coalesce(p->'billing_installments','[]'::jsonb); row jsonb; a numeric; dt date; prev date; total numeric:=0;
BEGIN
 IF mode IS NOT NULL AND mode NOT IN ('start','end','installments') THEN RAISE EXCEPTION 'OFFER_BILLING_INVALID'; END IF;
 IF jsonb_typeof(inst) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'OFFER_BILLING_INVALID'; END IF;
 IF mode='installments' THEN
  IF jsonb_array_length(inst) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'OFFER_BILLING_INVALID'; END IF;
  FOR row IN SELECT value FROM jsonb_array_elements(inst) LOOP
   IF jsonb_typeof(row->'amount') IS DISTINCT FROM 'number' OR coalesce(row->>'due_on','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'OFFER_BILLING_INVALID'; END IF;
   a:=(row->>'amount')::numeric; dt:=(row->>'due_on')::date;
   IF a<=0 OR a<>round(a,2) OR (prev IS NOT NULL AND dt<prev) THEN RAISE EXCEPTION 'OFFER_BILLING_INVALID'; END IF;
   prev:=dt; total:=total+a;
  END LOOP;
  IF total<>p_total THEN RAISE EXCEPTION 'OFFER_BILLING_TOTAL_MISMATCH'; END IF;
 ELSIF jsonb_array_length(inst)>0 THEN RAISE EXCEPTION 'OFFER_BILLING_INVALID'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.crm_offer_validate_draft_billing(jsonb,numeric) FROM PUBLIC,anon,authenticated;
DO $$
DECLARE def text; old text:='IF (p_contract->>''billing_mode'') IS DISTINCT FROM v.billing_mode OR coalesce(p_contract->''billing_installments'',''[]''::jsonb) IS DISTINCT FROM coalesce(v.billing_installments,''[]''::jsonb) THEN RAISE EXCEPTION ''OFFER_BILLING_UNCHANGED_REQUIRED''; END IF;';
BEGIN
 def:=pg_get_functiondef('public.crm_save_offer_draft(uuid,integer,jsonb,jsonb,text)'::regprocedure);
 IF strpos(def,old)=0 THEN RAISE EXCEPTION 'OFFER_SAVE_PATCH_NOT_FOUND'; END IF;
 def:=replace(def,old,'PERFORM public.crm_offer_validate_draft_billing(p_contract,total);');
 def:=replace(def,'delivery_details=p_details WHERE id=v.id;','delivery_details=p_details,billing_mode=nullif(p_contract->>''billing_mode'',''''),billing_installments=coalesce(p_contract->''billing_installments'',''[]''::jsonb) WHERE id=v.id;');
 EXECUTE def;
 def:=pg_get_functiondef('public.crm_approve_offer_checked(uuid,integer,jsonb)'::regprocedure);
 old:='IF v.edit_revision IS DISTINCT FROM p_expected THEN RAISE EXCEPTION ''OFFER_CHANGED'' USING ERRCODE=''40001''; END IF;';
 IF strpos(def,old)=0 THEN RAISE EXCEPTION 'OFFER_APPROVAL_PATCH_NOT_FOUND'; END IF;
 def:=replace(def,old,old||E'\n IF EXISTS(SELECT 1 FROM public.crm_offer_versions WHERE offer_id=v.offer_id AND version_no>v.version_no) THEN RAISE EXCEPTION ''OFFER_CHANGED''; END IF;\n IF coalesce(btrim(v.content),'''')='''' OR v.vat_basis IS NULL OR v.vat_rate IS NULL OR (v.vat_basis=''yleinen'' AND v.vat_rate<>25.5) OR (v.vat_basis IN (''koulutus_veroton'',''kaannetty'') AND v.vat_rate<>0) OR (v.vat_basis<>''yleinen'' AND coalesce(btrim(v.vat_reason),'''')='''') OR NOT EXISTS(SELECT 1 FROM public.crm_offer_version_lines WHERE version_id=v.id) OR EXISTS(SELECT 1 FROM public.crm_offer_version_lines WHERE version_id=v.id AND btrim(description)='''') THEN RAISE EXCEPTION ''OFFER_APPROVAL_INCOMPLETE''; END IF;\n PERFORM public.crm_offer_validate_draft_billing(jsonb_build_object(''billing_mode'',v.billing_mode,''billing_installments'',v.billing_installments),(SELECT sum(quantity*unit_price) FROM public.crm_offer_version_lines WHERE version_id=v.id));');
 EXECUTE def;
END $$;