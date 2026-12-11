import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { readAll, type PipelineOrder } from '@/lib/crm';

export const PIPELINE_ORDERS_KEY = ['crm_pipeline_orders'];
/** Confirmed orders and their handoff state for the sales board; read-only, never changes lead status or revenue. */
export function usePipelineOrders() {
  return useQuery({
    queryKey: PIPELINE_ORDERS_KEY,
    queryFn: async (): Promise<PipelineOrder[]> => {
      const db = supabase as any;
      const [orders, handoffs, frameworks] = await Promise.all([
        readAll<any>((f, t) => db.from('crm_orders').select('id,lead_id,total_net,cancelled_at,created_at').order('created_at').order('id').range(f, t)),
        readAll<any>((f, t) => db.from('crm_production_handoffs').select('id,order_id,company_state,cancelled_at').order('id').range(f, t)),
        readAll<any>((f, t) => db.from('crm_frameworks').select('id,crm_offer_versions(crm_offers(lead_id))').eq('status', 'voimassa').not('source_offer_version_id', 'is', null).order('id').range(f, t)),
      ]);
      // The lead whose accepted offer became a framework agreement in force; a real order of that lead still decides its stage.
      const viaFramework = frameworks.map(f => f.crm_offer_versions?.crm_offers?.lead_id as string | undefined).filter((id): id is string => !!id && !orders.some(o => o.lead_id === id && !o.cancelled_at));
      return [...viaFramework.map(lead_id => ({ lead_id, total_net: null, cancelled_at: null, handoff_state: 'framework' })), ...orders.map(o => ({
        lead_id: o.lead_id, total_net: o.total_net === null ? null : Number(o.total_net), cancelled_at: o.cancelled_at,
        handoff_state: handoffs.find(h => h.order_id === o.id && !h.cancelled_at)?.company_state ?? null,
      }))];
    },
  });
}
