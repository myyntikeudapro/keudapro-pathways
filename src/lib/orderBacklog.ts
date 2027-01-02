// Open order backlog of the production page: the value (VAT 0 %) of confirmed orders that are still wholly undelivered.
// Display only. Invoicing never decides delivery: work invoiced in advance stays in, delivered work awaiting its invoice stays out.
// Offers, cancelled orders and framework estimates are not orders here; an order counts once, whatever its number of trainings.
import { billingEligible } from './billingReadiness';
import type { Delivery, ProductionData } from './productionCenter';

export const BACKLOG_QUEUE = 'tilauskanta';
export type BacklogState = 'open' | 'missing' | 'partial';
export type BacklogRow = { orderId: string; leadId: string | null; organizationId: string | null; ownerId: string | null; state: BacklogState; /** Confirmed order value; null when none is recorded. */ value: number | null; deliveryIds: string[]; title: string | null; detail: string };
export type OrderBacklog = { /** Sum of the wholly undelivered orders with a recorded value. */ total: number; open: BacklogRow[]; missing: BacklogRow[]; partial: BacklogRow[] };

type Progress = 'done' | 'started' | 'waiting';

/** How far one training is. Must be given unfiltered data: an archived training is a delivered one. */
function progress(d: ProductionData, x: Delivery, t: number): Progress {
  const sessions = d.sessions.filter(s => s.delivery_id === x.id);
  if (x.archived_at || x.production_status === 'päättynyt' || billingEligible(sessions, d.actuals, t)) return 'done';
  const actual = (id: string) => d.actuals.find(a => a.session_id === id);
  // A session recorded as not held delivered nothing; one that has begun without such a record may have.
  const begun = sessions.some(s => actual(s.id)?.held === true || (Date.parse(s.starts_at) <= t && actual(s.id)?.held !== false));
  return begun || x.production_status === 'käynnissä' ? 'started' : 'waiting';
}

export function orderBacklog(all: ProductionData, now: Date): OrderBacklog {
  const t = now.getTime(); const out: OrderBacklog = { total: 0, open: [], missing: [], partial: [] };
  const seen = new Set<string>();
  for (const o of all.orders ?? []) {
    if (o.cancelled_at || seen.has(o.id)) continue;
    seen.add(o.id);
    const linked = all.deliveries.filter(x => x.order_id === o.id);
    const live = linked.filter(x => x.production_status !== 'peruttu');
    const states = live.map(x => progress(all, x, t));
    if (states.length && states.every(s => s === 'done')) continue;
    const touched = states.some(s => s !== 'waiting');
    const net = o.total_net == null ? NaN : Number(o.total_net);
    const value = Number.isFinite(net) && net > 0 ? net : null;
    const state: BacklogState = value === null ? 'missing' : touched ? 'partial' : 'open';
    const detail = touched ? 'Toimitus on alkanut – jäljellä olevaa arvoa ei ole kohdistettu'
      : live.length ? (live.length > 1 ? `${live.length} koulutusta, toimitus ei ole alkanut` : 'Toimitus ei ole alkanut')
      : linked.length ? 'Koulutus peruttu, tilaus voimassa' : 'Ei vielä koulutusta tuotannossa';
    const row: BacklogRow = { orderId: o.id, leadId: o.lead_id ?? null, organizationId: o.organization_id ?? null, ownerId: o.owner_id ?? null, state, value, deliveryIds: live.map(x => x.id), title: live[0]?.title ?? null, detail };
    out[state].push(row);
    if (state === 'open') out.total += value!;
  }
  return out;
}

const euro = new Intl.NumberFormat('fi-FI', { style: 'currency', currency: 'EUR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const backlogEuro = (n: number) => euro.format(n);
