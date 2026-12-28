CREATE SEQUENCE public.crm_netvisor_reference_seq START 20000;

CREATE TABLE public.crm_netvisor_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installment_id uuid NOT NULL UNIQUE REFERENCES public.crm_billing_installments(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL REFERENCES public.crm_orders(id) ON DELETE RESTRICT,
  project_number integer,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','verified','manual_review')),
  environment text NOT NULL CHECK (environment IN ('test')),
  organisation_id text NOT NULL,
  reference text NOT NULL UNIQUE CHECK (reference ~ '^[0-9]{4,20}$'),
  snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  payload_hash text NOT NULL CHECK (payload_hash ~ '^[0-9a-f]{64}$'),
  netvisor_key text CHECK (netvisor_key ~ '^[1-9][0-9]{0,14}$'),
  netvisor_invoice_number text,
  last_error text,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz,
  verified_at timestamptz
);
COMMENT ON TABLE public.crm_netvisor_transfers IS 'One Netvisor invoice transfer per billing installment. The pending row is written before the external request, so an uncertain send blocks any retry. Written only by crm_netvisor_begin / crm_netvisor_finish (service role, admin actor).';
CREATE INDEX crm_netvisor_transfers_order_idx ON public.crm_netvisor_transfers(order_id);

GRANT SELECT ON public.crm_netvisor_transfers TO authenticated;
GRANT ALL ON public.crm_netvisor_transfers TO service_role;
ALTER TABLE public.crm_netvisor_transfers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff reads Netvisor transfers" ON public.crm_netvisor_transfers FOR SELECT TO authenticated
  USING ((select public.is_editor_or_admin((select auth.uid()))));

-- Finnish reference number: base digits plus the 7-3-1 check digit.
CREATE FUNCTION public.crm_netvisor_reference(p_base bigint) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE s text := p_base::text; w int[] := ARRAY[7,3,1]; total int := 0; n int := 0; k int;
BEGIN
  IF p_base IS NULL OR p_base < 100 THEN RAISE EXCEPTION 'NETVISOR_REFERENCE_BASE'; END IF;
  FOR k IN REVERSE length(s)..1 LOOP
    total := total + substr(s, k, 1)::int * w[(n % 3) + 1];
    n := n + 1;
  END LOOP;
  RETURN s || ((10 - (total % 10)) % 10)::text;
END $$;
REVOKE ALL ON FUNCTION public.crm_netvisor_reference(bigint) FROM PUBLIC, anon, authenticated;

-- Durable checkpoint before the external request. Re-checks the contract's billing readiness under lock.
CREATE FUNCTION public.crm_netvisor_begin(p_installment uuid, p_actor uuid, p_expected_version integer, p_snapshot jsonb, p_hash text, p_environment text, p_organisation text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE oid uuid; o public.crm_orders; p public.crm_billing_plans; i public.crm_billing_installments; t public.crm_netvisor_transfers;
  today date := (now() AT TIME ZONE 'Europe/Helsinki')::date; pn integer; personal boolean;
BEGIN
  IF p_actor IS NULL OR NOT public.staff_user_has_role(p_actor, 'admin'::public.app_role) THEN RAISE EXCEPTION 'NETVISOR_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  SELECT order_id INTO oid FROM public.crm_billing_installments WHERE id = p_installment;
  IF oid IS NULL THEN RAISE EXCEPTION 'NETVISOR_INSTALLMENT_NOT_FOUND'; END IF;
  SELECT * INTO o FROM public.crm_orders WHERE id = oid FOR UPDATE;
  SELECT * INTO p FROM public.crm_billing_plans WHERE order_id = oid FOR UPDATE;
  SELECT * INTO i FROM public.crm_billing_installments WHERE id = p_installment FOR UPDATE;
  IF NOT FOUND OR p.order_id IS NULL OR p_expected_version IS NULL OR p.version <> p_expected_version THEN RAISE EXCEPTION 'NETVISOR_BILLING_CHANGED' USING ERRCODE = '40001'; END IF;
  IF EXISTS (SELECT 1 FROM public.crm_netvisor_transfers WHERE installment_id = i.id) THEN RAISE EXCEPTION 'NETVISOR_TRANSFER_EXISTS'; END IF;
  IF i.payment_status <> 'ei_laskutettu' OR i.due_on > today OR o.cancelled_at IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.prod_deliveries WHERE order_id = oid AND production_status = 'peruttu')
     OR p.total_net IS DISTINCT FROM o.total_net OR p.starts_on IS DISTINCT FROM o.starts_on OR p.ends_on IS DISTINCT FROM o.ends_on THEN
    RAISE EXCEPTION 'NETVISOR_NOT_DUE';
  END IF;
  SELECT b.project_number, coalesce(b.mt_personal, false) INTO pn, personal FROM public.booking_requests b WHERE b.id = o.lead_id;
  IF coalesce(personal, false) THEN RAISE EXCEPTION 'NETVISOR_PERSONAL_CASE'; END IF;
  IF pn IS NULL THEN RAISE EXCEPTION 'NETVISOR_PROJECT_NUMBER_MISSING'; END IF;
  IF p_snapshot IS NULL OR jsonb_typeof(p_snapshot) <> 'object' OR coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' OR p_environment IS DISTINCT FROM 'test' OR coalesce(p_organisation, '') = '' THEN
    RAISE EXCEPTION 'NETVISOR_INVALID_REQUEST';
  END IF;
  INSERT INTO public.crm_netvisor_transfers(installment_id, order_id, project_number, environment, organisation_id, reference, snapshot, payload_hash, created_by)
  VALUES (i.id, oid, pn, p_environment, p_organisation, public.crm_netvisor_reference(nextval('public.crm_netvisor_reference_seq')), p_snapshot, p_hash, p_actor)
  RETURNING * INTO t;
  INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
  VALUES ('crm_netvisor_transfers', t.id, 'netvisor_begin', p_actor, jsonb_build_object('installment_id', i.id, 'reference', t.reference, 'environment', t.environment));
  RETURN jsonb_build_object('id', t.id, 'reference', t.reference);
