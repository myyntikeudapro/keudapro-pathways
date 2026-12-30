-- Netvisor phase 3b (owner-approved 30.12.2026): transfer records may name the real company, but only as a
-- fixed environment+organisation pair and only once a separate release row is opened. Nothing is opened here.
CREATE TABLE public.crm_netvisor_release (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  production_open boolean NOT NULL DEFAULT false,
  changed_at timestamptz NOT NULL DEFAULT now(),
  note text
);
REVOKE ALL ON public.crm_netvisor_release FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.crm_netvisor_release TO authenticated;
GRANT ALL ON public.crm_netvisor_release TO service_role;
ALTER TABLE public.crm_netvisor_release ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff reads Netvisor release" ON public.crm_netvisor_release FOR SELECT TO authenticated
  USING ((SELECT public.is_editor_or_admin((SELECT auth.uid()))));
INSERT INTO public.crm_netvisor_release (id, production_open, note) VALUES (true, false, 'Suljettu: avataan vasta vaiheessa 3d omistajan erillisellä hyväksynnällä');

CREATE FUNCTION public.crm_netvisor_target_pair(p_environment text, p_organisation text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT coalesce((p_environment = 'test' AND p_organisation = '4715299-2') OR (p_environment = 'production' AND p_organisation = '2764396-2'), false)
$$;
REVOKE ALL ON FUNCTION public.crm_netvisor_target_pair(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_netvisor_target_pair(text, text) TO service_role;

CREATE FUNCTION public.crm_netvisor_production_open() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT production_open FROM public.crm_netvisor_release WHERE id), false)
$$;
REVOKE ALL ON FUNCTION public.crm_netvisor_production_open() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_netvisor_production_open() TO service_role;

ALTER TABLE public.crm_netvisor_transfers DROP CONSTRAINT crm_netvisor_transfers_environment_check;
ALTER TABLE public.crm_netvisor_transfers ADD CONSTRAINT crm_netvisor_transfers_environment_check CHECK (
  (environment = 'test' AND organisation_id = '4715299-2') OR (environment = 'production' AND organisation_id = '2764396-2'));

ALTER TABLE public.crm_netvisor_customers DROP CONSTRAINT crm_netvisor_customers_environment_check;
ALTER TABLE public.crm_netvisor_customers ADD CONSTRAINT crm_netvisor_customers_environment_check CHECK (
  (environment = 'test' AND organisation_id = '4715299-2') OR (environment = 'production' AND organisation_id = '2764396-2'));

ALTER TABLE public.crm_netvisor_products DROP CONSTRAINT crm_netvisor_products_environment_check;
ALTER TABLE public.crm_netvisor_products ADD CONSTRAINT crm_netvisor_products_environment_check CHECK (
  (environment = 'test' AND organisation_id = '4715299-2') OR (environment = 'production' AND organisation_id = '2764396-2'));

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
  IF p_snapshot IS NULL OR jsonb_typeof(p_snapshot) <> 'object' OR coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' OR NOT public.crm_netvisor_target_pair(p_environment, p_organisation) THEN
    RAISE EXCEPTION 'NETVISOR_INVALID_REQUEST';
  END IF;
  -- The real company stays shut until the owner-approved release row is opened in a later, separate change.
  IF p_environment = 'production' AND NOT public.crm_netvisor_production_open() THEN RAISE EXCEPTION 'NETVISOR_PRODUCTION_CLOSED' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.crm_netvisor_transfers(installment_id, order_id, project_number, environment, organisation_id, reference, snapshot, payload_hash, created_by)
  VALUES (i.id, oid, pn, p_environment, p_organisation, public.crm_netvisor_reference(nextval('public.crm_netvisor_reference_seq')), p_snapshot, p_hash, p_actor)
  RETURNING * INTO t;
  INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
  VALUES ('crm_netvisor_transfers', t.id, 'netvisor_begin', p_actor, jsonb_build_object('installment_id', i.id, 'reference', t.reference, 'environment', t.environment));
  RETURN jsonb_build_object('id', t.id, 'reference', t.reference);
