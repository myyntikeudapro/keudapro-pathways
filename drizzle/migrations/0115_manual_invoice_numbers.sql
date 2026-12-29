-- Hand-recorded Netvisor invoice numbers for billing installments. Rows are never deleted: a wrong number is voided with a reason.
CREATE TABLE public.crm_manual_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installment_id uuid NOT NULL,
  order_id uuid NOT NULL REFERENCES public.crm_orders(id) ON DELETE RESTRICT,
  project_number integer,
  invoice_number text NOT NULL CHECK (invoice_number ~ '^[1-9][0-9]{0,14}$'),
  invoice_date date NOT NULL CHECK (isfinite(invoice_date)),
  recorded_by uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  voided_by uuid,
  void_reason text,
  CONSTRAINT crm_manual_invoices_void_check CHECK ((voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL) OR (voided_at IS NOT NULL AND voided_by IS NOT NULL AND length(btrim(void_reason)) > 0))
);
COMMENT ON TABLE public.crm_manual_invoices IS 'Netvisor invoice numbers typed in when an installment is invoiced by hand. installment_id has no foreign key on purpose: the history must survive a replaced billing plan. Written only by crm_set_installment_billing / crm_void_installment_invoice; never deleted.';
CREATE UNIQUE INDEX crm_manual_invoices_active_number ON public.crm_manual_invoices(invoice_number) WHERE voided_at IS NULL;
CREATE UNIQUE INDEX crm_manual_invoices_active_installment ON public.crm_manual_invoices(installment_id) WHERE voided_at IS NULL;
CREATE INDEX crm_manual_invoices_installment_idx ON public.crm_manual_invoices(installment_id);
CREATE INDEX crm_manual_invoices_order_idx ON public.crm_manual_invoices(order_id);
GRANT SELECT ON public.crm_manual_invoices TO authenticated;
GRANT ALL ON public.crm_manual_invoices TO service_role;
ALTER TABLE public.crm_manual_invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff reads manual invoices" ON public.crm_manual_invoices FOR SELECT TO authenticated
  USING ((select public.is_editor_or_admin((select auth.uid()))));

-- One invoice number never sits on two installments, whichever way it was stored (typed by hand or saved by the Netvisor transfer).
CREATE FUNCTION public.crm_invoice_number_unique() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_TABLE_NAME = 'crm_manual_invoices' THEN
    IF NEW.voided_at IS NULL THEN
      PERFORM pg_advisory_xact_lock(hashtextextended('invoice-number:' || NEW.invoice_number, 0));
      IF EXISTS (SELECT 1 FROM public.crm_netvisor_transfers t WHERE btrim(t.netvisor_invoice_number) = NEW.invoice_number AND t.installment_id <> NEW.installment_id) THEN
        RAISE EXCEPTION 'BILLING_INVOICE_NUMBER_DUPLICATE';
      END IF;
    END IF;
  ELSIF nullif(btrim(coalesce(NEW.netvisor_invoice_number, '')), '') IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('invoice-number:' || btrim(NEW.netvisor_invoice_number), 0));
    IF EXISTS (SELECT 1 FROM public.crm_manual_invoices m WHERE m.voided_at IS NULL AND m.invoice_number = btrim(NEW.netvisor_invoice_number) AND m.installment_id <> NEW.installment_id) THEN
      RAISE EXCEPTION 'NETVISOR_INVOICE_NUMBER_DUPLICATE';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.crm_invoice_number_unique() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER crm_manual_invoices_number_unique BEFORE INSERT OR UPDATE ON public.crm_manual_invoices FOR EACH ROW EXECUTE FUNCTION public.crm_invoice_number_unique();
CREATE TRIGGER crm_netvisor_transfers_number_unique BEFORE INSERT OR UPDATE OF netvisor_invoice_number ON public.crm_netvisor_transfers FOR EACH ROW EXECUTE FUNCTION public.crm_invoice_number_unique();

