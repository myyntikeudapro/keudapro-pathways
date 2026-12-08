CREATE OR REPLACE FUNCTION public.crm_order_marks_won()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- A confirmed order is the human commitment that closes the sale; a manually won lead keeps its own value and date.
  IF NEW.lead_id IS NOT NULL AND NEW.cancelled_at IS NULL THEN
    UPDATE public.booking_requests
       SET status = 'koulutukseen', deal_value = NEW.total_net, sale_closed_at = NEW.confirmed_at, lost_reason = NULL
     WHERE id = NEW.lead_id AND status <> 'koulutukseen';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.crm_order_marks_won() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER crm_order_marks_won AFTER INSERT ON public.crm_orders
FOR EACH ROW EXECUTE FUNCTION public.crm_order_marks_won();

UPDATE public.booking_requests b
   SET status = 'koulutukseen', deal_value = o.total_net, sale_closed_at = o.confirmed_at, lost_reason = NULL
  FROM public.crm_orders o
 WHERE o.lead_id = b.id AND o.cancelled_at IS NULL AND b.status <> 'koulutukseen'
   AND o.id = (SELECT x.id FROM public.crm_orders x WHERE x.lead_id = b.id AND x.cancelled_at IS NULL ORDER BY x.confirmed_at LIMIT 1);