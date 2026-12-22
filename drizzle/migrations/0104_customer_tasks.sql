CREATE TABLE public.crm_customer_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.crm_organizations(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 200),
  owner_id uuid NOT NULL,
  due_at timestamptz NOT NULL,
  completed_at timestamptz,
  completed_by uuid,
  owner_seen_at timestamptz,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  assigned_by uuid,
  op_key uuid UNIQUE,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.crm_customer_tasks IS 'Tasks that belong directly to a customer (crm_organizations), never to a sales case; sales-case tasks stay in crm_tasks. Written only through crm_customer_task_* functions.';
CREATE INDEX crm_customer_tasks_org_idx ON public.crm_customer_tasks(organization_id, due_at);
CREATE INDEX crm_customer_tasks_owner_open_idx ON public.crm_customer_tasks(owner_id, due_at) WHERE completed_at IS NULL;

GRANT SELECT ON public.crm_customer_tasks TO authenticated;
GRANT ALL ON public.crm_customer_tasks TO service_role;
ALTER TABLE public.crm_customer_tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff reads customer tasks" ON public.crm_customer_tasks FOR SELECT TO authenticated
  USING ((select public.is_editor_or_admin((select auth.uid()))));

CREATE TRIGGER crm_customer_tasks_audit AFTER INSERT OR UPDATE OR DELETE ON public.crm_customer_tasks
  FOR EACH ROW EXECUTE FUNCTION public.crm_audit_row();

-- The caller must be workspace staff (admin or editor); trainers and signed-out callers are refused.
CREATE FUNCTION public.crm_customer_task_actor() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := auth.uid();
BEGIN
  IF me IS NULL OR NOT public.staff_has_editor_role(me) THEN
    RAISE EXCEPTION 'CUSTOMER_TASK_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  RETURN me;
END $$;
REVOKE ALL ON FUNCTION public.crm_customer_task_actor() FROM PUBLIC, anon, authenticated;

