DO $migration$
DECLARE def text; old_check text := '(p_trainer IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_trainer AND role IN (''admin'',''editor'',''trainer'')))';
BEGIN
 def:=pg_get_functiondef('public.company_programme_save(uuid,uuid,jsonb,jsonb,jsonb,boolean,uuid,uuid,uuid)'::regprocedure);
 IF position(old_check IN def)=0 THEN RAISE EXCEPTION 'Expected trainer validation not found'; END IF;
 def:=replace(def,old_check,'(p_trainer IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=p_trainer AND role IN (''admin'',''editor'',''trainer'')) AND NOT EXISTS(SELECT 1 FROM public.prod_programme_versions v JOIN public.exp_experts e ON e.id=v.responsible_trainer_id WHERE v.id=p_expected AND v.case_lead_id=p_case AND v.responsible_trainer_id=p_trainer AND e.user_id IS NULL AND e.status=''aktiivinen''))');
 EXECUTE def;
END $migration$;