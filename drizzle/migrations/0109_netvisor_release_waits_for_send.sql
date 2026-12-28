CREATE OR REPLACE FUNCTION public.crm_netvisor_finish(p_transfer uuid, p_actor uuid, p_outcome text, p_key text, p_number text, p_error text)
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
    -- A send may still be on its way: a release must wait well past the function's longest run.
    IF p_outcome = 'released' AND t.created_at > now() - interval '5 minutes' THEN RAISE EXCEPTION 'NETVISOR_RELEASE_TOO_EARLY'; END IF;
    DELETE FROM public.crm_netvisor_transfers WHERE id = t.id;
    INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
    VALUES ('crm_netvisor_transfers', t.id, 'netvisor_' || p_outcome, p_actor, jsonb_build_object('installment_id', t.installment_id, 'reference', t.reference, 'error', left(coalesce(p_error, ''), 200)));
  END IF;
  RETURN p_outcome;
END $$;
REVOKE ALL ON FUNCTION public.crm_netvisor_finish(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_netvisor_finish(uuid, uuid, text, text, text, text) TO service_role;