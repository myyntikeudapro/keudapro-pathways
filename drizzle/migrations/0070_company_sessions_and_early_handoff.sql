ALTER TABLE public.prod_sessions ADD COLUMN programme_session_key text;
CREATE UNIQUE INDEX prod_sessions_programme_session_key_idx ON public.prod_sessions(delivery_id, programme_session_key) WHERE programme_session_key IS NOT NULL;

-- Sales approval no longer compares clock mentions in the text with one start/end time: day times belong to the session list.
CREATE OR REPLACE FUNCTION public.company_programme_defects(p_id uuid)
 RETURNS text[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions; s public.prod_programme_versions; errors text[]:='{}'; m text[]; body text; name text;
BEGIN
 SELECT * INTO v FROM public.prod_programme_versions WHERE id=p_id;
 IF v.id IS NULL THEN RETURN ARRAY['programme_missing']; END IF;
 body:=coalesce(v.programme->>'text','');
 IF body='' OR (v.programme->>'startsAt')::timestamptz IS NULL OR (v.programme->>'endsAt')::timestamptz IS NULL OR extract(year FROM (v.programme->>'startsAt')::timestamptz AT TIME ZONE 'Europe/Helsinki')<>(v.programme->>'year')::integer THEN errors:=array_append(errors,'programme_date_invalid'); END IF;
 FOR m IN SELECT regexp_matches(body,'[0-9]{1,2}\.[0-9]{1,2}\.([0-9]{4})','g') LOOP
  IF m[1]<>(v.programme->>'year') THEN errors:=array_append(errors,'old_year'); END IF;
 END LOOP;
 IF v.source_version_id IS NOT NULL THEN
  SELECT * INTO s FROM public.prod_programme_versions WHERE id=v.source_version_id;
  IF s.programme->>'customer' IS DISTINCT FROM v.programme->>'customer' AND position(lower(s.programme->>'customer') IN lower(body))>0 THEN errors:=array_append(errors,'old_customer'); END IF;
  FOR name IN SELECT value FROM jsonb_array_elements_text(coalesce(s.programme->'trainers','[]'::jsonb)) LOOP
   IF NOT coalesce(v.programme->'trainers' @> jsonb_build_array(name),false) AND position(lower(name) IN lower(body))>0 THEN errors:=array_append(errors,'old_trainer'); END IF;
  END LOOP;
 END IF;
 RETURN ARRAY(SELECT DISTINCT e FROM unnest(errors) e);
EXCEPTION WHEN OTHERS THEN RETURN ARRAY['programme_invalid_data'];
END $function$;

-- Session list rules: malformed rows are invalid, rows without a day and both times are still to be agreed.
CREATE FUNCTION public.company_session_defects(p_programme jsonb)
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE e jsonb; ids text[]:='{}'; d text; a text; b text; k text; loc timestamp; ts timestamptz; open_rows boolean:=false;
BEGIN
 IF NOT coalesce(jsonb_exists(p_programme,'sessions'),false) THEN RETURN '{}'::text[]; END IF;
 IF jsonb_typeof(p_programme->'sessions')<>'array' OR jsonb_array_length(p_programme->'sessions')>60 THEN RETURN ARRAY['sessions_invalid']; END IF;
 IF jsonb_array_length(p_programme->'sessions')=0 THEN RETURN ARRAY['sessions_unscheduled']; END IF;
 FOR e IN SELECT value FROM jsonb_array_elements(p_programme->'sessions') LOOP
  IF jsonb_typeof(e)<>'object' THEN RETURN ARRAY['sessions_invalid']; END IF;
  k:=e->>'id'; d:=e->>'date'; a:=e->>'start'; b:=e->>'end';
  IF k IS NULL OR k !~ '^[A-Za-z0-9_-]{1,40}$' OR k=ANY(ids)
     OR length(coalesce(e->>'title',''))>200 OR length(coalesce(e->>'location',''))>200 OR length(coalesce(e->>'note',''))>500
     OR (d IS NOT NULL AND d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
     OR (a IS NOT NULL AND a !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
     OR (b IS NOT NULL AND b !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
     OR (a IS NOT NULL AND b IS NOT NULL AND b<=a) THEN RETURN ARRAY['sessions_invalid']; END IF;
  ids:=array_append(ids,k);
  IF d IS NOT NULL THEN PERFORM d::date; END IF;
  IF d IS NULL OR a IS NULL OR b IS NULL THEN open_rows:=true; CONTINUE; END IF;
  FOREACH k IN ARRAY ARRAY[a,b] LOOP
   loc:=(d||' '||k)::timestamp; ts:=loc AT TIME ZONE 'Europe/Helsinki';
   -- Nonexistent and ambiguous daylight-saving wall times are rejected.
   IF (ts AT TIME ZONE 'Europe/Helsinki')<>loc OR ((ts+interval '1 hour') AT TIME ZONE 'Europe/Helsinki')=loc OR ((ts-interval '1 hour') AT TIME ZONE 'Europe/Helsinki')=loc THEN RETURN ARRAY['sessions_invalid']; END IF;
  END LOOP;
 END LOOP;
 IF open_rows THEN RETURN ARRAY['sessions_unscheduled']; END IF;
 RETURN '{}'::text[];
EXCEPTION WHEN OTHERS THEN RETURN ARRAY['sessions_invalid'];
END $function$;
REVOKE ALL ON FUNCTION public.company_session_defects(jsonb) FROM PUBLIC, anon, authenticated;

-- Internal: agreed session rows become the delivery's sessions while the training is still being planned.
CREATE FUNCTION public.company_sync_sessions(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions; d public.prod_deliveries; e jsonb; base_title text; st timestamptz; en timestamptz;
BEGIN
 SELECT * INTO v FROM public.prod_programme_versions WHERE id=p_id;
 IF v.id IS NULL OR jsonb_typeof(v.programme->'sessions') IS DISTINCT FROM 'array' OR 'sessions_invalid'=ANY(public.company_session_defects(v.programme)) THEN RETURN; END IF;
 FOR d IN SELECT * FROM public.prod_deliveries WHERE company_programme_id=p_id AND training_model='company' AND production_status='suunnittelu' LOOP
  base_title:=coalesce((SELECT nullif(btrim(f.title),'') FROM public.crm_orders o JOIN public.crm_offer_versions ov ON ov.id=o.offer_version_id JOIN public.crm_offers f ON f.id=ov.offer_id WHERE o.id=d.order_id),nullif(btrim(d.title),''),'Yrityskoulutus');
  DELETE FROM public.prod_sessions ps WHERE ps.delivery_id=d.id AND ps.offering_schedule_key IS NULL
   AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v.programme->'sessions') x WHERE x->>'id'=ps.programme_session_key AND x->>'date' IS NOT NULL AND x->>'start' IS NOT NULL AND x->>'end' IS NOT NULL)
   AND NOT EXISTS(SELECT 1 FROM public.prod_actuals WHERE session_id=ps.id)
   AND NOT EXISTS(SELECT 1 FROM public.prod_attendance WHERE session_id=ps.id)
   AND NOT EXISTS(SELECT 1 FROM public.prod_quality_issues WHERE session_id=ps.id)
   AND NOT EXISTS(SELECT 1 FROM public.prod_feedback WHERE session_id=ps.id)
   AND NOT EXISTS(SELECT 1 FROM public.prod_trainer_bookings WHERE session_id=ps.id)
   AND NOT EXISTS(SELECT 1 FROM public.prod_resource_bookings WHERE session_id=ps.id)
   AND NOT EXISTS(SELECT 1 FROM public.exp_assignments WHERE session_id=ps.id);
  FOR e IN SELECT value FROM jsonb_array_elements(v.programme->'sessions') LOOP
   CONTINUE WHEN e->>'date' IS NULL OR e->>'start' IS NULL OR e->>'end' IS NULL;
   st:=((e->>'date')||' '||(e->>'start'))::timestamp AT TIME ZONE 'Europe/Helsinki';
   en:=((e->>'date')||' '||(e->>'end'))::timestamp AT TIME ZONE 'Europe/Helsinki';
   UPDATE public.prod_sessions SET title=coalesce(nullif(btrim(e->>'title'),''),base_title),starts_at=st,ends_at=en,location=nullif(btrim(e->>'location'),'')
    WHERE delivery_id=d.id AND programme_session_key=e->>'id';
   IF NOT FOUND THEN
    INSERT INTO public.prod_sessions(delivery_id,seq,title,starts_at,ends_at,location,programme_session_key)
    VALUES(d.id,(SELECT coalesce(max(seq),0)+1 FROM public.prod_sessions WHERE delivery_id=d.id),coalesce(nullif(btrim(e->>'title'),''),base_title),st,en,nullif(btrim(e->>'location'),''),e->>'id');
   END IF;
  END LOOP;
 END LOOP;
END $function$;
REVOKE ALL ON FUNCTION public.company_sync_sessions(uuid) FROM PUBLIC, anon, authenticated;

-- The programme keeps the session list and planned counts; a client that does not send them keeps the previous ones.
CREATE OR REPLACE FUNCTION public.company_programme_save(p_case uuid, p_expected uuid, p_programme jsonb, p_capacity jsonb, p_resources jsonb, p_resource_verified boolean, p_receiver uuid, p_trainer uuid, p_source uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE b public.booking_requests; sourcev public.prod_programme_versions; result uuid:=gen_random_uuid(); rev integer; content jsonb; prev jsonb; k text; n numeric; top numeric;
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
 prev:=coalesce((SELECT programme FROM public.prod_programme_versions WHERE id=p_expected),'{}'::jsonb);
 FOREACH k IN ARRAY ARRAY['sessions','plannedSessions','plannedParticipants'] LOOP
  IF jsonb_exists(p_programme,k) THEN
   IF jsonb_typeof(p_programme->k)<>'null' THEN content:=content||jsonb_build_object(k,p_programme->k); END IF;
  ELSIF jsonb_exists(prev,k) THEN content:=content||jsonb_build_object(k,prev->k);
  END IF;
 END LOOP;
 IF jsonb_exists(p_programme,'dateOnly') THEN
  IF jsonb_typeof(p_programme->'dateOnly')<>'boolean' THEN RAISE EXCEPTION 'COMPANY_PROGRAMME_INVALID'; END IF;
  content:=content||jsonb_build_object('dateOnly',p_programme->'dateOnly');
 END IF;
 FOREACH k IN ARRAY ARRAY['plannedSessions','plannedParticipants'] LOOP
  IF jsonb_exists(content,k) THEN
   IF jsonb_typeof(content->k)<>'number' THEN RAISE EXCEPTION 'COMPANY_PROGRAMME_INVALID'; END IF;
   n:=(content->>k)::numeric; top:=60; IF k='plannedParticipants' THEN top:=5000; END IF;
   IF n<>trunc(n) OR n<1 OR n>top THEN RAISE EXCEPTION 'COMPANY_PROGRAMME_INVALID'; END IF;
  END IF;
 END LOOP;
 IF 'sessions_invalid'=ANY(public.company_session_defects(content)) THEN RAISE EXCEPTION 'COMPANY_SESSIONS_INVALID'; END IF;
 IF jsonb_typeof(p_capacity) IS DISTINCT FROM 'object' OR jsonb_typeof(p_resources) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'COMPANY_DATA_INVALID'; END IF;
 INSERT INTO public.prod_programme_versions(id,case_lead_id,source_version_id,revision,sales_owner_id,production_owner_id,responsible_trainer_id,programme,capacity,resource_plan,resource_list_verified,promises,review_findings,created_by)
 VALUES(result,p_case,coalesce(p_source,p_expected),rev,auth.uid(),p_receiver,p_trainer,content,p_capacity||jsonb_build_object('programmeVersion',result::text,'responsibleTrainerId',p_trainer::text,'startsAt',content->>'startsAt','endsAt',content->>'endsAt'),p_resources,p_resource_verified,coalesce(p_programme->>'promises',''),jsonb_build_array('manual_programme_review_required'),auth.uid());
 UPDATE public.booking_requests SET training_model='company',company_programme_id=result WHERE id=p_case;
 UPDATE public.prod_deliveries d SET training_model='company',company_programme_id=result WHERE d.training_model='company' AND d.order_id IN(SELECT id FROM public.crm_orders WHERE lead_id=p_case);
 PERFORM public.company_sync_sessions(result);
 RETURN result;
END $function$;

-- A handoff follows the revisions production creates while completing it, whether or not it was deferred.
CREATE OR REPLACE FUNCTION public.company_carry_deferred_handoff(p_old uuid, p_new uuid, p_revision integer, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE h public.crm_production_handoffs;
BEGIN
 FOR h IN SELECT * FROM public.crm_production_handoffs WHERE company_programme_id=p_old AND cancelled_at IS NULL AND company_state IN ('submitted','accepted') FOR UPDATE LOOP
  UPDATE public.crm_production_handoffs SET company_programme_id=p_new,company_revision=p_revision WHERE id=h.id;
  PERFORM public.company_event(p_new,h.company_state,p_note);
 END LOOP;
END $function$;

-- Sales owner or production owner agrees the session list; content and capacity approvals stay with the new revision.
CREATE FUNCTION public.company_sessions_save(p_id uuid, p_sessions jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions; result uuid:=gen_random_uuid(); rev integer; was_approved boolean; capacity_ok boolean; new_state text:='draft';
BEGIN
 PERFORM pg_advisory_xact_lock(7311041); v:=public.company_require(p_id,'read'); v:=public.company_latest(p_id);
 IF NOT public.is_editor_or_admin(auth.uid()) OR (auth.uid() IS DISTINCT FROM v.production_owner_id AND auth.uid() IS DISTINCT FROM v.sales_owner_id) THEN RAISE EXCEPTION 'COMPANY_SESSIONS_OWNER_REQUIRED' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.prod_deliveries WHERE company_programme_id=p_id AND production_status<>'suunnittelu') THEN RAISE EXCEPTION 'COMPANY_EXECUTION_ALREADY_STARTED'; END IF;
 IF jsonb_typeof(p_sessions) IS DISTINCT FROM 'array' OR 'sessions_invalid'=ANY(public.company_session_defects(jsonb_build_object('sessions',p_sessions))) THEN RAISE EXCEPTION 'COMPANY_SESSIONS_INVALID'; END IF;
 IF v.programme->'sessions' IS NOT DISTINCT FROM p_sessions THEN RETURN p_id; END IF;
 was_approved:=EXISTS(SELECT 1 FROM public.prod_programme_approvals WHERE programme_version_id=v.id AND kind='programme');
 capacity_ok:=EXISTS(SELECT 1 FROM public.prod_programme_approvals WHERE programme_version_id=v.id AND kind='capacity') AND cardinality(public.company_capacity_defects(v.capacity)||public.company_resource_defects(p_id))=0;
 rev:=v.revision+1;
 IF was_approved THEN new_state:='approved'; END IF;
 INSERT INTO public.prod_programme_versions(id,case_lead_id,source_version_id,revision,state,sales_owner_id,production_owner_id,responsible_trainer_id,programme,capacity,resource_plan,resource_list_verified,promises,review_findings,created_by)
 VALUES(result,v.case_lead_id,v.id,rev,new_state,v.sales_owner_id,v.production_owner_id,v.responsible_trainer_id,v.programme||jsonb_build_object('version',result::text,'sessions',p_sessions),v.capacity||jsonb_build_object('programmeVersion',result::text),v.resource_plan,v.resource_list_verified,v.promises,v.review_findings,auth.uid());
 IF was_approved THEN PERFORM public.company_event(result,'programme','Ohjelman hyväksyntä säilytetty revisiosta '||v.revision||': vain toteutuskerrat muuttuivat'); END IF;
 IF capacity_ok THEN PERFORM public.company_event(result,'capacity','Kapasiteetin hyväksyntä säilytetty revisiosta '||v.revision||': vain toteutuskerrat muuttuivat'); END IF;
 UPDATE public.booking_requests SET company_programme_id=result WHERE id=v.case_lead_id;
 UPDATE public.prod_deliveries SET company_programme_id=result WHERE company_programme_id=p_id;
 PERFORM public.company_carry_deferred_handoff(p_id,result,rev,'Luovutus siirretty revisiosta '||v.revision||': toteutuskerrat päivitetty');
 PERFORM public.company_sync_sessions(result);
 RETURN result;
END $function$;
REVOKE ALL ON FUNCTION public.company_sessions_save(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_sessions_save(uuid,jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.company_attach_order(p_id uuid, p_order uuid, p_template text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions; result uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(7311041); v:=public.company_require(p_id,'sales'); v:=public.company_latest(p_id);
 IF NOT EXISTS(SELECT 1 FROM public.crm_orders WHERE id=p_order AND lead_id=v.case_lead_id) THEN RAISE EXCEPTION 'COMPANY_CONFIRMED_ORDER_REQUIRED'; END IF;
 SELECT id INTO result FROM public.prod_deliveries WHERE order_id=p_order FOR UPDATE;
 IF result IS NOT NULL THEN
  IF EXISTS(SELECT 1 FROM public.prod_deliveries WHERE id=result AND training_model='company' AND company_programme_id=p_id) THEN RETURN result; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.prod_deliveries WHERE id=result AND production_status='suunnittelu' AND offering_group IS NULL AND (company_programme_id IS NULL OR company_programme_id=p_id)) THEN
   RAISE EXCEPTION 'COMPANY_LEGACY_DELIVERY_REVIEW_REQUIRED';
  END IF;
 ELSE
  result:=public.prod_create_delivery(p_order,p_template,v.production_owner_id);
  IF EXISTS(SELECT 1 FROM public.prod_deliveries WHERE id=result AND (offering_group IS NOT NULL OR production_status<>'suunnittelu')) THEN RAISE EXCEPTION 'COMPANY_EXISTING_DELIVERY_CONFLICT'; END IF;
 END IF;
 UPDATE public.prod_deliveries SET training_model='company',company_programme_id=p_id WHERE id=result;
 IF jsonb_typeof(v.programme->'sessions')='array' THEN
  PERFORM public.company_sync_sessions(p_id);
 ELSIF NOT EXISTS(SELECT 1 FROM public.prod_sessions WHERE delivery_id=result) THEN
  INSERT INTO public.prod_sessions(delivery_id,seq,title,starts_at,ends_at) VALUES(result,1,coalesce((SELECT nullif(btrim(f.title),'') FROM public.crm_orders o JOIN public.crm_offer_versions ov ON ov.id=o.offer_version_id JOIN public.crm_offers f ON f.id=ov.offer_id WHERE o.id=p_order),'Yrityskoulutus'),(v.programme->>'startsAt')::timestamptz,(v.programme->>'endsAt')::timestamptz);
 END IF;
 RETURN result;
END $function$;

-- Starting stays blocked until every session row has a day and both times.
CREATE OR REPLACE FUNCTION public.company_ready(p_id uuid, p_require_acceptance boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions; errors text[]; d public.prod_deliveries; approval public.prod_programme_approvals; listed boolean;
BEGIN
 v:=public.company_require(p_id); errors:=public.company_capacity_defects(v.capacity)||public.company_resource_defects(p_id)||public.company_programme_defects(p_id)||public.company_session_defects(v.programme);
 listed:=coalesce(jsonb_exists(v.programme,'sessions'),false);
 IF NOT EXISTS(SELECT 1 FROM public.booking_requests WHERE id=v.case_lead_id AND company_programme_id=p_id) THEN errors:=array_append(errors,'stale_revision'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.prod_programme_approvals WHERE programme_version_id=p_id AND kind='programme') THEN errors:=array_append(errors,'programme_unapproved'); END IF;
 IF NOT EXISTS(SELECT 1 FROM public.prod_programme_approvals WHERE programme_version_id=p_id AND kind='capacity') THEN errors:=array_append(errors,'capacity_unapproved'); END IF;
 FOR approval IN SELECT * FROM public.prod_programme_approvals WHERE programme_version_id=p_id AND kind IN ('programme','capacity') LOOP
  IF approval.snapshot->'programme' IS DISTINCT FROM v.programme OR approval.snapshot->'capacity' IS DISTINCT FROM v.capacity OR approval.snapshot->'resources' IS DISTINCT FROM v.resource_plan THEN errors:=array_append(errors,'approval_snapshot_mismatch'); END IF;
 END LOOP;
 IF (SELECT count(*) FROM public.prod_deliveries WHERE company_programme_id=p_id)>1 THEN errors:=array_append(errors,'multiple_delivery_review_required'); END IF;
 SELECT * INTO d FROM public.prod_deliveries WHERE company_programme_id=p_id ORDER BY id LIMIT 1;
 IF d.id IS NULL OR d.order_id IS NULL THEN errors:=array_append(errors,'confirmed_order_delivery_missing');
 ELSE
  IF EXISTS(SELECT 1 FROM public.prod_tasks WHERE delivery_id=d.id AND blocks_start AND completed_at IS NULL) THEN errors:=array_append(errors,'preparation_tasks_open'); END IF;
  IF EXISTS(SELECT 1 FROM public.prod_blockers WHERE delivery_id=d.id AND resolved_at IS NULL) THEN errors:=array_append(errors,'blockers_open'); END IF;
  IF listed THEN
   IF NOT ('sessions_unscheduled'=ANY(errors)) AND NOT EXISTS(SELECT 1 FROM public.prod_sessions WHERE delivery_id=d.id) THEN errors:=array_append(errors,'programme_session_mismatch'); END IF;
  ELSIF NOT EXISTS(SELECT 1 FROM public.prod_sessions WHERE delivery_id=d.id AND starts_at=(v.programme->>'startsAt')::timestamptz AND ends_at=(v.programme->>'endsAt')::timestamptz) THEN errors:=array_append(errors,'programme_session_mismatch'); END IF;
  IF p_require_acceptance AND NOT EXISTS(SELECT 1 FROM public.crm_production_handoffs WHERE order_id=d.order_id AND company_programme_id=p_id AND company_state='accepted' AND cancelled_at IS NULL) THEN errors:=array_append(errors,'handoff_not_accepted'); END IF;
 END IF;
 RETURN jsonb_build_object('ready',cardinality(errors)=0,'missing',to_jsonb(errors),'programmeId',p_id,'revision',v.revision);
END $function$;

-- Handing over before capacity is the normal path: the written message to production is optional.
CREATE OR REPLACE FUNCTION public.company_handoff_submit_deferred(p_id uuid, p_order uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions; h public.crm_production_handoffs; d uuid; why text:=nullif(trim(p_reason),'');
BEGIN
 PERFORM pg_advisory_xact_lock(7311041); v:=public.company_require(p_id,'sales'); v:=public.company_latest(p_id);
 IF length(why)>2000 THEN RAISE EXCEPTION 'COMPANY_DEFERRAL_REASON_REQUIRED'; END IF;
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
 PERFORM public.company_event(p_id,'submitted','Luovutettu tuotannon täydennettäväksi'||coalesce(': '||why,''));
 INSERT INTO public.prod_tasks(delivery_id,code,title,scope,owner_role,anchor,offset_days,blocks_start,owner_id)
 VALUES(d,'kouluttaja_asiakasviesti','Vahvista kouluttaja ja ilmoita asiakkaalle','specific','production','first_session',-14,true,v.production_owner_id)
 ON CONFLICT(delivery_id,code) DO NOTHING;
 PERFORM public.prod_recompute(d);
END $function$;

-- One step for the seller: attach the confirmed order and hand the training to production.
CREATE FUNCTION public.company_handoff_to_production(p_id uuid, p_order uuid, p_template text, p_message text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v public.prod_programme_versions;
BEGIN
 PERFORM pg_advisory_xact_lock(7311041); v:=public.company_require(p_id,'sales'); v:=public.company_latest(p_id);
 IF NOT EXISTS(SELECT 1 FROM public.prod_programme_approvals WHERE programme_version_id=p_id AND kind='programme') OR cardinality(public.company_programme_defects(p_id))>0 THEN RAISE EXCEPTION 'COMPANY_PROGRAMME_APPROVAL_REQUIRED'; END IF;
 PERFORM public.company_attach_order(p_id,p_order,p_template);
 IF EXISTS(SELECT 1 FROM public.prod_programme_approvals WHERE programme_version_id=p_id AND kind='capacity') AND v.responsible_trainer_id IS NOT NULL AND cardinality(public.company_capacity_defects(v.capacity)||public.company_resource_defects(p_id))=0 THEN
  PERFORM public.company_handoff_submit(p_id,p_order);
 ELSE
  PERFORM public.company_handoff_submit_deferred(p_id,p_order,p_message);
 END IF;
END $function$;
REVOKE ALL ON FUNCTION public.company_handoff_to_production(uuid,uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_handoff_to_production(uuid,uuid,text,text) TO authenticated, service_role;