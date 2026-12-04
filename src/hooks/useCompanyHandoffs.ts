import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { companyWorkflow, companyErrorText } from '@/lib/companyTrainingWorkflow';

const db = supabase as any;
const rpc = async (name: string, args: Record<string, unknown>) => { const { data, error } = await db.rpc(name, args); if (error) throw new Error(error.message || 'rpc_failed'); return data; };
const workflow = companyWorkflow(rpc);

/** Company-training handoffs with their programme snapshot, delivery and tasks – one shared read for the handoff cards and the production funnel. */
export function useCompanyHandoffs() {
  return useQuery({ queryKey: ['company_handoffs'], queryFn: async () => {
    const h = await db.from('crm_production_handoffs').select('id,order_id,production_owner_id,company_programme_id,company_state,company_revision,company_return_reason,handed_at,cancelled_at,company_deferred_at,company_deferred_reason').not('company_programme_id', 'is', null).order('handed_at', { ascending: false });
    if (h.error) throw h.error;
    return Promise.all((h.data as any[]).map(async row => {
      const snap = await workflow.read(row.company_programme_id).catch(e => ({ error: companyErrorText(e) }));
      const d = await db.from('prod_deliveries').select('id,title,production_status,company_programme_id').eq('order_id', row.order_id).maybeSingle();
      if (d.error) throw d.error;
      const [t, b] = d.data ? await Promise.all([db.from('prod_tasks').select('id,code,title,blocks_start,completed_at,due_at').eq('delivery_id', d.data.id).order('due_at'), db.from('prod_blockers').select('id,description,resolved_at').eq('delivery_id', d.data.id)]) : [{ data: [] }, { data: [] }];
      if ((t as any).error || (b as any).error) throw (t as any).error ?? (b as any).error;
      return { row, snap: snap as any, delivery: d.data as { id: string; title: string; production_status: string; company_programme_id: string | null } | null, tasks: (t as any).data as any[], blockers: (b as any).data as any[] };
    }));
  } });
}
export type CompanyHandoffItem = NonNullable<ReturnType<typeof useCompanyHandoffs>['data']>[number];
