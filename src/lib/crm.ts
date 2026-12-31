import type { Tables } from '@/integrations/supabase/types';
export type Lead = Tables<'booking_requests'>;
export type Task = Tables<'crm_tasks'>;
export type Campaign = Tables<'marketing_campaigns'>;
export type TeamMember = { id: string; email: string };
export const CRM_SERVICES: Record<string, string> = { all: 'Koko sivusto', muutosturva: 'Muutosturva', aly: 'Äly', kasvu: 'Kasvu', hub: 'Hub', osaaminen: 'Osaaminen', noste: 'Noste', muu: 'Muu' };
export const CRM_STATUSES = ['uusi', 'yhteydessä', 'kartoitus tehty', 'koulutukseen', 'ei jatkoon'];
/** Running project number as shown everywhere in the workspace and later in Netvisor, e.g. #2004. */
export const projectNo = (n?: number | null) => (n ? `#${n}` : null);
export const money = (n: number) => new Intl.NumberFormat('fi-FI', { style: 'currency', currency: 'EUR' }).format(n);
export const dateTime = (s: string) => new Intl.DateTimeFormat('fi-FI', { timeZone: 'Europe/Helsinki', dateStyle: 'short', timeStyle: 'short' }).format(new Date(s));
export const normalizeCampaign = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export function paidPlatform(source: string | null, medium: string | null): 'meta' | 'google' | null {
  if (!['cpc', 'ppc', 'paid', 'paid_social', 'paid-social', 'paid_search', 'display', 'cpm'].includes((medium ?? '').toLowerCase())) return null;
  if (['meta', 'facebook', 'instagram', 'fb', 'ig'].includes((source ?? '').toLowerCase())) return 'meta';
  return source?.toLowerCase() === 'google' ? 'google' : null;
}
export function campaignUrl(path: string, source: string, medium: string, campaign: string) {
  if (!path.startsWith('/') || path.startsWith('//')) throw new Error('Valitse KeudaPROn sivu.');
  const url = new URL(path, 'https://keudapro.fi');
  url.searchParams.set('utm_source', source.trim().toLowerCase());
  url.searchParams.set('utm_medium', medium.trim().toLowerCase());
  url.searchParams.set('utm_campaign', campaign.trim());
  return url.toString();
}
export function taskOverdue(task: Pick<Task, 'due_at' | 'completed_at'>, now = Date.now()) { return !task.completed_at && new Date(task.due_at).getTime() < now; }
export function salesSummary(leads: Lead[], since: string, outsideLeadIds?: Set<string>) {
  const wins = leads.filter(l => l.status === 'koulutukseen' && l.sale_closed_at && l.sale_closed_at >= since);
  const valued = wins.filter(l => l.deal_value !== null);
  return { wins: wins.length, revenue: valued.reduce((s, l) => s + Number(l.deal_value), 0), missingValues: wins.length - valued.length, openValue: leads.filter(l => !['koulutukseen', 'ei jatkoon'].includes(l.status) && !outsideLeadIds?.has(l.id)).reduce((s,l) => s + Number(l.deal_value ?? 0),0) };
}
export type FunnelEvent = { session_id: string; event: string; path: string | null; created_at: string };
export function orderedFunnel(events: FunnelEvent[], steps: string[], paths: string[] | null) {
  const progress = new Map<string, number>();
  const counts = steps.map(() => 0);
  for (const e of [...events].sort((a,b) => a.created_at.localeCompare(b.created_at))) {
    if (paths && (!e.path || !paths.includes(e.path))) continue;
    const stage = progress.get(e.session_id) ?? 0;
    if (stage < steps.length && steps[stage].split('|').includes(e.event)) { counts[stage]++; progress.set(e.session_id, stage + 1); }
  }
  return counts;
}
export async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await page(from, from + 499);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < 500) return rows;
  }
}
/** Sales board columns. A won deal is not "closed" until production has it: it waits in its own column until the handoff is with production. Lost deals are shown only on request. */
export const PIPELINE_COLUMNS = [
  { key: 'uusi', label: 'Uusi' },
  { key: 'yhteydessä', label: 'Yhteydessä' },
  { key: 'kartoitus tehty', label: 'Kartoitus / tarjous' },
  { key: 'voitettu', label: 'Voitettu – luovuttamatta' },
  { key: 'tuotannossa', label: 'Luovutettu tuotannolle' },
  { key: 'ei jatkoon', label: 'Ei jatkoon' },
] as const;
export type PipelineKey = typeof PIPELINE_COLUMNS[number]['key'];
/** Columns that keep growing: newest first, CLOSED_VISIBLE shown before "Lisää". */
export const PIPELINE_HISTORY: PipelineKey[] = ['tuotannossa', 'ei jatkoon'];
export type PipelineOffer = { lead_id: string; status: string };
export type PipelineOrder = { lead_id: string | null; total_net: number | null; cancelled_at: string | null; handoff_state: string | null };
/** The lead's confirmed, uncancelled order (latest), if any. */
export const activeOrder = (leadId: string, orders: PipelineOrder[] = []) => orders.filter(o => o.lead_id === leadId && !o.cancelled_at).at(-1) ?? null;
export const orderStageText = (o: PipelineOrder) => ({
  submitted: 'Luovutettu tuotannolle – odottaa vastaanottoa',
  accepted: 'Tuotanto on vastaanottanut – toteutusta valmistellaan',
  returned: 'Tuotanto palautti luovutuksen – korjaa',
  framework: 'Puitesopimus voimassa – koulutukset tilataan puitesopimuksesta',
} as Record<string, string>)[o.handoff_state ?? ''] ?? 'Tilaus vahvistettu – luovuta tuotannolle';
/** What sales still has to do for a won deal before production has it. */
export const wonStageText = (o: PipelineOrder | null) => o ? orderStageText(o) : 'Voitettu – vahvista tilaus ja luovuta tuotannolle';
/** Open leads with an active or accepted offer belong in the offer column; a won lead is with production only once its order's handoff is submitted or accepted. The board never changes status or revenue (order confirmation marks the lead won in the database). */
export function pipelineStage(lead: Lead, offers: PipelineOffer[] = [], orders: PipelineOrder[] = []): PipelineKey {
  if (lead.status === 'ei jatkoon') return 'ei jatkoon';
  // A deal that became a framework agreement is not waiting for a handoff: its trainings are separate call-off orders.
  if (activeOrder(lead.id, orders)?.handoff_state === 'framework') return 'tuotannossa';
  if (lead.status === 'koulutukseen') return ['submitted', 'accepted'].includes(activeOrder(lead.id, orders)?.handoff_state ?? '') ? 'tuotannossa' : 'voitettu';
  if (offers.some(o => o.lead_id === lead.id && ['draft', 'sent', 'accepted'].includes(o.status))) return 'kartoitus tehty';
  return lead.status === 'kartoitus tehty' ? 'kartoitus tehty' : lead.status === 'yhteydessä' ? 'yhteydessä' : 'uusi';
}
/** History columns list newest first and show this many before "Lisää". */
export const CLOSED_VISIBLE = 5;
const closedAt = (l: Lead) => l.sale_closed_at ?? l.updated_at ?? l.created_at ?? '';
export function pipelineColumns(leads: Lead[], offers: PipelineOffer[] = [], orders: PipelineOrder[] = [], showLost = false) {
  return PIPELINE_COLUMNS.filter(c => showLost || c.key !== 'ei jatkoon').map(c => {
    const items = leads.filter(l => pipelineStage(l, offers, orders) === c.key);
    if (c.key === 'voitettu' || PIPELINE_HISTORY.includes(c.key)) items.sort((a, b) => closedAt(b).localeCompare(closedAt(a)));
    return { ...c, items, count: items.length, total: items.reduce((s, l) => s + Number(l.deal_value ?? 0), 0) };
  });
}
