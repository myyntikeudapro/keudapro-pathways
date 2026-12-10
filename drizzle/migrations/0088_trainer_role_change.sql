CREATE OR REPLACE FUNCTION public.company_trainer_set_role(p_resource uuid, p_role text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.prod_training_resources;
BEGIN
 SELECT * INTO r FROM public.prod_training_resources WHERE id=p_resource;
 IF NOT FOUND OR r.trainer_ref IS NULL THEN RAISE EXCEPTION 'COMPANY_RESOURCE_NOT_FOUND'; END IF;
 PERFORM public.company_team_case(r.case_lead_id);
 IF p_role IS NULL OR p_role NOT IN ('kouluttaja','apukouluttaja') THEN RAISE EXCEPTION 'COMPANY_TRAINER_ROLE_INVALID'; END IF;
 UPDATE public.prod_training_resources SET kind=p_role WHERE id=r.id AND kind<>p_role;
END $function$;
REVOKE EXECUTE ON FUNCTION public.company_trainer_set_role(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.company_trainer_set_role(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.company_assign_trainer(p_id uuid, p_trainer uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions; result uuid:=gen_random_uuid(); rev integer; was_approved boolean; trainer_name text;
BEGIN
 PERFORM pg_advisory_xact_lock(7311041); v:=public.company_require(p_id,'production'); v:=public.company_latest(p_id);
 SELECT name INTO trainer_name FROM public.exp_experts WHERE id=p_trainer AND status='aktiivinen' AND user_id IS NULL FOR SHARE;
 IF p_trainer IS NULL OR (trainer_name IS NULL AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_trainer AND role IN ('admin','editor','trainer'))) THEN RAISE EXCEPTION 'COMPANY_RESPONSIBILITIES_INVALID'; END IF;
 IF trainer_name IS NULL THEN SELECT name INTO trainer_name FROM public.exp_experts WHERE user_id=p_trainer AND status='aktiivinen'; END IF;
 IF v.responsible_trainer_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.crm_production_handoffs WHERE company_programme_id=p_id AND company_deferred_at IS NOT NULL AND cancelled_at IS NULL AND company_state IN ('submitted','accepted')) THEN RAISE EXCEPTION 'COMPANY_TRAINER_CHANGE_DENIED' USING ERRCODE='42501'; END IF;
 -- A person is on a training once: the responsible trainer is never also listed as another trainer.
 DELETE FROM public.prod_training_resources WHERE case_lead_id=v.case_lead_id AND trainer_ref=p_trainer;
 IF v.responsible_trainer_id IS NOT DISTINCT FROM p_trainer THEN RETURN p_id; END IF;
 IF EXISTS(SELECT 1 FROM public.prod_deliveries WHERE company_programme_id=p_id AND production_status<>'suunnittelu') THEN RAISE EXCEPTION 'COMPANY_EXECUTION_ALREADY_STARTED'; END IF;
 was_approved:=EXISTS(SELECT 1 FROM public.prod_programme_approvals WHERE programme_version_id=v.id AND kind='programme'); rev:=v.revision+1;
 INSERT INTO public.prod_programme_versions(id,case_lead_id,source_version_id,revision,state,sales_owner_id,production_owner_id,responsible_trainer_id,programme,capacity,resource_plan,resource_list_verified,promises,review_findings,created_by)
 VALUES(result,v.case_lead_id,v.id,rev,CASE WHEN was_approved THEN 'approved' ELSE 'draft' END,v.sales_owner_id,v.production_owner_id,p_trainer,v.programme||jsonb_build_object('version',result::text)||CASE WHEN trainer_name IS NOT NULL THEN jsonb_build_object('trainers',jsonb_build_array(trainer_name)) ELSE '{}'::jsonb END,v.capacity||jsonb_build_object('programmeVersion',result::text,'responsibleTrainerId',p_trainer::text,'startsAt',v.programme->>'startsAt','endsAt',v.programme->>'endsAt'),v.resource_plan,v.resource_list_verified,v.promises,v.review_findings,auth.uid());
 IF was_approved THEN PERFORM public.company_event(result,'programme','Ohjelman hyväksyntä säilytetty revisiosta '||v.revision||': tuotanto nimesi vastuukouluttajan'); END IF;
 UPDATE public.booking_requests SET company_programme_id=result WHERE id=v.case_lead_id;
 UPDATE public.prod_deliveries SET company_programme_id=result WHERE company_programme_id=p_id;
 PERFORM public.company_carry_deferred_handoff(p_id,result,rev,'Luovutus siirretty revisiosta '||v.revision||': tuotanto nimesi vastuukouluttajan');
 RETURN result;
END $function$;