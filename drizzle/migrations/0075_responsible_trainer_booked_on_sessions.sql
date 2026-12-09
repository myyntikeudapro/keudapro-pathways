CREATE OR REPLACE FUNCTION public.company_book_responsible_trainer(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE t uuid;
BEGIN
 SELECT responsible_trainer_id INTO t FROM public.prod_programme_versions WHERE id=p_id;
 IF t IS NULL OR NOT coalesce(public.staff_user_has_role(t,'trainer') OR public.staff_has_editor_role(t),false) THEN RETURN; END IF;
 INSERT INTO public.prod_trainer_bookings(session_id,trainer_id)
 SELECT s.id,t FROM public.prod_sessions s JOIN public.prod_deliveries d ON d.id=s.delivery_id
  WHERE d.company_programme_id=p_id AND d.training_model='company' AND d.production_status='suunnittelu' AND s.programme_session_key IS NOT NULL
   AND NOT EXISTS(SELECT 1 FROM public.prod_trainer_bookings b WHERE b.session_id=s.id AND (b.status<>'peruttu' OR b.trainer_id=t));
END $function$;
REVOKE ALL ON FUNCTION public.company_book_responsible_trainer(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.company_delivery_trainer_follow()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE old_t uuid; new_t uuid;
BEGIN
 IF NEW.company_programme_id IS NULL OR NEW.company_programme_id IS NOT DISTINCT FROM OLD.company_programme_id OR NEW.production_status<>'suunnittelu' THEN RETURN NULL; END IF;
 SELECT responsible_trainer_id INTO old_t FROM public.prod_programme_versions WHERE id=OLD.company_programme_id;
 SELECT responsible_trainer_id INTO new_t FROM public.prod_programme_versions WHERE id=NEW.company_programme_id;
 IF old_t IS NOT NULL AND new_t IS NOT NULL AND old_t<>new_t THEN
  UPDATE public.prod_trainer_bookings b SET status='peruttu'
   WHERE b.trainer_id=old_t AND b.status='varattu'
    AND b.session_id IN (SELECT id FROM public.prod_sessions WHERE delivery_id=NEW.id AND programme_session_key IS NOT NULL)
    AND NOT EXISTS(SELECT 1 FROM public.prod_actuals a WHERE a.session_id=b.session_id);
 END IF;
 PERFORM public.company_book_responsible_trainer(NEW.company_programme_id);
 RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION public.company_delivery_trainer_follow() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER company_delivery_trainer_follow AFTER UPDATE OF company_programme_id ON public.prod_deliveries
 FOR EACH ROW EXECUTE FUNCTION public.company_delivery_trainer_follow();

CREATE OR REPLACE FUNCTION public.company_sync_sessions(p_id uuid)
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
 PERFORM public.company_book_responsible_trainer(p_id);
END $function$;

DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT DISTINCT company_programme_id AS id FROM public.prod_deliveries WHERE company_programme_id IS NOT NULL AND training_model='company' AND production_status='suunnittelu' LOOP
  PERFORM public.company_book_responsible_trainer(r.id);
 END LOOP;
END $$;