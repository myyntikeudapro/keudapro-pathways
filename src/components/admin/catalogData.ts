import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import type { PriceVersion } from '@/lib/catalog';
import type { TeamMember } from '@/lib/crm';
import { productError, type Product } from '@/lib/productRegister';
import { EMPTY_LISTS, type ProductLists, type ProductRef } from '@/lib/productClassification';
import { readAll } from '@/lib/crm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const catalogDb = supabase as any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Offering = any;
export type CatalogData = { products: Product[]; prices: PriceVersion[]; offerings: Offering[] };
const KEY = ['cat_admin'];

/** Products, price versions and offerings of the register; one query shared by the list, the card and the offerings tab. */
export function useCatalogData() {
  return useQuery({ queryKey: KEY, queryFn: async (): Promise<CatalogData> => {
    const r = await Promise.all(['cat_products', 'cat_price_versions', 'cat_offerings'].map(n => catalogDb.from(n).select('*')));
    r.forEach((x: { error: unknown }) => { if (x.error) throw x.error; });
    const [products, prices, offerings] = r.map((x: { data: unknown[] }) => x.data);
    return { products: products as Product[], prices: prices as PriceVersion[], offerings };
  } });
}

/** Runs one write and refreshes the register; server refusals are shown in plain language. */
export function useCatalogAct() {
  const qc = useQueryClient(); const { toast } = useToast();
  return useMutation({
    mutationFn: async (fn: () => PromiseLike<{ error: { message: string } | null; data?: unknown }>) => { const { error, data } = await fn(); if (error) throw new Error(error.message); return data; },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
    onError: (e: Error) => toast({ title: 'Toiminto ei onnistunut', description: /CAT_PRODUCT_|Vastuuhenkilöllä/.test(e.message) ? productError(e.message) : e.message, variant: 'destructive' }),
  });
}
export type CatalogAct = ReturnType<typeof useCatalogAct>;

/** Staff directory for owner and reviewer names (same source as the other workspace pages). */
export function useTeam() {
  const q = useQuery({ queryKey: ['crm_team'], queryFn: async () => {
    const { data, error } = await supabase.functions.invoke('admin-users', { body: { action: 'team' } });
    if (error) throw error;
    return data.users as TeamMember[];
  } });
  return q.data ?? [];
}
/** Name of a staff member; while the directory is still loading it shows a placeholder instead of "unknown". */
export const personLabel = (team: TeamMember[], id: string | null) => (!id ? '–' : !team.length ? '…' : team.find(u => u.id === id)?.email ?? 'Tuntematon käyttäjä');

/** Maintained lists of the product register (categories, focus areas, billing line types); one query for every form and filter. */
export function useProductLists(): ProductLists {
  const q = useQuery({ queryKey: ['cat_lists'], staleTime: 5 * 60_000, queryFn: async (): Promise<ProductLists> => {
    const r = await Promise.all(['cat_categories', 'cat_focus_areas', 'crm_billing_line_types'].map(n => catalogDb.from(n).select('*').order('sort_order').order('name').order('id')));
    r.forEach((x: { error: unknown }) => { if (x.error) throw x.error; });
    return { categories: r[0].data, focusAreas: r[1].data, lineTypes: r[2].data };
  } });
  return q.data ?? EMPTY_LISTS;
}
/** Invoicer and category of every product, for the sales filters and open-sales sums. */
export function useProductRefs(enabled = true): Map<string, ProductRef> {
  const q = useQuery({ queryKey: ['cat_product_refs'], enabled, staleTime: 60_000, queryFn: async () =>
    new Map((await readAll<ProductRef>((from, to) => catalogDb.from('cat_products').select('id,invoicer,category_id').order('id').range(from, to))).map(p => [p.id, p])) });
  return q.data ?? NO_REFS;
}
const NO_REFS = new Map<string, ProductRef>();
