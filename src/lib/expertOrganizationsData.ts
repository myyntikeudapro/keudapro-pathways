import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { readAll } from '@/lib/crm';
import type { Affiliation, Agreement, Organization, OrgReference, Partner } from '@/lib/expertOrganizations';

const db = supabase as any;
const all = <T,>(table: string, order: string, columns = '*') => () => readAll<T>((from, to) => db.from(table).select(columns).order(order).order('id').range(from, to));
/** Staff reads for organisations in the expert network. Organisations are the shared customer register (crm_organizations), never a copy; every write goes through a role-checked function (orgCall). */
export const orgQueries = {
  organizations: { queryKey: ['exp_org_organizations'], queryFn: all<Organization>('crm_organizations', 'name', 'id,name,business_id,country_code,foreign_registration_id,registry_company_form,registry_business_line,registry_street,registry_postal_code,registry_city,registry_status,registry_checked_at,updated_at') },
  partners: { queryKey: ['exp_org_partners'], queryFn: all<Partner>('exp_org_partners', 'created_at') },
  agreements: { queryKey: ['exp_org_agreements'], queryFn: all<Agreement>('exp_org_agreements', 'created_at') },
  references: { queryKey: ['exp_org_references'], queryFn: all<OrgReference>('exp_org_references', 'created_at') },
  affiliations: { queryKey: ['exp_expert_affiliations'], queryFn: all<Affiliation>('exp_expert_affiliations', 'created_at') },
  /** Organisations that have an order: the only basis for showing an organisation as a customer here. */
  customers: { queryKey: ['exp_org_customers'], queryFn: async () => [...new Set((await readAll<{ id: string; organization_id: string | null }>((from, to) => db.from('crm_orders').select('id,organization_id').order('id').range(from, to))).map(o => o.organization_id).filter(Boolean) as string[])] },
};
export const ORG_KEYS = Object.values(orgQueries).map(q => q.queryKey[0]);
export type OrgData = { organizations: Organization[]; partners: Partner[]; agreements: Agreement[]; references: OrgReference[]; affiliations: Affiliation[]; customers: string[] };
export function useOrgData(): { data: OrgData; loading: boolean; failed: boolean } {
  const q = { organizations: useQuery(orgQueries.organizations), partners: useQuery(orgQueries.partners), agreements: useQuery(orgQueries.agreements), references: useQuery(orgQueries.references), affiliations: useQuery(orgQueries.affiliations), customers: useQuery(orgQueries.customers) };
  const list = Object.values(q);
  return { data: { organizations: q.organizations.data ?? [], partners: q.partners.data ?? [], agreements: q.agreements.data ?? [], references: q.references.data ?? [], affiliations: q.affiliations.data ?? [], customers: q.customers.data ?? [] }, loading: list.some(x => x.isPending), failed: list.some(x => x.isError) };
}
export function useOrgRefresh() { const qc = useQueryClient(); return () => Promise.all(ORG_KEYS.map(k => qc.invalidateQueries({ queryKey: [k] }))); }
export async function orgCall(fn: string, args: Record<string, unknown>) { const { data, error } = await db.rpc(fn, args); if (error) throw error; return data; }
export const partnerLink = (organizationId: string) => `/admin/asiantuntijat?nakyma=kumppanit&organisaatio=${organizationId}`;
