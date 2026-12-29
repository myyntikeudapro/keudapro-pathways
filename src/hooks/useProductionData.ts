import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { readAll } from '@/lib/crm';
import { withoutArchived, type ProductionData, type ProgrammeTrainer } from '@/lib/productionCenter';

const tables = ['prod_deliveries', 'prod_sessions', 'prod_trainer_bookings', 'prod_tasks', 'prod_blockers', 'prod_quality_issues', 'prod_actuals', 'prod_billing_readiness', 'crm_orders', 'crm_billing_plans', 'crm_billing_installments'] as const;
const keys: (keyof ProductionData)[] = ['deliveries', 'sessions', 'bookings', 'tasks', 'blockers', 'quality', 'actuals', 'billing', 'orders', 'billingPlans', 'billingInstallments'];

/** Archived trainings are left out unless the caller manages the archive itself. */
export function useProductionData(enabled: boolean, includeArchived = false) {
  const query = useQuery({
    queryKey: ['production_data'], enabled, select: includeArchived ? undefined : withoutArchived,
    queryFn: async () => {
      const results = await Promise.all(tables.map(t => readAll((from, to) => (supabase.from(t) as any).select('*').order(t === 'crm_billing_plans' ? 'order_id' : 'id').range(from, to))));
      const data = Object.fromEntries(keys.map((k, i) => [k, results[i]])) as unknown as ProductionData;
      // The responsible trainer named in each company programme: a training can run with that trainer alone.
      const ids = [...new Set(data.deliveries.map(d => d.company_programme_id).filter(Boolean))] as string[];
      const named: ProgrammeTrainer[] = [];
      for (let i = 0; i < ids.length; i += 100) {
        const { data: rows, error } = await (supabase.from('prod_programme_versions') as any).select('id,responsible_trainer_id,programme').in('id', ids.slice(i, i + 100));
        if (error) break; // readers without programme access (trainers) simply see bookings only
        for (const r of rows ?? []) if (r.responsible_trainer_id) named.push({ programme_id: r.id, trainer_id: r.responsible_trainer_id, name: r.programme?.trainers?.[0] ?? null });
      }
      // Project numbers live on the sales case; trainers cannot read cases and simply see none.
      const leadOf = new Map((data.orders ?? []).flatMap(o => o.lead_id ? [[o.id, o.lead_id] as const] : []));
      const leadIds = [...new Set(leadOf.values())]; const numberOf = new Map<string, number>();
      for (let i = 0; i < leadIds.length; i += 100) {
        const { data: rows, error } = await (supabase.from('booking_requests') as any).select('id,project_number').in('id', leadIds.slice(i, i + 100));
        if (error) break;
        for (const r of rows ?? []) if (r.project_number) numberOf.set(r.id, r.project_number);
      }
      const projectNumbers = Object.fromEntries([...leadOf].flatMap(([order, lead]) => numberOf.has(lead) ? [[order, numberOf.get(lead)!]] : []));
      // For hand-made invoices: the register product of each order and the valid hand-recorded invoice numbers. Readers without access simply see none.
      const productIds = [...new Set((data.orders ?? []).map(o => o.product_id).filter(Boolean))] as string[]; const products: NonNullable<ProductionData['products']> = [];
      for (let i = 0; i < productIds.length; i += 100) {
        const { data: rows, error } = await (supabase.from('cat_products') as any).select('id,name,product_code').in('id', productIds.slice(i, i + 100));
        if (error) break;
        products.push(...(rows ?? []));
      }
      const manualInvoices = await readAll<NonNullable<ProductionData['manualInvoices']>[number]>((from, to) => (supabase.from('crm_manual_invoices') as any).select('installment_id,invoice_number,invoice_date').is('voided_at', null).order('id').range(from, to)).catch(() => []);
      return { ...data, programmeTrainers: named, projectNumbers, products, manualInvoices };
    },
  });
  return query;
}
