ALTER TABLE public.crm_production_handoffs
  ADD COLUMN company_deferred_at timestamptz,
  ADD COLUMN company_deferred_by uuid,
  ADD COLUMN company_deferred_reason text;

-- A programme may now have no trainer: every trainer comparison must be NULL-safe.
CREATE OR REPLACE FUNCTION public.company_require(p_id uuid, p_mode text DEFAULT 'read'::text)
 RETURNS prod_programme_versions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions; b public.booking_requests; is_trainer boolean;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'COMPANY_ACCESS_DENIED' USING ERRCODE='42501'; END IF;
 SELECT * INTO v FROM public.prod_programme_versions WHERE id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMPANY_NOT_FOUND'; END IF;
 SELECT * INTO b FROM public.booking_requests WHERE id=v.case_lead_id;
 IF b.mt_personal THEN RAISE EXCEPTION 'COMPANY_PERSONAL_CASE_DENIED' USING ERRCODE='42501'; END IF;
 is_trainer:=v.responsible_trainer_id IS NOT NULL AND auth.uid()=v.responsible_trainer_id;
 IF p_mode='sales' THEN
   IF NOT public.is_editor_or_admin(auth.uid()) OR auth.uid() IS DISTINCT FROM v.sales_owner_id OR b.owner_id IS DISTINCT FROM v.sales_owner_id THEN RAISE EXCEPTION 'COMPANY_SALES_REQUIRED' USING ERRCODE='42501'; END IF;
 ELSIF p_mode='trainer' THEN
   IF NOT is_trainer OR NOT (public.has_role(auth.uid(),'trainer') OR public.is_editor_or_admin(auth.uid())) THEN RAISE EXCEPTION 'COMPANY_TRAINER_REQUIRED' USING ERRCODE='42501'; END IF;
 ELSIF p_mode='capacity' THEN
   IF NOT coalesce((is_trainer AND (public.has_role(auth.uid(),'trainer') OR public.is_editor_or_admin(auth.uid())))
        OR (auth.uid()=v.production_owner_id AND public.is_editor_or_admin(auth.uid())),false) THEN RAISE EXCEPTION 'COMPANY_TRAINER_REQUIRED' USING ERRCODE='42501'; END IF;
 ELSIF p_mode='production' THEN
   IF auth.uid() IS DISTINCT FROM v.production_owner_id OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'COMPANY_RECEIVER_REQUIRED' USING ERRCODE='42501'; END IF;
 ELSIF p_mode<>'read' OR NOT coalesce((public.is_editor_or_admin(auth.uid()) AND public.mt_can_case(v.case_lead_id)) OR (is_trainer AND public.has_role(auth.uid(),'trainer')),false) THEN
   RAISE EXCEPTION 'COMPANY_ACCESS_DENIED' USING ERRCODE='42501';
 END IF;
 RETURN v;
END $function$;

