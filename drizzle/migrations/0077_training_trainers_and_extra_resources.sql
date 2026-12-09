CREATE TABLE public.prod_training_resources (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 case_lead_id uuid NOT NULL REFERENCES public.booking_requests(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('kouluttaja','apukouluttaja','tyopaikkaohjaaja','tila','laite','muu')),
 trainer_ref uuid,
 label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 200),
 all_sessions boolean NOT NULL DEFAULT true,
 session_note text CHECK (session_note IS NULL OR length(session_note) <= 300),
 note text CHECK (note IS NULL OR length(note) <= 500),
 added_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT prod_training_resources_trainer_kind CHECK ((kind IN ('kouluttaja','apukouluttaja')) = (trainer_ref IS NOT NULL))
);
CREATE INDEX prod_training_resources_case_idx ON public.prod_training_resources (case_lead_id);
CREATE UNIQUE INDEX prod_training_resources_trainer_once ON public.prod_training_resources (case_lead_id, trainer_ref) WHERE trainer_ref IS NOT NULL;
GRANT SELECT ON public.prod_training_resources TO authenticated;
GRANT ALL ON public.prod_training_resources TO service_role;
ALTER TABLE public.prod_training_resources ENABLE ROW LEVEL SECURITY;
CREATE POLICY "staff read training resources" ON public.prod_training_resources FOR SELECT TO authenticated USING (public.is_editor_or_admin(auth.uid()) AND public.mt_can_case(case_lead_id));
CREATE TRIGGER audit_prod_training_resources AFTER INSERT OR UPDATE OR DELETE ON public.prod_training_resources FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();