END $$;
REVOKE ALL ON FUNCTION public.crm_netvisor_begin(uuid, uuid, integer, jsonb, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_netvisor_begin(uuid, uuid, integer, jsonb, text, text, text) TO service_role;

-- Records the outcome. Only a verified read-back marks the installment invoiced; a definite refusal or a checked release frees it again.
CREATE FUNCTION public.crm_netvisor_finish(p_transfer uuid, p_actor uuid, p_outcome text, p_key text, p_number text, p_error text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t public.crm_netvisor_transfers; old_status text;
BEGIN
  IF p_actor IS NULL OR NOT public.staff_user_has_role(p_actor, 'admin'::public.app_role) THEN RAISE EXCEPTION 'NETVISOR_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_outcome IS NULL OR p_outcome NOT IN ('verified','manual_review','rejected','released') THEN RAISE EXCEPTION 'NETVISOR_INVALID_OUTCOME'; END IF;
  SELECT * INTO t FROM public.crm_netvisor_transfers WHERE id = p_transfer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NETVISOR_TRANSFER_NOT_FOUND'; END IF;
  IF t.state = 'verified' THEN RETURN 'verified'; END IF;
  IF p_outcome = 'verified' THEN
    IF coalesce(p_key, '') !~ '^[1-9][0-9]{0,14}$' THEN RAISE EXCEPTION 'NETVISOR_KEY_REQUIRED'; END IF;
    PERFORM 1 FROM public.crm_orders WHERE id = t.order_id FOR UPDATE;
    PERFORM 1 FROM public.crm_billing_plans WHERE order_id = t.order_id FOR UPDATE;
    SELECT payment_status INTO old_status FROM public.crm_billing_installments WHERE id = t.installment_id FOR UPDATE;
    UPDATE public.crm_netvisor_transfers SET state = 'verified', netvisor_key = p_key, netvisor_invoice_number = nullif(left(coalesce(p_number, ''), 40), ''), last_error = NULL, checked_at = now(), verified_at = now() WHERE id = t.id;
    IF old_status = 'ei_laskutettu' THEN
      UPDATE public.crm_billing_installments SET payment_status = 'laskutettu', marked_by = p_actor, marked_at = now() WHERE id = t.installment_id;
      UPDATE public.crm_billing_plans SET version = version + 1 WHERE order_id = t.order_id;
    END IF;
    INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
    VALUES ('crm_billing_installments', t.installment_id, 'netvisor_transfer', p_actor, jsonb_build_object('old', old_status, 'new', 'laskutettu', 'transfer_id', t.id, 'reference', t.reference, 'netvisor_key', p_key, 'environment', t.environment));
  ELSIF p_outcome = 'manual_review' THEN
    UPDATE public.crm_netvisor_transfers SET state = 'manual_review', netvisor_key = coalesce(CASE WHEN coalesce(p_key, '') ~ '^[1-9][0-9]{0,14}$' THEN p_key END, netvisor_key), last_error = left(coalesce(p_error, 'NETVISOR_MANUAL_REVIEW'), 200), checked_at = now() WHERE id = t.id;
  ELSE
    IF p_outcome = 'rejected' AND t.state <> 'pending' THEN RAISE EXCEPTION 'NETVISOR_INVALID_OUTCOME'; END IF;
    DELETE FROM public.crm_netvisor_transfers WHERE id = t.id;
    INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
    VALUES ('crm_netvisor_transfers', t.id, 'netvisor_' || p_outcome, p_actor, jsonb_build_object('installment_id', t.installment_id, 'reference', t.reference, 'error', left(coalesce(p_error, ''), 200)));
  END IF;
  RETURN p_outcome;
END $$;
REVOKE ALL ON FUNCTION public.crm_netvisor_finish(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_netvisor_finish(uuid, uuid, text, text, text, text) TO service_role;