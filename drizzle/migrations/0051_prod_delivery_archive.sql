ALTER TABLE public.prod_deliveries
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN archived_by uuid;

-- Archive markers change only inside the archive functions (table-owner context), never by a direct client update.
CREATE OR REPLACE FUNCTION public.prod_delivery_archive_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.archived_at IS NOT NULL OR NEW.archived_by IS NOT NULL THEN RAISE EXCEPTION 'PROD_ARCHIVE_RPC_REQUIRED' USING ERRCODE='42501'; END IF;
 ELSIF (NEW.archived_at IS DISTINCT FROM OLD.archived_at OR NEW.archived_by IS DISTINCT FROM OLD.archived_by) AND NOT public.company_is_owner(TG_RELID) THEN
  RAISE EXCEPTION 'PROD_ARCHIVE_RPC_REQUIRED' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END $function$;

CREATE TRIGGER prod_delivery_archive_guard BEFORE INSERT OR UPDATE ON public.prod_deliveries
 FOR EACH ROW EXECUTE FUNCTION public.prod_delivery_archive_guard();

-- Archive an ended training: all sessions ended with recorded actuals and no billing left open. Idempotent.
CREATE OR REPLACE FUNCTION public.prod_delivery_archive(p_delivery uuid)
 RETURNS timestamptz
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d public.prod_deliveries; result timestamptz;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'PROD_ARCHIVE_DENIED' USING ERRCODE='42501'; END IF;
 SELECT * INTO d FROM public.prod_deliveries WHERE id=p_delivery FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PROD_ARCHIVE_NOT_FOUND'; END IF;
 IF d.archived_at IS NOT NULL THEN RETURN d.archived_at; END IF;
 IF d.production_status='peruttu'
    OR NOT EXISTS(SELECT 1 FROM public.prod_sessions s WHERE s.delivery_id=d.id)
    OR EXISTS(SELECT 1 FROM public.prod_sessions s WHERE s.delivery_id=d.id AND (s.ends_at>now() OR NOT EXISTS(SELECT 1 FROM public.prod_actuals a WHERE a.session_id=s.id AND a.held IS TRUE)))
 THEN RAISE EXCEPTION 'PROD_ARCHIVE_NOT_ENDED'; END IF;
 IF d.order_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.crm_billing_installments i WHERE i.order_id=d.order_id) THEN
  IF EXISTS(SELECT 1 FROM public.crm_billing_installments i WHERE i.order_id=d.order_id AND i.payment_status='ei_laskutettu') THEN RAISE EXCEPTION 'PROD_ARCHIVE_BILLING_OPEN'; END IF;
 ELSIF NOT EXISTS(SELECT 1 FROM public.prod_billing_readiness b WHERE b.delivery_id=d.id AND b.payment_status IN ('laskutettu','maksettu')) THEN
  RAISE EXCEPTION 'PROD_ARCHIVE_BILLING_OPEN';
 END IF;
 UPDATE public.prod_deliveries SET archived_at=now(), archived_by=auth.uid() WHERE id=d.id RETURNING archived_at INTO result;
 RETURN result;
END $function$;

-- Return an archived training to the work lists. Idempotent.
CREATE OR REPLACE FUNCTION public.prod_delivery_unarchive(p_delivery uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_editor_or_admin(auth.uid()) THEN RAISE EXCEPTION 'PROD_ARCHIVE_DENIED' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.prod_deliveries WHERE id=p_delivery FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'PROD_ARCHIVE_NOT_FOUND'; END IF;
 UPDATE public.prod_deliveries SET archived_at=NULL, archived_by=NULL WHERE id=p_delivery AND archived_at IS NOT NULL;
END $function$;

REVOKE EXECUTE ON FUNCTION public.prod_delivery_archive(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.prod_delivery_unarchive(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prod_delivery_archive(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.prod_delivery_unarchive(uuid) TO authenticated, service_role;