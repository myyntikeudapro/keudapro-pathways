ALTER TABLE public.prod_tasks
  ADD COLUMN IF NOT EXISTS manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS owner_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS created_by uuid,
  ADD COLUMN IF NOT EXISTS skipped_at timestamptz,
  ADD COLUMN IF NOT EXISTS skipped_by uuid,
  ADD COLUMN IF NOT EXISTS skip_reason text;

-- Client updates may still only change due date, started and completed markers.
CREATE OR REPLACE FUNCTION public.prod_task_complete_guard()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE manual_change boolean;
BEGIN
  IF current_setting('prod.recompute', true) = 'on' THEN RETURN NEW; END IF;
  manual_change := NEW.due_at IS DISTINCT FROM OLD.due_at AND public.is_editor_or_admin(auth.uid());
  NEW.delivery_id := OLD.delivery_id; NEW.template_task_id := OLD.template_task_id; NEW.code := OLD.code; NEW.title := OLD.title; NEW.scope := OLD.scope;
  NEW.owner_role := OLD.owner_role; NEW.anchor := OLD.anchor; NEW.offset_days := OLD.offset_days; NEW.blocks_start := OLD.blocks_start;
  NEW.owner_id := OLD.owner_id; NEW.created_at := OLD.created_at;
  NEW.manual := OLD.manual; NEW.owner_manual := OLD.owner_manual; NEW.created_by := OLD.created_by;
  IF manual_change THEN NEW.due_manual := NEW.due_at IS NOT NULL OR OLD.manual;
  ELSE NEW.due_at := OLD.due_at; NEW.due_manual := OLD.due_manual; END IF;
  IF NEW.completed_at IS NOT NULL AND OLD.completed_at IS NULL THEN NEW.completed_at := now(); NEW.completed_by := auth.uid();
  ELSIF NEW.completed_at IS NULL THEN NEW.completed_by := NULL;
  ELSE NEW.completed_at := OLD.completed_at; NEW.completed_by := OLD.completed_by; END IF;
  -- "Not needed" is set only by prod_task_skip; reopening a task clears it.
  IF NEW.completed_at IS NULL THEN NEW.skipped_at := NULL; NEW.skipped_by := NULL; NEW.skip_reason := NULL;
  ELSE NEW.skipped_at := OLD.skipped_at; NEW.skipped_by := OLD.skipped_by; NEW.skip_reason := OLD.skip_reason; END IF;
  IF NEW.started_at IS NOT NULL AND OLD.started_at IS NULL THEN NEW.started_at := now(); NEW.started_by := auth.uid();
  ELSIF NEW.started_at IS NULL THEN NEW.started_by := NULL;
  ELSE NEW.started_at := OLD.started_at; NEW.started_by := OLD.started_by; END IF;
  RETURN NEW;
END $function$;