CREATE OR REPLACE FUNCTION public.company_team_case(p_case uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE b public.booking_requests; v public.prod_programme_versions;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'COMPANY_ACCESS_DENIED' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM public.booking_requests WHERE id=p_case;
 IF NOT FOUND THEN RAISE EXCEPTION 'COMPANY_NOT_FOUND'; END IF;
 IF b.mt_personal THEN RAISE EXCEPTION 'COMPANY_PERSONAL_CASE_DENIED' USING ERRCODE='42501'; END IF;
 SELECT * INTO v FROM public.prod_programme_versions WHERE id=b.company_programme_id;
 IF NOT coalesce(public.has_role(auth.uid(),'admin') OR auth.uid()=ANY(ARRAY[b.owner_id,b.mt_production_owner,v.sales_owner_id,v.production_owner_id])
   OR EXISTS(SELECT 1 FROM public.prod_deliveries d WHERE d.company_programme_id=b.company_programme_id AND d.production_owner_id=auth.uid()),false)
 THEN RAISE EXCEPTION 'COMPANY_TEAM_OWNER_REQUIRED' USING ERRCODE='42501'; END IF;
 RETURN b.company_programme_id;
END $$;
REVOKE ALL ON FUNCTION public.company_team_case(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.company_trainer_label(p_trainer uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n text;
BEGIN
 SELECT name INTO n FROM public.exp_experts WHERE id=p_trainer AND status='aktiivinen' AND user_id IS NULL;
 IF n IS NOT NULL THEN RETURN n; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_trainer AND role IN ('admin','editor','trainer')) THEN RETURN NULL; END IF;
 SELECT name INTO n FROM public.exp_experts WHERE user_id=p_trainer AND status='aktiivinen' ORDER BY created_at LIMIT 1;
 IF n IS NULL THEN SELECT nullif(trim(display_name),'') INTO n FROM public.staff_profiles WHERE user_id=p_trainer; END IF;
 RETURN coalesce(nullif(trim(n),''),'Kouluttaja');
END $$;
REVOKE ALL ON FUNCTION public.company_trainer_label(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.company_book_co_trainer(p_case uuid, p_trainer uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 IF NOT coalesce(public.staff_user_has_role(p_trainer,'trainer') OR public.staff_has_editor_role(p_trainer),false) THEN RETURN; END IF;
 INSERT INTO public.prod_trainer_bookings(session_id,trainer_id)
 SELECT s.id,p_trainer FROM public.booking_requests b JOIN public.prod_deliveries d ON d.company_programme_id=b.company_programme_id JOIN public.prod_sessions s ON s.delivery_id=d.id
  WHERE b.id=p_case AND d.training_model='company' AND d.archived_at IS NULL AND d.production_status<>'peruttu'
   AND NOT EXISTS(SELECT 1 FROM public.prod_actuals a WHERE a.session_id=s.id)
 ON CONFLICT (session_id,trainer_id) DO UPDATE SET status='varattu' WHERE public.prod_trainer_bookings.status='peruttu';
END $$;
REVOKE ALL ON FUNCTION public.company_book_co_trainer(uuid,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.company_trainer_add(p_case uuid, p_trainer uuid, p_role text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE cur uuid; n text; result uuid;
BEGIN
 cur:=public.company_team_case(p_case);
 IF p_role IS NULL OR p_role NOT IN ('kouluttaja','apukouluttaja') THEN RAISE EXCEPTION 'COMPANY_TRAINER_ROLE_INVALID'; END IF;
 PERFORM pg_advisory_xact_lock(7311041);
 n:=public.company_trainer_label(p_trainer);
 IF p_trainer IS NULL OR n IS NULL THEN RAISE EXCEPTION 'COMPANY_RESPONSIBILITIES_INVALID'; END IF;
 IF EXISTS(SELECT 1 FROM public.prod_programme_versions WHERE id=cur AND responsible_trainer_id=p_trainer)
   OR EXISTS(SELECT 1 FROM public.prod_training_resources WHERE case_lead_id=p_case AND trainer_ref=p_trainer) THEN RAISE EXCEPTION 'COMPANY_TRAINER_DUPLICATE'; END IF;
 INSERT INTO public.prod_training_resources(case_lead_id,kind,trainer_ref,label,added_by) VALUES(p_case,p_role,p_trainer,n,auth.uid()) RETURNING id INTO result;
 PERFORM public.company_book_co_trainer(p_case,p_trainer);
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.company_trainer_remove(p_resource uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.prod_training_resources;
BEGIN
 SELECT * INTO r FROM public.prod_training_resources WHERE id=p_resource;
 IF NOT FOUND OR r.trainer_ref IS NULL THEN RAISE EXCEPTION 'COMPANY_RESOURCE_NOT_FOUND'; END IF;
 PERFORM public.company_team_case(r.case_lead_id);
 PERFORM pg_advisory_xact_lock(7311041);
 DELETE FROM public.prod_training_resources WHERE id=r.id;
 UPDATE public.prod_trainer_bookings k SET status='peruttu'
  WHERE k.trainer_id=r.trainer_ref AND k.status='varattu'
   AND k.session_id IN (SELECT s.id FROM public.booking_requests b JOIN public.prod_deliveries d ON d.company_programme_id=b.company_programme_id JOIN public.prod_sessions s ON s.delivery_id=d.id WHERE b.id=r.case_lead_id)
   AND NOT EXISTS(SELECT 1 FROM public.prod_actuals a WHERE a.session_id=k.session_id);
END $$;

CREATE OR REPLACE FUNCTION public.company_trainer_promote(p_resource uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.prod_training_resources; cur uuid; old_t uuid; result uuid; n text;
BEGIN
 SELECT * INTO r FROM public.prod_training_resources WHERE id=p_resource;
 IF NOT FOUND OR r.trainer_ref IS NULL THEN RAISE EXCEPTION 'COMPANY_RESOURCE_NOT_FOUND'; END IF;
 cur:=public.company_team_case(r.case_lead_id);
 IF cur IS NULL THEN RAISE EXCEPTION 'COMPANY_NOT_FOUND'; END IF;
 SELECT responsible_trainer_id INTO old_t FROM public.prod_programme_versions WHERE id=cur;
 result:=public.company_assign_trainer(cur,r.trainer_ref);
 DELETE FROM public.prod_training_resources WHERE id=r.id;
 IF old_t IS NOT NULL AND old_t<>r.trainer_ref THEN
  n:=public.company_trainer_label(old_t);
  IF n IS NOT NULL THEN
   INSERT INTO public.prod_training_resources(case_lead_id,kind,trainer_ref,label,added_by) VALUES(r.case_lead_id,'kouluttaja',old_t,n,auth.uid());
   PERFORM public.company_book_co_trainer(r.case_lead_id,old_t);
  END IF;
 END IF;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.company_resource_save(p_case uuid, p_resource uuid, p_kind text, p_label text, p_all boolean, p_sessions text, p_note text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.prod_training_resources; result uuid; lbl text:=trim(regexp_replace(coalesce(p_label,''),'\s+',' ','g'));
BEGIN
 IF p_kind IS NULL OR p_kind NOT IN ('tyopaikkaohjaaja','tila','laite','muu') THEN RAISE EXCEPTION 'COMPANY_RESOURCE_KIND_INVALID'; END IF;
 IF length(lbl) NOT BETWEEN 1 AND 200 OR length(coalesce(p_sessions,''))>300 OR length(coalesce(p_note,''))>500 THEN RAISE EXCEPTION 'COMPANY_RESOURCE_TEXT_INVALID'; END IF;
 IF p_resource IS NULL THEN
  PERFORM public.company_team_case(p_case);
  INSERT INTO public.prod_training_resources(case_lead_id,kind,label,all_sessions,session_note,note,added_by)
  VALUES(p_case,p_kind,lbl,coalesce(p_all,true),CASE WHEN coalesce(p_all,true) THEN NULL ELSE nullif(trim(p_sessions),'') END,nullif(trim(p_note),''),auth.uid()) RETURNING id INTO result;
  RETURN result;
 END IF;
 SELECT * INTO r FROM public.prod_training_resources WHERE id=p_resource FOR UPDATE;
 IF NOT FOUND OR r.trainer_ref IS NOT NULL THEN RAISE EXCEPTION 'COMPANY_RESOURCE_NOT_FOUND'; END IF;
 PERFORM public.company_team_case(r.case_lead_id);
 UPDATE public.prod_training_resources SET kind=p_kind,label=lbl,all_sessions=coalesce(p_all,true),session_note=CASE WHEN coalesce(p_all,true) THEN NULL ELSE nullif(trim(p_sessions),'') END,note=nullif(trim(p_note),''),updated_at=now() WHERE id=r.id;
 RETURN r.id;
END $$;

CREATE OR REPLACE FUNCTION public.company_resource_remove(p_resource uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r public.prod_training_resources;
BEGIN
 SELECT * INTO r FROM public.prod_training_resources WHERE id=p_resource;
 IF NOT FOUND OR r.trainer_ref IS NOT NULL THEN RAISE EXCEPTION 'COMPANY_RESOURCE_NOT_FOUND'; END IF;
 PERFORM public.company_team_case(r.case_lead_id);
 DELETE FROM public.prod_training_resources WHERE id=r.id;
END $$;

REVOKE ALL ON FUNCTION public.company_trainer_add(uuid,uuid,text), public.company_trainer_remove(uuid), public.company_trainer_promote(uuid), public.company_resource_save(uuid,uuid,text,text,boolean,text,text), public.company_resource_remove(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.company_trainer_add(uuid,uuid,text), public.company_trainer_remove(uuid), public.company_trainer_promote(uuid), public.company_resource_save(uuid,uuid,text,text,boolean,text,text), public.company_resource_remove(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.company_book_responsible_trainer(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE t uuid; c uuid;
BEGIN
 SELECT responsible_trainer_id, case_lead_id INTO t, c FROM public.prod_programme_versions WHERE id=p_id;
 IF t IS NOT NULL AND coalesce(public.staff_user_has_role(t,'trainer') OR public.staff_has_editor_role(t),false) THEN
  INSERT INTO public.prod_trainer_bookings(session_id,trainer_id)
  SELECT s.id,t FROM public.prod_sessions s JOIN public.prod_deliveries d ON d.id=s.delivery_id
   WHERE d.company_programme_id=p_id AND d.training_model='company' AND d.production_status='suunnittelu' AND s.programme_session_key IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM public.prod_trainer_bookings b WHERE b.session_id=s.id AND (b.trainer_id=t OR (b.status<>'peruttu'
      AND NOT EXISTS(SELECT 1 FROM public.prod_training_resources r WHERE r.case_lead_id=c AND r.trainer_ref=b.trainer_id))));
 END IF;
 INSERT INTO public.prod_trainer_bookings(session_id,trainer_id)
 SELECT s.id,r.trainer_ref FROM public.prod_training_resources r JOIN public.prod_deliveries d ON d.company_programme_id=p_id JOIN public.prod_sessions s ON s.delivery_id=d.id
  WHERE r.case_lead_id=c AND r.trainer_ref IS NOT NULL AND d.training_model='company' AND d.production_status='suunnittelu' AND s.programme_session_key IS NOT NULL
   AND (public.staff_user_has_role(r.trainer_ref,'trainer') OR public.staff_has_editor_role(r.trainer_ref))
   AND NOT EXISTS(SELECT 1 FROM public.prod_actuals a WHERE a.session_id=s.id)
 ON CONFLICT (session_id,trainer_id) DO NOTHING;
END $$;