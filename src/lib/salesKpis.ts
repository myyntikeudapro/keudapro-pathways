import type { Lead, Task } from './crm';
import { taskOverdue, pipelineStage, type PipelineOrder } from './crm';
import type { Offer } from './salesOperations';
import { localMonth } from './salesGoals';

const CLOSED = ['koulutukseen', 'ei jatkoon'];
type KpiLead = Pick<Lead, 'id' | 'status' | 'owner_id' | 'deal_value' | 'sale_closed_at'>;
type KpiOffer = Pick<Offer, 'lead_id' | 'status' | 'amount' | 'probability' | 'expected_close'>;
type KpiTask = Pick<Task, 'lead_id' | 'due_at' | 'completed_at'>;

/**
 * Myyntisivun tunnusluvut. Kaikki luvut perustuvat kirjattuihin arvoihin: puuttuvat arvot kerrotaan,
 * eikä hyväksytty tarjous tai klikkaus muutu kaupaksi. Kuukausi on Helsingin kalenterikuukausi.
 */
export function salesKpis({ leads, offers, tasks, customerTasks = [], conflictLeadIds = [], orders, outsideLeadIds, now = new Date() }: { leads: KpiLead[]; offers: KpiOffer[]; tasks: KpiTask[]; /** Open tasks directly on a customer, already limited to the page's owner filter; they add to the overdue figure only. */ customerTasks?: Pick<Task, 'due_at' | 'completed_at'>[]; conflictLeadIds?: string[]; /** Confirmed orders with handoff state; while unknown (not loaded) nothing is reported as waiting. */ orders?: PipelineOrder[]; /** Sales work whose offered product Keuda kuntayhtymä invoices: listed, but left out of the open-sales sum. */ outsideLeadIds?: Set<string>; now?: Date }) {
  const month = localMonth(now);
  const open = leads.filter(l => !CLOSED.includes(l.status));
  const openIds = new Set(open.map(l => l.id));
  const counted = outsideLeadIds?.size ? open.filter(l => !outsideLeadIds.has(l.id)) : open;
  const valued = counted.filter(l => l.deal_value !== null);
  const monthOffers = offers.filter(o => ['draft', 'sent'].includes(o.status) && openIds.has(o.lead_id) && !!o.expected_close && o.expected_close.slice(0, 7) === month);
  const overdueTasks = tasks.filter(t => openIds.has(t.lead_id) && taskOverdue(t, now.getTime())).length + customerTasks.filter(t => taskOverdue(t, now.getTime())).length;
  const unassigned = open.filter(l => !l.owner_id).length;
  const conflicts = new Set(conflictLeadIds.filter(id => openIds.has(id))).size;
  // Won but not yet with production: the same rule as the board column "Voitettu – luovuttamatta".
  const awaitingHandoff = orders ? leads.filter(l => pipelineStage(l as Lead, [], orders) === 'voitettu').length : 0;
  const wins = leads.filter(l => l.status === 'koulutukseen' && l.sale_closed_at && localMonth(new Date(l.sale_closed_at)) === month);
  return {
    month,
    open: { count: open.length, value: valued.reduce((s, l) => s + Number(l.deal_value), 0), missingValues: counted.length - valued.length, outside: open.length - counted.length },
    forecast: { count: monthOffers.length, total: monthOffers.reduce((s, o) => s + Number(o.amount), 0), weighted: monthOffers.reduce((s, o) => s + Number(o.amount) * o.probability / 100, 0) },
    attention: { overdueTasks, unassigned, conflicts, awaitingHandoff, total: overdueTasks + unassigned + conflicts + awaitingHandoff },
    won: { count: wins.length, revenue: wins.reduce((s, l) => s + Number(l.deal_value ?? 0), 0), missingValues: wins.filter(l => l.deal_value === null).length },
  };
}

/** Myyjä-suodatin: kaikki, omat, ilman vastuuhenkilöä tai tietty myyjä. */
export function filterByOwner<T extends Pick<Lead, 'owner_id'>>(leads: T[], owner: string, me: string) {
  if (owner === 'all') return leads;
  if (owner === 'mine') return leads.filter(l => l.owner_id === me);
  if (owner === 'none') return leads.filter(l => !l.owner_id);
  return leads.filter(l => l.owner_id === owner);
}