-- Replacing a billing plan deletes its installments; one that still carries a valid hand-recorded number must stay.
CREATE FUNCTION public.crm_installment_keeps_invoice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.crm_manual_invoices m WHERE m.installment_id = OLD.id AND m.voided_at IS NULL) THEN RAISE EXCEPTION 'BILLING_INVOICE_NUMBER_ACTIVE'; END IF;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.crm_installment_keeps_invoice() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER crm_installment_keeps_invoice BEFORE DELETE ON public.crm_billing_installments FOR EACH ROW EXECUTE FUNCTION public.crm_installment_keeps_invoice();

-- What the workspace shows for one installment: the valid invoice number (hand-recorded first, else the verified Netvisor transfer) and voided ones.
CREATE FUNCTION public.crm_installment_invoice_info(p_installment uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'invoice_number', coalesce(m.invoice_number, t.netvisor_invoice_number),
    'invoice_date', CASE WHEN m.id IS NOT NULL THEN m.invoice_date WHEN t.netvisor_invoice_number IS NOT NULL THEN (t.verified_at AT TIME ZONE 'Europe/Helsinki')::date END,
    'invoice_source', CASE WHEN m.id IS NOT NULL THEN 'manual' WHEN t.netvisor_invoice_number IS NOT NULL THEN 'netvisor' END,
    'voided_invoices', coalesce((SELECT jsonb_agg(jsonb_build_object('invoice_number', v.invoice_number, 'invoice_date', v.invoice_date, 'voided_at', v.voided_at, 'void_reason', v.void_reason) ORDER BY v.voided_at) FROM public.crm_manual_invoices v WHERE v.installment_id = p_installment AND v.voided_at IS NOT NULL), '[]'::jsonb))
  FROM (SELECT 1) one
  LEFT JOIN public.crm_manual_invoices m ON m.installment_id = p_installment AND m.voided_at IS NULL
  LEFT JOIN public.crm_netvisor_transfers t ON t.installment_id = p_installment AND t.state = 'verified' AND nullif(btrim(coalesce(t.netvisor_invoice_number, '')), '') IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.crm_installment_invoice_info(uuid) FROM PUBLIC, anon, authenticated;