-- Trainer may be left open at sale time; production names the trainer later.
CREATE OR REPLACE FUNCTION public.company_programme_save(p_case uuid, p_expected uuid, p_programme jsonb, p_capacity jsonb, p_resources jsonb, p_resource_verified boolean, p_receiver uuid, p_trainer uuid, p_source uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.booking_requests; sourcev public.prod_programme_versions; result uuid:=gen_random_uuid(); rev integer; content jsonb;
BEGIN
 PERFORM pg_advisory_xact_lock(7311041);
 IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'COMPANY_SALES_REQUIRED' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM public.booking_requests WHERE id=p_case FOR UPDATE;
 IF b.id IS NULL OR b.mt_personal OR b.owner_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'COMPANY_SALES_REQUIRED' USING ERRCODE='42501'; END IF;
 IF b.company_programme_id IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'COMPANY_STALE_REVISION' USING ERRCODE='40001'; END IF;
 IF p_receiver IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_receiver AND role IN ('admin','editor')) OR (p_trainer IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_trainer AND role IN ('admin','editor','trainer'))) THEN RAISE EXCEPTION 'COMPANY_RESPONSIBILITIES_INVALID'; END IF;
 IF EXISTS(SELECT 1 FROM public.prod_deliveries d JOIN public.crm_orders o ON o.id=d.order_id WHERE o.lead_id=p_case AND d.training_model='company' AND d.production_status<>'suunnittelu') THEN RAISE EXCEPTION 'COMPANY_EXECUTION_ALREADY_STARTED'; END IF;
 IF p_source IS NOT NULL THEN sourcev:=public.company_require(p_source,'read'); END IF;
 SELECT coalesce(max(revision),0)+1 INTO rev FROM public.prod_programme_versions WHERE case_lead_id=p_case;
 content:=jsonb_build_object('version',result::text,'customer',coalesce(b.organization,b.name),'year',p_programme->'year','text',CASE WHEN p_source IS NULL THEN p_programme->>'text' ELSE sourcev.programme->>'text' END,'startsAt',p_programme->>'startsAt','endsAt',p_programme->>'endsAt','trainers',p_programme->'trainers');
 IF nullif(content->>'text','') IS NULL OR length(content->>'text')>20000 OR jsonb_typeof(content->'trainers') IS DISTINCT FROM 'array' OR content->>'startsAt' IS NULL OR content->>'endsAt' IS NULL OR content->>'year' IS NULL OR NOT isfinite((content->>'startsAt')::timestamptz) OR NOT isfinite((content->>'endsAt')::timestamptz) OR (content->>'endsAt')::timestamptz <= (content->>'startsAt')::timestamptz THEN RAISE EXCEPTION 'COMPANY_PROGRAMME_INVALID'; END IF;
 IF jsonb_typeof(p_capacity) IS DISTINCT FROM 'object' OR jsonb_typeof(p_resources) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'COMPANY_DATA_INVALID'; END IF;
 INSERT INTO public.prod_programme_versions(id,case_lead_id,source_version_id,revision,sales_owner_id,production_owner_id,responsible_trainer_id,programme,capacity,resource_plan,resource_list_verified,promises,review_findings,created_by)
 VALUES(result,p_case,coalesce(p_source,p_expected),rev,auth.uid(),p_receiver,p_trainer,content,p_capacity||jsonb_build_object('programmeVersion',result::text,'responsibleTrainerId',p_trainer::text,'startsAt',content->>'startsAt','endsAt',content->>'endsAt'),p_resources,p_resource_verified,coalesce(p_programme->>'promises',''),jsonb_build_array('manual_programme_review_required'),auth.uid());
 UPDATE public.booking_requests SET training_model='company',company_programme_id=result WHERE id=p_case;
 UPDATE public.prod_deliveries d SET training_model='company',company_programme_id=result WHERE d.training_model='company' AND d.order_id IN(SELECT id FROM public.crm_orders WHERE lead_id=p_case);
 RETURN result;
END $function$;

-- A normal handoff clears any earlier deferral.
CREATE OR REPLACE FUNCTION public.company_handoff_submit(p_id uuid, p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions; h public.crm_production_handoffs;
BEGIN
 PERFORM pg_advisory_xact_lock(7311041); v:=public.company_require(p_id,'sales'); v:=public.company_latest(p_id);
 IF NOT EXISTS(SELECT 1 FROM public.prod_deliveries WHERE company_programme_id=p_id AND order_id=p_order) THEN RAISE EXCEPTION 'COMPANY_ORDER_LINK_REQUIRED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.prod_programme_approvals WHERE programme_version_id=p_id AND kind='programme') OR NOT EXISTS(SELECT 1 FROM public.prod_programme_approvals WHERE programme_version_id=p_id AND kind='capacity') OR cardinality(public.company_capacity_defects(v.capacity)||public.company_resource_defects(p_id))>0 THEN RAISE EXCEPTION 'COMPANY_HANDOFF_APPROVAL_REQUIRED'; END IF;
 SELECT * INTO h FROM public.crm_production_handoffs WHERE order_id=p_order FOR UPDATE;
 IF h.id IS NOT NULL AND (h.mt_state IS NOT NULL OR h.cancelled_at IS NOT NULL OR (h.company_programme_id IS NULL AND EXISTS(SELECT 1 FROM public.prod_deliveries WHERE order_id=p_order AND (production_status<>'suunnittelu' OR company_programme_id IS DISTINCT FROM p_id)))) THEN RAISE EXCEPTION 'COMPANY_LEGACY_HANDOFF_REVIEW_REQUIRED'; END IF;
 IF h.company_programme_id=p_id AND h.company_state IN ('submitted','accepted') THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM public.prod_programme_approvals WHERE programme_version_id=p_id AND kind='returned') THEN RAISE EXCEPTION 'COMPANY_RETURN_REQUIRES_NEW_REVISION'; END IF;
 INSERT INTO public.crm_production_handoffs(order_id,production_owner_id,handed_by,company_programme_id,company_state,company_revision,note)
 VALUES(p_order,v.production_owner_id,auth.uid(),p_id,'submitted',v.revision,v.promises)
 ON CONFLICT(order_id) DO UPDATE SET production_owner_id=EXCLUDED.production_owner_id,handed_by=EXCLUDED.handed_by,handed_at=clock_timestamp(),company_programme_id=p_id,company_state='submitted',company_revision=v.revision,company_response_by=NULL,company_response_at=NULL,company_return_reason=NULL,note=EXCLUDED.note,company_deferred_at=NULL,company_deferred_by=NULL,company_deferred_reason=NULL;
 PERFORM public.company_event(p_id,'submitted');
