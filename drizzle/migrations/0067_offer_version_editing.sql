ALTER TABLE public.crm_offer_versions ADD COLUMN delivery_details jsonb, ADD COLUMN edit_revision integer NOT NULL DEFAULT 0;
CREATE TABLE public.crm_offer_edit_ops (op_key text PRIMARY KEY, actor_id uuid NOT NULL, request_hash text NOT NULL, result jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.crm_offer_edit_ops TO service_role;
ALTER TABLE public.crm_offer_edit_ops ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.crm_offer_edit_touch() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 NEW.edit_revision := OLD.edit_revision + 1;
 IF NEW.delivery_details IS NOT NULL AND (jsonb_typeof(NEW.delivery_details) IS DISTINCT FROM 'object' OR octet_length(NEW.delivery_details::text)>18000) THEN RAISE EXCEPTION 'OFFER_DETAILS_INVALID'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER offer_edit_touch BEFORE UPDATE ON public.crm_offer_versions FOR EACH ROW EXECUTE FUNCTION public.crm_offer_edit_touch();
CREATE FUNCTION public.crm_offer_line_edit_touch() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE public.crm_offer_versions SET edit_revision=edit_revision WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD.version_id ELSE NEW.version_id END;
 IF TG_OP='UPDATE' AND OLD.version_id IS DISTINCT FROM NEW.version_id THEN UPDATE public.crm_offer_versions SET edit_revision=edit_revision WHERE id=OLD.version_id; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER offer_line_edit_touch AFTER INSERT OR UPDATE OR DELETE ON public.crm_offer_version_lines FOR EACH ROW EXECUTE FUNCTION public.crm_offer_line_edit_touch();

CREATE FUNCTION public.crm_save_offer_draft(p_version uuid,p_expected integer,p_contract jsonb,p_details jsonb,p_op_key text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v public.crm_offer_versions; l public.booking_requests; h text; op public.crm_offer_edit_ops; row jsonb; seq int:=0; total numeric:=0; qty numeric; price numeric; d1 date; d2 date; result jsonb; k text; val jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'OFFER_EDIT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF length(coalesce(p_op_key,'')) NOT BETWEEN 8 AND 100 THEN RAISE EXCEPTION 'OP_KEY_REQUIRED'; END IF;
 h:=md5(jsonb_build_array(p_version,p_expected,p_contract,p_details)::text);
 PERFORM pg_advisory_xact_lock(hashtextextended('offer-edit:'||p_op_key,0));
 SELECT * INTO op FROM public.crm_offer_edit_ops WHERE op_key=p_op_key;
 IF FOUND THEN IF op.actor_id=auth.uid() AND op.request_hash=h THEN RETURN op.result; END IF; RAISE EXCEPTION 'OP_KEY_REUSED'; END IF;
 SELECT * INTO v FROM public.crm_offer_versions WHERE id=p_version FOR UPDATE;
 SELECT b.* INTO l FROM public.booking_requests b JOIN public.crm_offers f ON f.lead_id=b.id WHERE f.id=v.offer_id;
 IF v.id IS NULL OR l.id IS NULL OR l.mt_personal THEN RAISE EXCEPTION 'OFFER_EDIT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF v.approved_at IS NOT NULL THEN RAISE EXCEPTION 'OFFER_APPROVED'; END IF;
 IF v.edit_revision IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'OFFER_CHANGED' USING ERRCODE='40001'; END IF;
 IF jsonb_typeof(p_contract) IS DISTINCT FROM 'object' OR jsonb_typeof(p_details) IS DISTINCT FROM 'object' OR octet_length(p_details::text)>18000 THEN RAISE EXCEPTION 'OFFER_DETAILS_INVALID'; END IF;
 FOR k,val IN SELECT * FROM jsonb_each(p_details) LOOP
  IF k NOT IN ('participants','target_group','preferred_timing','schedule','location','trainer_wish','goals','other_requests') OR jsonb_typeof(val) IS DISTINCT FROM 'string' OR length(val#>>'{}')>2000 THEN RAISE EXCEPTION 'OFFER_DETAILS_INVALID'; END IF;
 END LOOP;
 IF length(coalesce(p_contract->>'content','')) NOT BETWEEN 1 AND 20000 THEN RAISE EXCEPTION 'OFFER_CONTENT_INVALID'; END IF;
 IF jsonb_typeof(p_contract->'lines') IS DISTINCT FROM 'array' OR jsonb_array_length(p_contract->'lines') NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'OFFER_LINES_INVALID'; END IF;
 FOR row IN SELECT value FROM jsonb_array_elements(p_contract->'lines') LOOP
  IF jsonb_typeof(row->'quantity') IS DISTINCT FROM 'number' OR jsonb_typeof(row->'unit_price') IS DISTINCT FROM 'number' OR length(coalesce(btrim(row->>'description'),'')) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'OFFER_LINES_INVALID'; END IF;
  qty:=(row->>'quantity')::numeric; price:=(row->>'unit_price')::numeric;
  IF qty<=0 OR qty>100000 OR price<0 OR price>100000000 OR price<>round(price,2) THEN RAISE EXCEPTION 'OFFER_LINES_INVALID'; END IF;
  total:=total+qty*price;
 END LOOP;
 IF total<>round(total,2) THEN RAISE EXCEPTION 'OFFER_TOTAL_INVALID'; END IF;
 IF coalesce(p_contract->>'vat_basis','') NOT IN ('yleinen','koulutus_veroton','kaannetty','muu') OR jsonb_typeof(p_contract->'vat_rate') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'OFFER_VAT_INVALID'; END IF;
 price:=(p_contract->>'vat_rate')::numeric;
 IF price<0 OR price>100 OR (p_contract->>'vat_basis'='yleinen' AND price<>25.5) OR (p_contract->>'vat_basis' IN ('koulutus_veroton','kaannetty') AND price<>0) OR (p_contract->>'vat_basis'<>'yleinen' AND coalesce(btrim(p_contract->>'vat_reason'),'')='') THEN RAISE EXCEPTION 'OFFER_VAT_INVALID'; END IF;
 IF nullif(p_contract->>'starts_on','') IS NOT NULL THEN d1:=(p_contract->>'starts_on')::date; END IF;
 IF nullif(p_contract->>'ends_on','') IS NOT NULL THEN d2:=(p_contract->>'ends_on')::date; END IF;
 IF d2 IS NOT NULL AND (d1 IS NULL OR d2<d1) THEN RAISE EXCEPTION 'OFFER_DATES_INVALID'; END IF;
 IF (p_contract->>'billing_mode') IS DISTINCT FROM v.billing_mode OR coalesce(p_contract->'billing_installments','[]'::jsonb) IS DISTINCT FROM coalesce(v.billing_installments,'[]'::jsonb) THEN RAISE EXCEPTION 'OFFER_BILLING_UNCHANGED_REQUIRED'; END IF;
 UPDATE public.crm_offer_versions SET content=p_contract->>'content',vat_basis=p_contract->>'vat_basis',vat_rate=(p_contract->>'vat_rate')::numeric,vat_reason=nullif(btrim(p_contract->>'vat_reason'),''),starts_on=d1,ends_on=d2,terms=nullif(btrim(p_contract->>'terms'),''),payment_terms=nullif(btrim(p_contract->>'payment_terms'),''),delivery_details=p_details WHERE id=v.id;
 DELETE FROM public.crm_offer_version_lines WHERE version_id=v.id;
 FOR row IN SELECT value FROM jsonb_array_elements(p_contract->'lines') LOOP
  seq:=seq+1;
  INSERT INTO public.crm_offer_version_lines(version_id,line_no,description,quantity,unit_price) VALUES(v.id,seq,btrim(row->>'description'),(row->>'quantity')::numeric,(row->>'unit_price')::numeric);
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM public.crm_offer_versions WHERE offer_id=v.offer_id AND approved_at IS NOT NULL) THEN UPDATE public.crm_offers SET amount=total WHERE id=v.offer_id; END IF;
 SELECT jsonb_build_object('id',id,'edit_revision',edit_revision) INTO result FROM public.crm_offer_versions WHERE id=v.id;
 INSERT INTO public.crm_offer_edit_ops(op_key,actor_id,request_hash,result) VALUES(p_op_key,auth.uid(),h,result);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.crm_save_offer_draft(uuid,integer,jsonb,jsonb,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.crm_save_offer_draft(uuid,integer,jsonb,jsonb,text) TO authenticated,service_role;

CREATE FUNCTION public.crm_offer_change_version(p_version uuid,p_expected integer,p_op_key text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v public.crm_offer_versions; l public.booking_requests; op public.crm_offer_edit_ops; h text; result jsonb; newid uuid; n int;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'OFFER_EDIT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF length(coalesce(p_op_key,'')) NOT BETWEEN 8 AND 100 THEN RAISE EXCEPTION 'OP_KEY_REQUIRED'; END IF;
 h:=md5(jsonb_build_array('change-version',p_version,p_expected)::text);
 PERFORM pg_advisory_xact_lock(hashtextextended('offer-edit:'||p_op_key,0));
 SELECT * INTO op FROM public.crm_offer_edit_ops WHERE op_key=p_op_key;
 IF FOUND THEN IF op.actor_id=auth.uid() AND op.request_hash=h THEN RETURN op.result; END IF; RAISE EXCEPTION 'OP_KEY_REUSED'; END IF;
 SELECT * INTO v FROM public.crm_offer_versions WHERE id=p_version;
 SELECT b.* INTO l FROM public.booking_requests b JOIN public.crm_offers f ON f.lead_id=b.id WHERE f.id=v.offer_id;
 IF v.id IS NULL OR l.id IS NULL OR l.mt_personal OR v.approved_at IS NULL THEN RAISE EXCEPTION 'OFFER_EDIT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.crm_offers WHERE id=v.offer_id FOR UPDATE;
 IF v.edit_revision IS DISTINCT FROM p_expected OR EXISTS(SELECT 1 FROM public.crm_offer_versions WHERE offer_id=v.offer_id AND version_no>v.version_no) THEN RAISE EXCEPTION 'OFFER_CHANGED' USING ERRCODE='40001'; END IF;
 SELECT coalesce(max(version_no),0)+1 INTO n FROM public.crm_offer_versions WHERE offer_id=v.offer_id;
 INSERT INTO public.crm_offer_versions(offer_id,version_no,organization_id,contact_id,service_key,content,vat_rate,vat_basis,vat_reason,starts_on,ends_on,terms,payment_terms,billing_mode,billing_installments,delivery_details)
 VALUES(v.offer_id,n,v.organization_id,v.contact_id,v.service_key,v.content,v.vat_rate,v.vat_basis,v.vat_reason,v.starts_on,v.ends_on,v.terms,v.payment_terms,v.billing_mode,v.billing_installments,v.delivery_details) RETURNING id INTO newid;
 INSERT INTO public.crm_offer_version_lines(version_id,line_no,description,quantity,unit_price) SELECT newid,line_no,description,quantity,unit_price FROM public.crm_offer_version_lines WHERE version_id=v.id ORDER BY line_no;
 result:=jsonb_build_object('id',newid,'version_no',n);
 INSERT INTO public.crm_audit(table_name,row_id,action,actor_id,changes) VALUES('crm_offer_versions',newid,'change_version',auth.uid(),jsonb_build_object('source_version_id',v.id,'offer_id',v.offer_id));
 INSERT INTO public.crm_offer_edit_ops(op_key,actor_id,request_hash,result) VALUES(p_op_key,auth.uid(),h,result);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.crm_offer_change_version(uuid,integer,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.crm_offer_change_version(uuid,integer,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.crm_offer_line_edit_touch() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.crm_offer_edit_touch() FROM PUBLIC,anon,authenticated;