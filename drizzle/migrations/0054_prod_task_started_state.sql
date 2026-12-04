ALTER TABLE public.prod_tasks ADD COLUMN started_at timestamptz, ADD COLUMN started_by uuid;

CREATE OR REPLACE FUNCTION public.prod_task_complete_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE manual_change boolean;
BEGIN
  IF current_setting('prod.recompute', true) = 'on' THEN RETURN NEW; END IF;
  manual_change := NEW.due_at IS DISTINCT FROM OLD.due_at AND public.is_editor_or_admin(auth.uid());
  NEW.delivery_id := OLD.delivery_id; NEW.template_task_id := OLD.template_task_id; NEW.code := OLD.code; NEW.title := OLD.title; NEW.scope := OLD.scope;
  NEW.owner_role := OLD.owner_role; NEW.anchor := OLD.anchor; NEW.offset_days := OLD.offset_days; NEW.blocks_start := OLD.blocks_start;
  NEW.owner_id := OLD.owner_id; NEW.created_at := OLD.created_at;
  IF manual_change THEN NEW.due_manual := NEW.due_at IS NOT NULL;
  ELSE NEW.due_at := OLD.due_at; NEW.due_manual := OLD.due_manual; END IF;
  IF NEW.completed_at IS NOT NULL AND OLD.completed_at IS NULL THEN NEW.completed_at := now(); NEW.completed_by := auth.uid();
  ELSIF NEW.completed_at IS NULL THEN NEW.completed_by := NULL;
  ELSE NEW.completed_at := OLD.completed_at; NEW.completed_by := OLD.completed_by; END IF;
  -- "In progress" marker: stamped by the server, never typed in by the client.
  IF NEW.started_at IS NOT NULL AND OLD.started_at IS NULL THEN NEW.started_at := now(); NEW.started_by := auth.uid();
  ELSIF NEW.started_at IS NULL THEN NEW.started_by := NULL;
  ELSE NEW.started_at := OLD.started_at; NEW.started_by := OLD.started_by; END IF;
  RETURN NEW;
END $function$;