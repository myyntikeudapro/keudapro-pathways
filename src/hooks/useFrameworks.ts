import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { readAll } from '@/lib/crm';
import type { Framework, FrameworkOrder, FrameworkPrice } from '@/lib/frameworks';

export const FRAMEWORKS_KEY = ['crm_frameworks'];
export type FrameworkData = { frameworks: Framework[]; prices: FrameworkPrice[]; orders: FrameworkOrder[]; organizations: { id: string; name: string; business_id: string | null }[] };
/** Framework agreements with their price lists and call-off orders; staff only (RLS). */
export function useFrameworks(enabled = true) {
  return useQuery({
    queryKey: FRAMEWORKS_KEY, enabled,
    queryFn: async (): Promise<FrameworkData> => {
      const db = supabase as any;
      const [frameworks, prices, orders, organizations, severa] = await Promise.all([
        readAll<any>((f, t) => db.from('crm_frameworks').select('*').order('created_at', { ascending: false }).order('id').range(f, t)),
        readAll<any>((f, t) => db.from('crm_framework_prices').select('framework_id,version_no,valid_from,line_no,description,unit,unit_price').order('id').range(f, t)),
        readAll<any>((f, t) => db.from('crm_orders').select('id,framework_id,lead_id,total_net,starts_on,ends_on,cancelled_at,framework_exception,framework_price_version,crm_order_lines(quantity)').not('framework_id', 'is', null).order('starts_on').order('id').range(f, t)),
        readAll<any>((f, t) => db.from('crm_organizations').select('id,name,business_id').order('name').order('id').range(f, t)),
        readAll<any>((f, t) => db.from('crm_framework_severa_numbers').select('severa_number,framework_id').order('severa_number').range(f, t)),
      ]);
      const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
      return {
        frameworks: frameworks.map(x => ({ ...x, vat_rate: num(x.vat_rate), cap_amount: num(x.cap_amount), cap_quantity: num(x.cap_quantity), estimated_value: num(x.estimated_value), model: x.model ?? {}, severa_numbers: severa.filter(s => s.framework_id === x.id).map(s => s.severa_number) })),
        prices: prices.map(p => ({ ...p, unit_price: Number(p.unit_price) })),
        orders: orders.map(o => ({ ...o, total_net: Number(o.total_net), quantity: (o.crm_order_lines ?? []).reduce((s: number, l: { quantity: number }) => s + Number(l.quantity), 0) })),
        organizations,
      };
    },
  });
}