-- p_lead_id exists only so that a caller mixing the two targets is refused: a sales-case task is a crm_tasks row.
CREATE FUNCTION public.crm_customer_task_create(p_organization_id uuid, p_title text, p_due_at timestamptz, p_owner_id uuid, p_op_key uuid, p_lead_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := public.crm_customer_task_actor(); org public.crm_organizations%ROWTYPE; owner uuid; name text := regexp_replace(trim(coalesce(p_title, '')), '\s+', ' ', 'g'); existing public.crm_customer_tasks%ROWTYPE; new_id uuid;
BEGIN
  IF p_organization_id IS NOT NULL AND p_lead_id IS NOT NULL THEN RAISE EXCEPTION 'CUSTOMER_TASK_TARGET_BOTH'; END IF;
  IF p_organization_id IS NULL THEN RAISE EXCEPTION 'CUSTOMER_TASK_TARGET_MISSING'; END IF;
  IF p_op_key IS NULL THEN RAISE EXCEPTION 'CUSTOMER_TASK_OP_KEY'; END IF;
  SELECT * INTO existing FROM public.crm_customer_tasks WHERE op_key = p_op_key;
  IF FOUND THEN
    IF existing.created_by <> me OR existing.organization_id <> p_organization_id THEN RAISE EXCEPTION 'CUSTOMER_TASK_OP_KEY'; END IF;
    RETURN existing.id;
  END IF;
  SELECT * INTO org FROM public.crm_organizations WHERE id = p_organization_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'CUSTOMER_TASK_CUSTOMER_NOT_FOUND'; END IF;
  IF length(name) < 2 OR length(name) > 200 THEN RAISE EXCEPTION 'CUSTOMER_TASK_TITLE'; END IF;
  IF p_due_at IS NULL THEN RAISE EXCEPTION 'CUSTOMER_TASK_DUE'; END IF;
  owner := coalesce(p_owner_id, org.owner_id);
  IF owner IS NULL OR NOT public.staff_has_editor_role(owner) THEN RAISE EXCEPTION 'CUSTOMER_TASK_OWNER'; END IF;
  INSERT INTO public.crm_customer_tasks(organization_id, title, owner_id, due_at, op_key, created_by, assigned_by, owner_seen_at)
  VALUES (p_organization_id, name, owner, p_due_at, p_op_key, me, me, CASE WHEN owner = me THEN now() END)
  RETURNING id INTO new_id;
  RETURN new_id;
END $$;

CREATE FUNCTION public.crm_customer_task_update(p_id uuid, p_title text, p_due_at timestamptz, p_owner_id uuid, p_updated_at timestamptz)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := public.crm_customer_task_actor(); t public.crm_customer_tasks%ROWTYPE; name text := regexp_replace(trim(coalesce(p_title, '')), '\s+', ' ', 'g'); stamp timestamptz := clock_timestamp();
BEGIN
  SELECT * INTO t FROM public.crm_customer_tasks WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CUSTOMER_TASK_NOT_FOUND'; END IF;
  IF p_updated_at IS NULL OR t.updated_at <> p_updated_at THEN RAISE EXCEPTION 'CUSTOMER_TASK_CHANGED'; END IF;
  IF t.completed_at IS NOT NULL THEN RAISE EXCEPTION 'CUSTOMER_TASK_DONE'; END IF;
  IF length(name) < 2 OR length(name) > 200 THEN RAISE EXCEPTION 'CUSTOMER_TASK_TITLE'; END IF;
  IF p_due_at IS NULL THEN RAISE EXCEPTION 'CUSTOMER_TASK_DUE'; END IF;
  IF p_owner_id IS NULL OR (p_owner_id <> t.owner_id AND NOT public.staff_has_editor_role(p_owner_id)) THEN RAISE EXCEPTION 'CUSTOMER_TASK_OWNER'; END IF;
  UPDATE public.crm_customer_tasks SET title = name, due_at = p_due_at, owner_id = p_owner_id, updated_at = stamp,
    assigned_at = CASE WHEN p_owner_id <> t.owner_id THEN stamp ELSE assigned_at END,
    assigned_by = CASE WHEN p_owner_id <> t.owner_id THEN me ELSE assigned_by END,
    owner_seen_at = CASE WHEN p_owner_id = t.owner_id THEN owner_seen_at WHEN p_owner_id = me THEN stamp ELSE NULL END
  WHERE id = p_id;
  RETURN stamp;
END $$;

CREATE FUNCTION public.crm_customer_task_set_done(p_id uuid, p_done boolean)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := public.crm_customer_task_actor(); t public.crm_customer_tasks%ROWTYPE; stamp timestamptz := clock_timestamp();
BEGIN
  IF p_done IS NULL THEN RAISE EXCEPTION 'CUSTOMER_TASK_NOT_FOUND'; END IF;
  SELECT * INTO t FROM public.crm_customer_tasks WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CUSTOMER_TASK_NOT_FOUND'; END IF;
  IF (t.completed_at IS NOT NULL) = p_done THEN RETURN t.updated_at; END IF;
  UPDATE public.crm_customer_tasks SET completed_at = CASE WHEN p_done THEN stamp END, completed_by = CASE WHEN p_done THEN me END, updated_at = stamp WHERE id = p_id;
  RETURN stamp;
END $$;

CREATE FUNCTION public.crm_customer_task_delete(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := public.crm_customer_task_actor(); t public.crm_customer_tasks%ROWTYPE;
BEGIN
  SELECT * INTO t FROM public.crm_customer_tasks WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CUSTOMER_TASK_NOT_FOUND'; END IF;
  IF t.completed_at IS NOT NULL THEN RAISE EXCEPTION 'CUSTOMER_TASK_DONE'; END IF;
  DELETE FROM public.crm_customer_tasks WHERE id = p_id;
END $$;

-- The owner's "new task for you" notice is this marker; only the owner can acknowledge it.
CREATE FUNCTION public.crm_customer_task_seen(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE me uuid := public.crm_customer_task_actor();
BEGIN
  UPDATE public.crm_customer_tasks SET owner_seen_at = now() WHERE id = p_id AND owner_id = me AND owner_seen_at IS NULL;
END $$;

REVOKE ALL ON FUNCTION public.crm_customer_task_create(uuid, text, timestamptz, uuid, uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.crm_customer_task_update(uuid, text, timestamptz, uuid, timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.crm_customer_task_set_done(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.crm_customer_task_delete(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.crm_customer_task_seen(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_customer_task_create(uuid, text, timestamptz, uuid, uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crm_customer_task_update(uuid, text, timestamptz, uuid, timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crm_customer_task_set_done(uuid, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crm_customer_task_delete(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.crm_customer_task_seen(uuid) TO authenticated, service_role;