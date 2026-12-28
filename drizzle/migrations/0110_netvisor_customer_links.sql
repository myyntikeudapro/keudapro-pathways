CREATE TABLE public.crm_netvisor_customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.crm_organizations(id) ON DELETE RESTRICT,
  environment text NOT NULL CHECK (environment IN ('test')),
  organisation_id text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','verified')),
  netvisor_key text CHECK (netvisor_key ~ '^[1-9][0-9]{0,14}$'),
  netvisor_code text,
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  last_error text,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz,
  UNIQUE (organization_id, environment, organisation_id),
  CHECK (state <> 'verified' OR netvisor_key IS NOT NULL)
);
COMMENT ON TABLE public.crm_netvisor_customers IS 'Which workspace customer was created in which Netvisor company. The pending row is written before the external request, so an unclear answer blocks a second creation. Written only by crm_netvisor_customer_begin / crm_netvisor_customer_finish (service role, admin actor).';

GRANT SELECT ON public.crm_netvisor_customers TO authenticated;
GRANT ALL ON public.crm_netvisor_customers TO service_role;
ALTER TABLE public.crm_netvisor_customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff reads Netvisor customers" ON public.crm_netvisor_customers FOR SELECT TO authenticated
  USING ((select public.is_editor_or_admin((select auth.uid()))));

CREATE FUNCTION public.crm_netvisor_customer_begin(p_organization uuid, p_actor uuid, p_snapshot jsonb, p_hash text, p_environment text, p_organisation text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.crm_netvisor_customers;
BEGIN
  IF p_actor IS NULL OR NOT public.staff_user_has_role(p_actor, 'admin'::public.app_role) THEN RAISE EXCEPTION 'NETVISOR_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_snapshot IS NULL OR jsonb_typeof(p_snapshot) <> 'object' OR coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' OR p_environment IS DISTINCT FROM 'test' OR coalesce(p_organisation, '') = '' THEN
    RAISE EXCEPTION 'NETVISOR_INVALID_REQUEST';
  END IF;
  PERFORM 1 FROM public.crm_organizations WHERE id = p_organization FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NETVISOR_CUSTOMER_SOURCE_NOT_FOUND'; END IF;
  SELECT * INTO c FROM public.crm_netvisor_customers WHERE organization_id = p_organization AND environment = p_environment AND organisation_id = p_organisation FOR UPDATE;
  IF FOUND THEN
    IF c.state = 'verified' THEN RAISE EXCEPTION 'NETVISOR_CUSTOMER_EXISTS'; END IF;
    -- An earlier request may still be on its way: wait well past the function's longest run.
    IF c.started_at > now() - interval '5 minutes' THEN RAISE EXCEPTION 'NETVISOR_CUSTOMER_IN_PROGRESS'; END IF;
    UPDATE public.crm_netvisor_customers SET snapshot = p_snapshot, payload_hash = p_hash, started_at = now(), created_by = p_actor, last_error = NULL WHERE id = c.id;
  ELSE
    INSERT INTO public.crm_netvisor_customers(organization_id, environment, organisation_id, snapshot, payload_hash, created_by)
    VALUES (p_organization, p_environment, p_organisation, p_snapshot, p_hash, p_actor) RETURNING * INTO c;
  END IF;
  INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
  VALUES ('crm_netvisor_customers', c.id, 'netvisor_customer_begin', p_actor, jsonb_build_object('organization_id', p_organization, 'environment', p_environment));
  RETURN c.id;
END $$;
REVOKE ALL ON FUNCTION public.crm_netvisor_customer_begin(uuid, uuid, jsonb, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_netvisor_customer_begin(uuid, uuid, jsonb, text, text, text) TO service_role;

CREATE FUNCTION public.crm_netvisor_customer_finish(p_id uuid, p_actor uuid, p_outcome text, p_key text, p_code text, p_error text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c public.crm_netvisor_customers;
BEGIN
  IF p_actor IS NULL OR NOT public.staff_user_has_role(p_actor, 'admin'::public.app_role) THEN RAISE EXCEPTION 'NETVISOR_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('verified','rejected','uncertain') THEN RAISE EXCEPTION 'NETVISOR_INVALID_OUTCOME'; END IF;
  SELECT * INTO c FROM public.crm_netvisor_customers WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NETVISOR_CUSTOMER_ROW_NOT_FOUND'; END IF;
  IF c.state = 'verified' THEN RETURN 'verified'; END IF;
  IF p_outcome = 'verified' THEN
    IF coalesce(p_key, '') !~ '^[1-9][0-9]{0,14}$' THEN RAISE EXCEPTION 'NETVISOR_KEY_REQUIRED'; END IF;
    UPDATE public.crm_netvisor_customers SET state = 'verified', netvisor_key = p_key, netvisor_code = nullif(left(coalesce(p_code, ''), 50), ''), last_error = nullif(left(coalesce(p_error, ''), 200), ''), verified_at = now() WHERE id = c.id;
    INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
    VALUES ('crm_netvisor_customers', c.id, 'netvisor_customer_created', p_actor, jsonb_build_object('organization_id', c.organization_id, 'netvisor_key', p_key, 'environment', c.environment));
  ELSIF p_outcome = 'rejected' THEN
    DELETE FROM public.crm_netvisor_customers WHERE id = c.id;
    INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
    VALUES ('crm_netvisor_customers', c.id, 'netvisor_customer_rejected', p_actor, jsonb_build_object('organization_id', c.organization_id, 'error', left(coalesce(p_error, ''), 200)));
  ELSE
    UPDATE public.crm_netvisor_customers SET last_error = left(coalesce(p_error, 'NETVISOR_NO_RESPONSE'), 200) WHERE id = c.id;
  END IF;
  RETURN p_outcome;
END $$;
REVOKE ALL ON FUNCTION public.crm_netvisor_customer_finish(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_netvisor_customer_finish(uuid, uuid, text, text, text, text) TO service_role;