-- Marks an installment by hand. Leaving "ei laskutettu" needs the Netvisor invoice number and date; going back needs an admin and a reason.
CREATE FUNCTION public.crm_set_installment_billing(p_installment_id uuid, p_status text, p_expected_version integer, p_op_key uuid, p_invoice_number text, p_invoice_date date, p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i public.crm_billing_installments; p public.crm_billing_plans; op public.crm_billing_ops; m public.crm_manual_invoices; payload jsonb; res jsonb; oid uuid; pn integer;
  num text := nullif(btrim(coalesce(p_invoice_number, '')), ''); reason text := nullif(btrim(coalesce(p_reason, '')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'BILLING_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_op_key IS NULL THEN RAISE EXCEPTION 'OP_KEY_REQUIRED'; END IF;
  payload := jsonb_build_array('billing', p_installment_id, p_status, p_expected_version, num, p_invoice_date, reason);
  PERFORM pg_advisory_xact_lock(hashtextextended('billing-op:' || p_op_key, 0));
  SELECT * INTO op FROM public.crm_billing_ops WHERE op_key = p_op_key;
  IF FOUND THEN IF op.request IS DISTINCT FROM payload THEN RAISE EXCEPTION 'OP_KEY_REUSED'; END IF; RETURN op.result; END IF;
  SELECT order_id INTO oid FROM public.crm_billing_installments WHERE id = p_installment_id;
  IF oid IS NULL THEN RAISE EXCEPTION 'INSTALLMENT_NOT_FOUND'; END IF;
  PERFORM 1 FROM public.crm_orders WHERE id = oid FOR UPDATE;
  SELECT * INTO p FROM public.crm_billing_plans WHERE order_id = oid FOR UPDATE;
  SELECT * INTO i FROM public.crm_billing_installments WHERE id = p_installment_id FOR UPDATE;
  IF NOT FOUND OR p_expected_version IS NULL OR p.version <> p_expected_version THEN RAISE EXCEPTION 'BILLING_CHANGED'; END IF;
  IF p_status IS NULL OR p_status NOT IN ('ei_laskutettu','laskutettu','maksettu') THEN RAISE EXCEPTION 'BILLING_INVALID_STATUS'; END IF;
  res := public.crm_read_billing_plan(oid);
  -- Unchanged readiness rule.
  IF p_status <> 'ei_laskutettu' AND ((res->>'stale')::boolean OR (res->>'cancelled')::boolean OR i.due_on > (now() AT TIME ZONE 'Europe/Helsinki')::date) THEN RAISE EXCEPTION 'BILLING_NOT_DUE'; END IF;
  SELECT * INTO m FROM public.crm_manual_invoices WHERE installment_id = i.id AND voided_at IS NULL;
  IF p_status = 'ei_laskutettu' THEN
    IF num IS NOT NULL OR p_invoice_date IS NOT NULL THEN RAISE EXCEPTION 'BILLING_INVOICE_NOT_EXPECTED'; END IF;
    IF i.payment_status <> 'ei_laskutettu' THEN
      IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'BILLING_REVERT_ADMIN_ONLY' USING ERRCODE = '42501'; END IF;
      IF reason IS NULL THEN RAISE EXCEPTION 'BILLING_REASON_REQUIRED'; END IF;
    END IF;
  ELSIF num IS NOT NULL OR p_invoice_date IS NOT NULL THEN
    IF num IS NULL OR p_invoice_date IS NULL OR NOT isfinite(p_invoice_date) THEN RAISE EXCEPTION 'BILLING_INVOICE_REQUIRED'; END IF;
    IF num !~ '^[1-9][0-9]{0,14}$' THEN RAISE EXCEPTION 'BILLING_INVOICE_NUMBER_INVALID'; END IF;
    IF m.id IS NOT NULL THEN
      -- A valid number stays until an admin voids it; it is never silently replaced.
      IF m.invoice_number <> num OR m.invoice_date <> p_invoice_date THEN RAISE EXCEPTION 'BILLING_INVOICE_NUMBER_ACTIVE'; END IF;
    ELSE
      PERFORM pg_advisory_xact_lock(hashtextextended('invoice-number:' || num, 0));
      IF EXISTS (SELECT 1 FROM public.crm_manual_invoices x WHERE x.invoice_number = num AND x.voided_at IS NULL)
         OR EXISTS (SELECT 1 FROM public.crm_netvisor_transfers t WHERE btrim(t.netvisor_invoice_number) = num AND t.installment_id <> i.id) THEN
        RAISE EXCEPTION 'BILLING_INVOICE_NUMBER_DUPLICATE';
      END IF;
      SELECT b.project_number INTO pn FROM public.crm_orders o JOIN public.booking_requests b ON b.id = o.lead_id WHERE o.id = oid;
      INSERT INTO public.crm_manual_invoices(installment_id, order_id, project_number, invoice_number, invoice_date, recorded_by)
      VALUES (i.id, oid, pn, num, p_invoice_date, auth.uid()) RETURNING * INTO m;
    END IF;
  ELSIF i.payment_status = 'ei_laskutettu' AND m.id IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.crm_netvisor_transfers t WHERE t.installment_id = i.id AND t.state = 'verified' AND nullif(btrim(coalesce(t.netvisor_invoice_number, '')), '') IS NOT NULL) THEN
    RAISE EXCEPTION 'BILLING_INVOICE_REQUIRED';
  END IF;
  UPDATE public.crm_billing_installments SET payment_status = p_status, marked_by = auth.uid(), marked_at = now() WHERE id = i.id;
  UPDATE public.crm_billing_plans SET version = version + 1 WHERE order_id = oid;
  res := public.crm_read_billing_plan(oid);
  INSERT INTO public.crm_billing_ops(op_key, order_id, request, result, actor_id) VALUES (p_op_key, oid, payload, res, auth.uid());
  INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
  VALUES ('crm_billing_installments', i.id, 'manual_payment', auth.uid(), jsonb_build_object('old', i.payment_status, 'new', p_status, 'op_key', p_op_key, 'reason', reason, 'invoice_number', m.invoice_number, 'invoice_date', m.invoice_date, 'manual_invoice_id', m.id));
  RETURN res;
END $$;
REVOKE ALL ON FUNCTION public.crm_set_installment_billing(uuid, text, integer, uuid, text, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_set_installment_billing(uuid, text, integer, uuid, text, date, text) TO authenticated;

-- The earlier four-value call keeps working for an already published app, under the same rules: without a number, date or reason it can no longer skip them.
CREATE OR REPLACE FUNCTION public.crm_set_installment_payment(p_installment_id uuid, p_status text, p_expected_version integer, p_op_key uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN public.crm_set_installment_billing(p_installment_id, p_status, p_expected_version, p_op_key, NULL, NULL, NULL);
END $$;
REVOKE ALL ON FUNCTION public.crm_set_installment_payment(uuid, text, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_set_installment_payment(uuid, text, integer, uuid) TO authenticated;

-- Voids a hand-recorded invoice number (admin, written reason). Only then can the installment be invoiced again or sent to Netvisor.
CREATE FUNCTION public.crm_void_installment_invoice(p_installment_id uuid, p_reason text, p_expected_version integer, p_op_key uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i public.crm_billing_installments; p public.crm_billing_plans; op public.crm_billing_ops; m public.crm_manual_invoices; payload jsonb; res jsonb; oid uuid;
  reason text := nullif(btrim(coalesce(p_reason, '')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'BILLING_VOID_ADMIN_ONLY' USING ERRCODE = '42501'; END IF;
  IF p_op_key IS NULL THEN RAISE EXCEPTION 'OP_KEY_REQUIRED'; END IF;
  payload := jsonb_build_array('void_invoice', p_installment_id, p_expected_version, reason);
  PERFORM pg_advisory_xact_lock(hashtextextended('billing-op:' || p_op_key, 0));
  SELECT * INTO op FROM public.crm_billing_ops WHERE op_key = p_op_key;
  IF FOUND THEN IF op.request IS DISTINCT FROM payload THEN RAISE EXCEPTION 'OP_KEY_REUSED'; END IF; RETURN op.result; END IF;
  SELECT order_id INTO oid FROM public.crm_billing_installments WHERE id = p_installment_id;
  IF oid IS NULL THEN RAISE EXCEPTION 'INSTALLMENT_NOT_FOUND'; END IF;
  PERFORM 1 FROM public.crm_orders WHERE id = oid FOR UPDATE;
  SELECT * INTO p FROM public.crm_billing_plans WHERE order_id = oid FOR UPDATE;
  SELECT * INTO i FROM public.crm_billing_installments WHERE id = p_installment_id FOR UPDATE;
  IF NOT FOUND OR p_expected_version IS NULL OR p.version <> p_expected_version THEN RAISE EXCEPTION 'BILLING_CHANGED'; END IF;
  IF reason IS NULL THEN RAISE EXCEPTION 'BILLING_REASON_REQUIRED'; END IF;
  IF i.payment_status <> 'ei_laskutettu' THEN RAISE EXCEPTION 'BILLING_VOID_REQUIRES_REVERT'; END IF;
  SELECT * INTO m FROM public.crm_manual_invoices WHERE installment_id = i.id AND voided_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'BILLING_INVOICE_NOT_FOUND'; END IF;
  UPDATE public.crm_manual_invoices SET voided_at = now(), voided_by = auth.uid(), void_reason = reason WHERE id = m.id;
  UPDATE public.crm_billing_plans SET version = version + 1 WHERE order_id = oid;
  res := public.crm_read_billing_plan(oid);
  INSERT INTO public.crm_billing_ops(op_key, order_id, request, result, actor_id) VALUES (p_op_key, oid, payload, res, auth.uid());
  INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
  VALUES ('crm_billing_installments', i.id, 'void_invoice_number', auth.uid(), jsonb_build_object('manual_invoice_id', m.id, 'invoice_number', m.invoice_number, 'invoice_date', m.invoice_date, 'reason', reason, 'op_key', p_op_key));
  RETURN res;
END $$;
REVOKE ALL ON FUNCTION public.crm_void_installment_invoice(uuid, text, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_void_installment_invoice(uuid, text, integer, uuid) TO authenticated;

-- The Netvisor transfer refuses an installment that carries a valid hand-recorded invoice number.
CREATE OR REPLACE FUNCTION public.crm_netvisor_begin(p_installment uuid, p_actor uuid, p_expected_version integer, p_snapshot jsonb, p_hash text, p_environment text, p_organisation text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  -- A hand-recorded invoice number that has not been voided means the installment was already invoiced by hand.
  IF EXISTS (SELECT 1 FROM public.crm_manual_invoices m WHERE m.installment_id = i.id AND m.voided_at IS NULL) THEN RAISE EXCEPTION 'NETVISOR_MANUAL_INVOICE_ACTIVE'; END IF;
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
END $function$;

-- The billing plan read also returns each installment's invoice number; the readiness rule itself is unchanged.
CREATE OR REPLACE FUNCTION public.crm_read_billing_plan(p_order_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE o public.crm_orders; p public.crm_billing_plans; rows jsonb; today date:=(now() AT TIME ZONE 'Europe/Helsinki')::date; stale boolean; cancelled boolean; count_rows integer; sum_amount numeric; invalid boolean;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'BILLING_FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM public.crm_orders WHERE id=p_order_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;
 SELECT * INTO p FROM public.crm_billing_plans WHERE order_id=o.id;
 SELECT count(*),sum(amount) INTO count_rows,sum_amount FROM public.crm_billing_installments WHERE order_id=o.id;
 invalid:=p.order_id IS NOT NULL AND (count_rows=0 OR sum_amount IS DISTINCT FROM o.total_net OR (p.mode IN ('start','end') AND (count_rows<>1 OR EXISTS(SELECT 1 FROM public.crm_billing_installments WHERE order_id=o.id AND due_on IS DISTINCT FROM CASE WHEN p.mode='start' THEN o.starts_on ELSE o.ends_on END))));
 stale:=p.order_id IS NOT NULL AND (p.total_net IS DISTINCT FROM o.total_net OR p.starts_on IS DISTINCT FROM o.starts_on OR p.ends_on IS DISTINCT FROM o.ends_on OR invalid);
 cancelled:=o.cancelled_at IS NOT NULL OR EXISTS(SELECT 1 FROM public.prod_deliveries WHERE order_id=o.id AND production_status='peruttu');
 SELECT coalesce(jsonb_agg(to_jsonb(i)||public.crm_installment_invoice_info(i.id)||jsonb_build_object('due',p.order_id IS NOT NULL AND i.due_on<=today AND i.payment_status='ei_laskutettu' AND NOT coalesce(stale,false) AND NOT cancelled) ORDER BY seq),'[]'::jsonb) INTO rows FROM public.crm_billing_installments i WHERE order_id=o.id;
 RETURN jsonb_build_object('order',to_jsonb(o),'plan',CASE WHEN p.order_id IS NULL THEN NULL ELSE to_jsonb(p) END,'installments',rows,'stale',coalesce(stale,false),'cancelled',cancelled,'today',today);
END $function$;
NOTIFY pgrst, 'reload schema';