-- A hand-picked owner survives recomputation.
CREATE OR REPLACE FUNCTION public.prod_recompute(_delivery uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d public.prod_deliveries; first_s timestamptz; last_s timestamptz; first_trainer uuid;
BEGIN
  SELECT * INTO d FROM public.prod_deliveries WHERE id=_delivery; IF NOT FOUND THEN RETURN; END IF;
  SELECT min(starts_at), max(ends_at) INTO first_s, last_s FROM public.prod_sessions WHERE delivery_id=_delivery;
  SELECT b.trainer_id INTO first_trainer FROM public.prod_sessions s JOIN public.prod_trainer_bookings b ON b.session_id=s.id AND b.status<>'peruttu' WHERE s.delivery_id=_delivery ORDER BY s.starts_at, b.created_at LIMIT 1;
  PERFORM set_config('prod.recompute','on',true);
  UPDATE public.prod_tasks t SET
    due_at = CASE WHEN t.due_manual THEN t.due_at ELSE CASE t.anchor WHEN 'created' THEN d.created_at WHEN 'first_session' THEN first_s ELSE last_s END + make_interval(days => t.offset_days) END,
    owner_id = CASE WHEN t.owner_manual THEN t.owner_id ELSE CASE t.owner_role WHEN 'production' THEN d.production_owner_id WHEN 'sales' THEN d.sales_owner_id ELSE first_trainer END END
  WHERE t.delivery_id=_delivery AND t.completed_at IS NULL;
  PERFORM set_config('prod.recompute','off',true);
END $function$;

CREATE OR REPLACE FUNCTION public.prod_task_require(p_task uuid)
 RETURNS public.prod_tasks LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t public.prod_tasks;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'PROD_TASK_DENIED' USING ERRCODE='42501'; END IF;
  SELECT * INTO t FROM public.prod_tasks WHERE id=p_task FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROD_TASK_NOT_FOUND'; END IF;
  IF EXISTS(SELECT 1 FROM public.prod_deliveries WHERE id=t.delivery_id AND archived_at IS NOT NULL) THEN RAISE EXCEPTION 'PROD_TASK_ARCHIVED'; END IF;
  RETURN t;
END $function$;

CREATE OR REPLACE FUNCTION public.prod_task_owner_ok(p_owner uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT p_owner IS NULL OR public.staff_has_editor_role(p_owner) OR public.staff_user_has_role(p_owner, 'trainer');
$function$;

CREATE OR REPLACE FUNCTION public.prod_task_add(p_op uuid, p_delivery uuid, p_title text, p_owner uuid, p_due timestamptz, p_blocks boolean)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d public.prod_deliveries; v_title text := btrim(coalesce(p_title,'')); v_id uuid; v_code text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'PROD_TASK_DENIED' USING ERRCODE='42501'; END IF;
  IF p_op IS NULL THEN RAISE EXCEPTION 'PROD_TASK_OP_REQUIRED'; END IF;
  SELECT * INTO d FROM public.prod_deliveries WHERE id=p_delivery FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROD_TASK_DELIVERY_NOT_FOUND'; END IF;
  IF d.archived_at IS NOT NULL THEN RAISE EXCEPTION 'PROD_TASK_ARCHIVED'; END IF;
  IF char_length(v_title) < 2 OR char_length(v_title) > 200 THEN RAISE EXCEPTION 'PROD_TASK_TITLE'; END IF;
  IF NOT public.prod_task_owner_ok(p_owner) THEN RAISE EXCEPTION 'PROD_TASK_OWNER'; END IF;
  v_code := 'oma_' || p_op::text;
  SELECT id INTO v_id FROM public.prod_tasks WHERE delivery_id=p_delivery AND code=v_code;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  INSERT INTO public.prod_tasks(delivery_id, code, title, scope, owner_role, anchor, offset_days, blocks_start, owner_id, due_at, due_manual, manual, owner_manual, created_by)
  VALUES (p_delivery, v_code, v_title, 'specific', 'production', 'created', 0, coalesce(p_blocks,false), coalesce(p_owner, d.production_owner_id), p_due, true, true, p_owner IS NOT NULL, auth.uid())
  RETURNING id INTO v_id;
  INSERT INTO public.crm_audit(table_name,row_id,action,actor_id,changes) VALUES ('prod_tasks', v_id, 'insert', auth.uid(), jsonb_build_object('new', (SELECT to_jsonb(t) FROM public.prod_tasks t WHERE t.id=v_id)));
  RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.prod_task_update(p_task uuid, p_title text, p_owner uuid, p_due timestamptz, p_blocks boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t public.prod_tasks; v_title text := btrim(coalesce(p_title,''));
BEGIN
  t := public.prod_task_require(p_task);
  IF t.completed_at IS NOT NULL THEN RAISE EXCEPTION 'PROD_TASK_DONE'; END IF;
  IF NOT public.prod_task_owner_ok(p_owner) THEN RAISE EXCEPTION 'PROD_TASK_OWNER'; END IF;
  IF t.manual THEN
    IF char_length(v_title) < 2 OR char_length(v_title) > 200 THEN RAISE EXCEPTION 'PROD_TASK_TITLE'; END IF;
  ELSIF v_title <> t.title OR coalesce(p_blocks, t.blocks_start) <> t.blocks_start THEN
    RAISE EXCEPTION 'PROD_TASK_TEMPLATE_LOCKED';
  END IF;
  PERFORM set_config('prod.recompute','on',true);
  UPDATE public.prod_tasks SET
    title = CASE WHEN t.manual THEN v_title ELSE title END,
    blocks_start = CASE WHEN t.manual THEN coalesce(p_blocks, blocks_start) ELSE blocks_start END,
    owner_id = coalesce(p_owner, owner_id), owner_manual = p_owner IS NOT NULL,
    due_at = p_due, due_manual = t.manual OR p_due IS NOT NULL
  WHERE id = p_task;
  PERFORM set_config('prod.recompute','off',true);
  -- Automatic owner or due date comes back from the training's own rules.
  PERFORM public.prod_recompute(t.delivery_id);
END $function$;

CREATE OR REPLACE FUNCTION public.prod_task_remove(p_task uuid)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t public.prod_tasks;
BEGIN
  t := public.prod_task_require(p_task);
  IF NOT t.manual THEN RAISE EXCEPTION 'PROD_TASK_TEMPLATE_LOCKED'; END IF;
  IF t.completed_at IS NOT NULL THEN RAISE EXCEPTION 'PROD_TASK_DONE'; END IF;
  INSERT INTO public.crm_audit(table_name,row_id,action,actor_id,changes) VALUES ('prod_tasks', t.id, 'delete', auth.uid(), jsonb_build_object('old', to_jsonb(t)));
  DELETE FROM public.prod_tasks WHERE id = p_task;
END $function$;

CREATE OR REPLACE FUNCTION public.prod_task_skip(p_task uuid, p_reason text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE t public.prod_tasks; v_reason text := btrim(coalesce(p_reason,''));
BEGIN
  t := public.prod_task_require(p_task);
  IF t.manual THEN RAISE EXCEPTION 'PROD_TASK_MANUAL'; END IF;
  IF t.code = 'kouluttaja_asiakasviesti' THEN RAISE EXCEPTION 'PROD_TASK_REQUIRED'; END IF;
  IF t.completed_at IS NOT NULL THEN RAISE EXCEPTION 'PROD_TASK_DONE'; END IF;
  IF char_length(v_reason) < 10 OR char_length(v_reason) > 500 THEN RAISE EXCEPTION 'PROD_TASK_REASON'; END IF;
  PERFORM set_config('prod.recompute','on',true);
  UPDATE public.prod_tasks SET completed_at = now(), completed_by = auth.uid(), skipped_at = now(), skipped_by = auth.uid(), skip_reason = v_reason WHERE id = p_task;
  PERFORM set_config('prod.recompute','off',true);
END $function$;

REVOKE ALL ON FUNCTION public.prod_task_require(uuid), public.prod_task_owner_ok(uuid), public.prod_task_add(uuid,uuid,text,uuid,timestamptz,boolean), public.prod_task_update(uuid,text,uuid,timestamptz,boolean), public.prod_task_remove(uuid), public.prod_task_skip(uuid,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.prod_task_require(uuid), public.prod_task_owner_ok(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.prod_task_add(uuid,uuid,text,uuid,timestamptz,boolean), public.prod_task_update(uuid,text,uuid,timestamptz,boolean), public.prod_task_remove(uuid), public.prod_task_skip(uuid,text) TO authenticated, service_role;