END $function$;

-- Sales owner's recorded risk decision: hand off without capacity approval (and possibly without a trainer).
CREATE FUNCTION public.company_handoff_submit_deferred(p_id uuid, p_order uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions; h public.crm_production_handoffs; d uuid; why text:=nullif(trim(p_reason),'');
BEGIN
 PERFORM pg_advisory_xact_lock(7311041); v:=public.company_require(p_id,'sales'); v:=public.company_latest(p_id);
 IF why IS NULL OR length(why)>2000 THEN RAISE EXCEPTION 'COMPANY_DEFERRAL_REASON_REQUIRED'; END IF;
 SELECT id INTO d FROM public.prod_deliveries WHERE company_programme_id=p_id AND order_id=p_order;
 IF d IS NULL THEN RAISE EXCEPTION 'COMPANY_ORDER_LINK_REQUIRED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.prod_programme_approvals WHERE programme_version_id=p_id AND kind='programme') OR cardinality(public.company_programme_defects(p_id))>0 THEN RAISE EXCEPTION 'COMPANY_PROGRAMME_APPROVAL_REQUIRED'; END IF;
 SELECT * INTO h FROM public.crm_production_handoffs WHERE order_id=p_order FOR UPDATE;
 IF h.id IS NOT NULL AND (h.mt_state IS NOT NULL OR h.cancelled_at IS NOT NULL OR (h.company_programme_id IS NULL AND EXISTS(SELECT 1 FROM public.prod_deliveries WHERE order_id=p_order AND (production_status<>'suunnittelu' OR company_programme_id IS DISTINCT FROM p_id)))) THEN RAISE EXCEPTION 'COMPANY_LEGACY_HANDOFF_REVIEW_REQUIRED'; END IF;
 IF h.company_programme_id=p_id AND h.company_state IN ('submitted','accepted') THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM public.prod_programme_approvals WHERE programme_version_id=p_id AND kind='returned') THEN RAISE EXCEPTION 'COMPANY_RETURN_REQUIRES_NEW_REVISION'; END IF;
 INSERT INTO public.crm_production_handoffs(order_id,production_owner_id,handed_by,company_programme_id,company_state,company_revision,note,company_deferred_at,company_deferred_by,company_deferred_reason)
 VALUES(p_order,v.production_owner_id,auth.uid(),p_id,'submitted',v.revision,v.promises,clock_timestamp(),auth.uid(),why)
 ON CONFLICT(order_id) DO UPDATE SET production_owner_id=EXCLUDED.production_owner_id,handed_by=EXCLUDED.handed_by,handed_at=clock_timestamp(),company_programme_id=p_id,company_state='submitted',company_revision=v.revision,company_response_by=NULL,company_response_at=NULL,company_return_reason=NULL,note=EXCLUDED.note,company_deferred_at=EXCLUDED.company_deferred_at,company_deferred_by=EXCLUDED.company_deferred_by,company_deferred_reason=EXCLUDED.company_deferred_reason;
 PERFORM public.company_event(p_id,'submitted','Luovutettu tuotannon täydennettäväksi: '||why);
 INSERT INTO public.prod_tasks(delivery_id,code,title,scope,owner_role,anchor,offset_days,blocks_start,owner_id)
 VALUES(d,'kouluttaja_asiakasviesti','Vahvista kouluttaja ja ilmoita asiakkaalle','specific','production','first_session',-14,true,v.production_owner_id)
 ON CONFLICT(delivery_id,code) DO NOTHING;
 PERFORM public.prod_recompute(d);