END $function$;

CREATE OR REPLACE FUNCTION public.crm_netvisor_customer_begin(p_organization uuid, p_actor uuid, p_snapshot jsonb, p_hash text, p_environment text, p_organisation text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.crm_netvisor_customers;
BEGIN
  IF p_actor IS NULL OR NOT public.staff_user_has_role(p_actor, 'admin'::public.app_role) THEN RAISE EXCEPTION 'NETVISOR_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_snapshot IS NULL OR jsonb_typeof(p_snapshot) <> 'object' OR coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' OR NOT public.crm_netvisor_target_pair(p_environment, p_organisation) THEN
    RAISE EXCEPTION 'NETVISOR_INVALID_REQUEST';
  END IF;
  -- The real company stays shut until the owner-approved release row is opened in a later, separate change.
  IF p_environment = 'production' AND NOT public.crm_netvisor_production_open() THEN RAISE EXCEPTION 'NETVISOR_PRODUCTION_CLOSED' USING ERRCODE = '42501'; END IF;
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
END $function$;

CREATE OR REPLACE FUNCTION public.crm_netvisor_product_begin(p_product uuid, p_actor uuid, p_snapshot jsonb, p_hash text, p_environment text, p_organisation text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.crm_netvisor_products; r public.cat_products;
BEGIN
  IF p_actor IS NULL OR NOT public.staff_user_has_role(p_actor, 'admin'::public.app_role) THEN RAISE EXCEPTION 'NETVISOR_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_snapshot IS NULL OR jsonb_typeof(p_snapshot) <> 'object' OR coalesce(p_hash, '') !~ '^[0-9a-f]{64}$' OR NOT public.crm_netvisor_target_pair(p_environment, p_organisation) THEN
    RAISE EXCEPTION 'NETVISOR_INVALID_REQUEST';
  END IF;
  -- The real company stays shut until the owner-approved release row is opened in a later, separate change.
  IF p_environment = 'production' AND NOT public.crm_netvisor_production_open() THEN RAISE EXCEPTION 'NETVISOR_PRODUCTION_CLOSED' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.cat_products WHERE id = p_product FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NETVISOR_PRODUCT_SOURCE_NOT_FOUND'; END IF;
  -- Only a product with an approved new number: codes 1–601 already exist in Netvisor and are never created from here.
  IF r.approved_code IS NULL OR r.product_code IS DISTINCT FROM r.approved_code OR r.status = 'arkistoitu' THEN RAISE EXCEPTION 'NETVISOR_PRODUCT_NOT_NEW'; END IF;
  SELECT * INTO c FROM public.crm_netvisor_products WHERE product_id = p_product AND environment = p_environment AND organisation_id = p_organisation FOR UPDATE;
  IF FOUND THEN
    IF c.state = 'verified' THEN RAISE EXCEPTION 'NETVISOR_PRODUCT_EXISTS'; END IF;
    IF c.started_at > now() - interval '5 minutes' THEN RAISE EXCEPTION 'NETVISOR_PRODUCT_IN_PROGRESS'; END IF;
    UPDATE public.crm_netvisor_products SET snapshot = p_snapshot, payload_hash = p_hash, product_code = r.product_code, started_at = now(), created_by = p_actor, last_error = NULL WHERE id = c.id;
  ELSE
    INSERT INTO public.crm_netvisor_products(product_id, product_code, environment, organisation_id, snapshot, payload_hash, created_by)
    VALUES (p_product, r.product_code, p_environment, p_organisation, p_snapshot, p_hash, p_actor) RETURNING * INTO c;
  END IF;
  INSERT INTO public.crm_audit(table_name, row_id, action, actor_id, changes)
  VALUES ('crm_netvisor_products', c.id, 'netvisor_product_begin', p_actor, jsonb_build_object('product_id', p_product, 'product_code', r.product_code, 'environment', p_environment));
  RETURN c.id;
END $function$;