END $function$;
REVOKE ALL ON FUNCTION public.company_handoff_submit_deferred(uuid,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_handoff_submit_deferred(uuid,uuid,text) TO authenticated, service_role;

-- Production may accept a deferred handoff before capacity exists.
CREATE OR REPLACE FUNCTION public.company_handoff_respond(p_id uuid, p_order uuid, p_accept boolean, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions; h public.crm_production_handoffs; kind text;
BEGIN
 PERFORM pg_advisory_xact_lock(7311041); v:=public.company_require(p_id,'production'); v:=public.company_latest(p_id);
 IF p_accept IS NULL THEN RAISE EXCEPTION 'COMPANY_RESPONSE_REQUIRED'; END IF;
 SELECT * INTO h FROM public.crm_production_handoffs WHERE order_id=p_order FOR UPDATE;
 IF h.id IS NULL OR h.company_programme_id IS DISTINCT FROM p_id OR h.company_revision<>v.revision OR h.production_owner_id IS DISTINCT FROM auth.uid() OR h.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'COMPANY_STALE_HANDOFF' USING ERRCODE='40001'; END IF;
 kind:=CASE WHEN p_accept THEN 'accepted' ELSE 'returned' END;
 IF h.company_state=kind THEN RETURN; END IF;
 IF h.company_state<>'submitted' THEN RAISE EXCEPTION 'COMPANY_HANDOFF_ALREADY_DECIDED'; END IF;
 IF NOT p_accept AND nullif(trim(p_reason),'') IS NULL THEN RAISE EXCEPTION 'COMPANY_RETURN_REASON_REQUIRED'; END IF;
 IF p_accept AND h.company_deferred_at IS NULL AND cardinality(public.company_capacity_defects(v.capacity)||public.company_resource_defects(p_id))>0 THEN RAISE EXCEPTION 'COMPANY_CAPACITY_CHANGED'; END IF;
 UPDATE public.crm_production_handoffs SET company_state=kind,company_response_by=auth.uid(),company_response_at=clock_timestamp(),company_return_reason=CASE WHEN p_accept THEN NULL ELSE p_reason END WHERE id=h.id;
 PERFORM public.company_event(p_id,kind,CASE WHEN p_accept THEN NULL ELSE p_reason END);
END $function$;

-- Internal: a deferred handoff follows the revisions production creates while completing it.
CREATE FUNCTION public.company_carry_deferred_handoff(p_old uuid, p_new uuid, p_revision integer, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE h public.crm_production_handoffs;
BEGIN
 FOR h IN SELECT * FROM public.crm_production_handoffs WHERE company_programme_id=p_old AND company_deferred_at IS NOT NULL AND cancelled_at IS NULL AND company_state IN ('submitted','accepted') FOR UPDATE LOOP
  UPDATE public.crm_production_handoffs SET company_programme_id=p_new,company_revision=p_revision WHERE id=h.id;
  PERFORM public.company_event(p_new,h.company_state,p_note);
 END LOOP;
END $function$;
REVOKE ALL ON FUNCTION public.company_carry_deferred_handoff(uuid,uuid,integer,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.company_capacity_save(p_id uuid, p_capacity jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions; result uuid:=gen_random_uuid(); rev integer; was_approved boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(7311041); v:=public.company_require(p_id,'capacity'); v:=public.company_latest(p_id);
 IF EXISTS(SELECT 1 FROM public.prod_deliveries WHERE company_programme_id=p_id AND production_status<>'suunnittelu') THEN RAISE EXCEPTION 'COMPANY_EXECUTION_ALREADY_STARTED'; END IF;
 IF jsonb_typeof(p_capacity) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'COMPANY_CAPACITY_INVALID'; END IF;
 was_approved:=EXISTS(SELECT 1 FROM public.prod_programme_approvals WHERE programme_version_id=v.id AND kind='programme');
 rev:=v.revision+1;
 INSERT INTO public.prod_programme_versions(id,case_lead_id,source_version_id,revision,state,sales_owner_id,production_owner_id,responsible_trainer_id,programme,capacity,resource_plan,resource_list_verified,promises,review_findings,created_by)
 VALUES(result,v.case_lead_id,v.id,rev,CASE WHEN was_approved THEN 'approved' ELSE 'draft' END,v.sales_owner_id,v.production_owner_id,v.responsible_trainer_id,v.programme||jsonb_build_object('version',result::text),p_capacity||jsonb_build_object('programmeVersion',result::text,'responsibleTrainerId',v.responsible_trainer_id::text,'startsAt',v.programme->>'startsAt','endsAt',v.programme->>'endsAt'),v.resource_plan,v.resource_list_verified,v.promises,v.review_findings,auth.uid());
 IF was_approved THEN
  PERFORM public.company_event(result,'programme','Ohjelman hyväksyntä säilytetty revisiosta '||v.revision||': vain kapasiteetti muuttui');
 END IF;
 UPDATE public.booking_requests SET company_programme_id=result WHERE id=v.case_lead_id;
 UPDATE public.prod_deliveries SET company_programme_id=result WHERE company_programme_id=p_id;
 PERFORM public.company_carry_deferred_handoff(p_id,result,rev,'Luovutus siirretty revisiosta '||v.revision||': tuotanto täydensi kapasiteetin');
 RETURN result;
END $function$;

-- Production owner names the trainer on a programme that was handed over for completion (or has no trainer yet).
CREATE FUNCTION public.company_assign_trainer(p_id uuid, p_trainer uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions; result uuid:=gen_random_uuid(); rev integer; was_approved boolean;
BEGIN
 PERFORM pg_advisory_xact_lock(7311041); v:=public.company_require(p_id,'production'); v:=public.company_latest(p_id);
 IF p_trainer IS NULL OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_trainer AND role IN ('admin','editor','trainer')) THEN RAISE EXCEPTION 'COMPANY_RESPONSIBILITIES_INVALID'; END IF;
 IF v.responsible_trainer_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.crm_production_handoffs WHERE company_programme_id=p_id AND company_deferred_at IS NOT NULL AND cancelled_at IS NULL AND company_state IN ('submitted','accepted')) THEN RAISE EXCEPTION 'COMPANY_TRAINER_CHANGE_DENIED' USING ERRCODE='42501'; END IF;
 IF v.responsible_trainer_id IS NOT DISTINCT FROM p_trainer THEN RETURN p_id; END IF;
 IF EXISTS(SELECT 1 FROM public.prod_deliveries WHERE company_programme_id=p_id AND production_status<>'suunnittelu') THEN RAISE EXCEPTION 'COMPANY_EXECUTION_ALREADY_STARTED'; END IF;
 was_approved:=EXISTS(SELECT 1 FROM public.prod_programme_approvals WHERE programme_version_id=v.id AND kind='programme');
 rev:=v.revision+1;
 INSERT INTO public.prod_programme_versions(id,case_lead_id,source_version_id,revision,state,sales_owner_id,production_owner_id,responsible_trainer_id,programme,capacity,resource_plan,resource_list_verified,promises,review_findings,created_by)
 VALUES(result,v.case_lead_id,v.id,rev,CASE WHEN was_approved THEN 'approved' ELSE 'draft' END,v.sales_owner_id,v.production_owner_id,p_trainer,v.programme||jsonb_build_object('version',result::text),v.capacity||jsonb_build_object('programmeVersion',result::text,'responsibleTrainerId',p_trainer::text,'startsAt',v.programme->>'startsAt','endsAt',v.programme->>'endsAt'),v.resource_plan,v.resource_list_verified,v.promises,v.review_findings,auth.uid());
 IF was_approved THEN
  PERFORM public.company_event(result,'programme','Ohjelman hyväksyntä säilytetty revisiosta '||v.revision||': tuotanto nimesi vastuukouluttajan');
 END IF;
 UPDATE public.booking_requests SET company_programme_id=result WHERE id=v.case_lead_id;
 UPDATE public.prod_deliveries SET company_programme_id=result WHERE company_programme_id=p_id;
 PERFORM public.company_carry_deferred_handoff(p_id,result,rev,'Luovutus siirretty revisiosta '||v.revision||': tuotanto nimesi vastuukouluttajan');
 RETURN result;
END $function$;
REVOKE ALL ON FUNCTION public.company_assign_trainer(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_assign_trainer(uuid,uuid) TO authenticated, service_role;