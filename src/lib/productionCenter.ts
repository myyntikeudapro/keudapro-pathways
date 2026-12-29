import { type BillingPlan, type BillingInstallment } from './contractBilling';
import { orderBillingQueue, type QueueOrder, type QueueProduct, type ActiveManualInvoice, type InvoiceFacts } from './billingQueue';
// Shared production calculations. The production page and the operations center both use these,
// so a metric count always equals the rows of its linked queue.
import { billingEligible } from './billingReadiness';
export type Delivery = { id: string; order_id: string; template_key: string; title: string; production_status: string; production_owner_id: string; sales_owner_id: string; created_at: string; archived_at?: string | null; company_programme_id?: string | null };
export type Session = { id: string; delivery_id: string; seq: number; title: string; starts_at: string; ends_at: string; location?: string | null };
export type Booking = { id: string; session_id: string; trainer_id: string; status: string };
export type Task = { id: string; delivery_id: string; code: string; title: string; scope: string; owner_role: string; owner_id: string | null; due_at: string | null; blocks_start: boolean; completed_at: string | null; started_at?: string | null; manual?: boolean; owner_manual?: boolean; due_manual?: boolean; skip_reason?: string | null };
export type Blocker = { id: string; delivery_id: string; description: string; owner_id: string; resolved_at: string | null };
export type QualityIssue = { id: string; delivery_id: string; severity: string; description: string; owner_id: string; closed_at: string | null };
export type Actual = { id: string; session_id: string; held?: boolean };
export type Billing = { delivery_id: string; billing_ready: boolean; payment_status: string };
/** The responsible trainer named in a company programme. Registry-only trainers have no login, so they never get a session booking. */
export type ProgrammeTrainer = { programme_id: string; trainer_id: string; name: string | null };
export type ProductionData = { deliveries: Delivery[]; sessions: Session[]; bookings: Booking[]; tasks: Task[]; blockers: Blocker[]; quality: QualityIssue[]; actuals: Actual[]; billing: Billing[]; orders?: QueueOrder[]; billingPlans?: BillingPlan[]; billingInstallments?: BillingInstallment[]; programmeTrainers?: ProgrammeTrainer[]; /** Project number of each order's sales case, keyed by order id. */ projectNumbers?: Record<string, number>; /** Register products of the orders, and valid hand-recorded invoice numbers: only for the billing queue. */ products?: QueueProduct[]; manualInvoices?: ActiveManualInvoice[] };

export const EMPTY_PRODUCTION: ProductionData = { deliveries: [], sessions: [], bookings: [], tasks: [], blockers: [], quality: [], actuals: [], billing: [] };
/** Archived trainings leave every work view; their rows stay in the database and on the customer card. */
export function withoutArchived(d: ProductionData): ProductionData {
  const gone = new Set(d.deliveries.filter(x => x.archived_at).map(x => x.id));
  if (!gone.size) return d;
  const sessions = d.sessions.filter(s => !gone.has(s.delivery_id)); const kept = new Set(sessions.map(s => s.id));
  const own = <T extends { delivery_id: string }>(rows: T[]) => rows.filter(r => !gone.has(r.delivery_id));
  return { ...d, deliveries: d.deliveries.filter(x => !gone.has(x.id)), sessions, bookings: d.bookings.filter(b => kept.has(b.session_id)), actuals: d.actuals.filter(a => kept.has(a.session_id)), tasks: own(d.tasks), blockers: own(d.blockers), quality: own(d.quality), billing: own(d.billing) };
}
export const DAY = 86_400_000;
export const TRAINER_LEAD_DAYS = 14;
export const UPCOMING_DAYS = 30;

export type ExceptionKind = 'overdue_task' | 'missing_trainer' | 'missing_actual' | 'double_booking' | 'unowned_task' | 'open_blocker' | 'open_quality';
export type ProductionException = { key: string; kind: ExceptionKind; deliveryId: string; label: string; ownerId: string | null };
export const EXCEPTION_LABEL: Record<ExceptionKind, string> = {
  overdue_task: 'Myöhästynyt valmistelu', missing_trainer: 'Kouluttaja puuttuu', missing_actual: 'Toteumakirjaus puuttuu',
  double_booking: 'Päällekkäinen kouluttajavaraus', unowned_task: 'Tehtävältä puuttuu vastuuhenkilö', open_blocker: 'Avoin estävä tekijä', open_quality: 'Avoin laatupoikkeama',
};

const activeBookings = (d: ProductionData) => d.bookings.filter(b => b.status !== 'peruttu');
/** The responsible trainer of a training's programme, if one is named. */
export function namedTrainer(d: ProductionData, deliveryId: string): ProgrammeTrainer | undefined {
  const pid = d.deliveries.find(x => x.id === deliveryId)?.company_programme_id;
  return pid ? d.programmeTrainers?.find(t => t.programme_id === pid) : undefined;
}
/** Does the named responsible trainer cover this training occasion? Yes, unless their booking on it was cancelled by hand. */
export function responsibleCovers(d: ProductionData, s: Pick<Session, 'id' | 'delivery_id'>): ProgrammeTrainer | undefined {
  const t = namedTrainer(d, s.delivery_id);
  return t && !d.bookings.some(b => b.session_id === s.id && b.trainer_id === t.trainer_id && b.status === 'peruttu') ? t : undefined;
}
/** Training occasions that have a trainer: a booked one, or the responsible trainer alone – other trainers are optional. */
export function coveredSessions(d: ProductionData): Set<string> {
  const out = new Set(activeBookings(d).map(b => b.session_id));
  for (const x of d.sessions) if (!out.has(x.id) && responsibleCovers(d, x)) out.add(x.id);
  return out;
}
const isLive = (x: Delivery) => x.production_status !== 'peruttu';

export function exceptions(d: ProductionData, now: Date): ProductionException[] {
  const t = now.getTime();
  const live = new Map(d.deliveries.filter(isLive).map(x => [x.id, x]));
  const sessions = new Map(d.sessions.map(s => [s.id, s]));
  const booked = coveredSessions(d);
  const recorded = new Set(d.actuals.filter(a => a.held === true).map(a => a.session_id));
  const out: ProductionException[] = [];
  for (const task of d.tasks) {
    if (!live.has(task.delivery_id) || task.completed_at) continue;
    if (task.due_at && Date.parse(task.due_at) < t) out.push({ key: `overdue:${task.id}`, kind: 'overdue_task', deliveryId: task.delivery_id, label: task.title, ownerId: task.owner_id });
    if (!task.owner_id) out.push({ key: `unowned:${task.id}`, kind: 'unowned_task', deliveryId: task.delivery_id, label: task.title, ownerId: live.get(task.delivery_id)!.production_owner_id });
  }
  for (const s of d.sessions) {
    const del = live.get(s.delivery_id); if (!del) continue;
    const start = Date.parse(s.starts_at);
    if (!booked.has(s.id) && start - t <= TRAINER_LEAD_DAYS * DAY) out.push({ key: `trainer:${s.id}`, kind: 'missing_trainer', deliveryId: s.delivery_id, label: s.title, ownerId: del.production_owner_id });
    if (Date.parse(s.ends_at) < t && !recorded.has(s.id)) out.push({ key: `actual:${s.id}`, kind: 'missing_actual', deliveryId: s.delivery_id, label: s.title, ownerId: del.production_owner_id });
  }
  const byTrainer = new Map<string, Session[]>();
  for (const b of activeBookings(d)) { const s = sessions.get(b.session_id); if (s && live.has(s.delivery_id)) byTrainer.set(b.trainer_id, [...(byTrainer.get(b.trainer_id) ?? []), s]); }
  for (const list of byTrainer.values()) {
    list.sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length && Date.parse(list[j].starts_at) < Date.parse(list[i].ends_at); j++) {
      for (const s of [list[i], list[j]]) out.push({ key: `double:${s.id}:${list[i].id === s.id ? list[j].id : list[i].id}`, kind: 'double_booking', deliveryId: s.delivery_id, label: s.title, ownerId: live.get(s.delivery_id)!.production_owner_id });
    }
  }
  for (const b of d.blockers) if (!b.resolved_at && live.has(b.delivery_id)) out.push({ key: `blocker:${b.id}`, kind: 'open_blocker', deliveryId: b.delivery_id, label: b.description, ownerId: b.owner_id });
  for (const q of d.quality) if (!q.closed_at && live.has(q.delivery_id)) out.push({ key: `quality:${q.id}`, kind: 'open_quality', deliveryId: q.delivery_id, label: `${q.severity}: ${q.description}`, ownerId: q.owner_id });
  return out;
}

/** One open start condition and where it is fixed: the schedule, a preparation task or an open blocker. */
export type StartGap = { kind: 'schedule' | 'trainer' | 'task' | 'blocker'; label: string; taskId?: string };
export function startGaps(d: ProductionData, deliveryId: string): StartGap[] {
  const sessions = d.sessions.filter(s => s.delivery_id === deliveryId);
  const booked = coveredSessions(d);
  const gaps: StartGap[] = [];
  if (!sessions.length) gaps.push({ kind: 'schedule', label: 'Koulutuskertoja ei ole aikataulutettu' });
  const noTrainer = sessions.filter(s => !booked.has(s.id)).length;
  if (noTrainer) gaps.push({ kind: 'trainer', label: `${noTrainer} koulutuskerralta puuttuu kouluttaja` });
  const open = d.tasks.filter(t => t.delivery_id === deliveryId && t.blocks_start && !t.completed_at).sort((a, b) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9') || a.title.localeCompare(b.title, 'fi'));
  for (const t of open) gaps.push({ kind: 'task', label: t.title, taskId: t.id });
  const blockers = d.blockers.filter(b => b.delivery_id === deliveryId && !b.resolved_at).length;
  if (blockers) gaps.push({ kind: 'blocker', label: `${blockers} avointa estävää tekijää` });
  return gaps;
}
export type Readiness = { ready: boolean; missing: string[]; firstStart: string | null; gaps: StartGap[] };
export function readiness(d: ProductionData, deliveryId: string): Readiness {
  const sessions = d.sessions.filter(s => s.delivery_id === deliveryId).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const gaps = startGaps(d, deliveryId);
  return { ready: gaps.length === 0, missing: gaps.map(g => g.label), firstStart: sessions[0]?.starts_at ?? null, gaps };
}

export const PRODUCTION_QUEUES: Record<string, string> = {
  running: 'Käynnissä olevat toteutukset', upcomingReady: 'Aloitusvalmiit (alkaa 30 pv sisällä)', upcomingNotReady: 'Ei aloitusvalmiit (alkaa 30 pv sisällä)',
  overdue: 'Myöhästyneet valmistelut', exceptions: 'Avoimet poikkeamat', billingReady: 'Laskutusvalmiit',
};
export const PRODUCTION_FORMULAS: Record<string, string> = {
  running: 'Toteutukset, joiden tuotannon tila on käynnissä',
  upcomingReady: 'Ensimmäinen koulutuskerta seuraavan 30 päivän aikana ja kaikki aloitusehdot täyttyvät',
  upcomingNotReady: 'Ensimmäinen koulutuskerta seuraavan 30 päivän aikana ja jokin aloitusehto puuttuu',
  overdue: 'Tekemättömät valmistelutehtävät, joiden määräaika on ohitettu',
  exceptions: 'Poikkeamien määrä: myöhästymiset, puuttuvat kouluttajat/toteumat/vastuut, päällekkäiset varaukset, avoimet estävät tekijät ja laatupoikkeamat',
  billingReady: 'Vahvistetun sopimussuunnitelman avoimet erät Helsingin laskutuspäivään mennessä; ei koulutuksen valmistumismittari',
};

export type QueueRow = { id: string; deliveryId: string | null; title: string; detail: string; ownerId: string | null; href?: string; /** Billing queue rows only. */ facts?: InvoiceFacts; planVersion?: number; invoiceNumber?: string | null };
export function productionQueue(d: ProductionData, key: string, now: Date, mineId?: string): QueueRow[] {
  const t = now.getTime();
  const byId = new Map(d.deliveries.map(x => [x.id, x]));
  const live = d.deliveries.filter(isLive);
  let rows: QueueRow[] = [];
  if (key === 'running') rows = live.filter(x => x.production_status === 'käynnissä').map(x => ({ id: x.id, deliveryId: x.id, title: x.title, detail: 'Käynnissä', ownerId: x.production_owner_id }));
  else if (key === 'upcomingReady' || key === 'upcomingNotReady') rows = live.filter(x => x.production_status === 'suunnittelu').flatMap(x => {
    const r = readiness(d, x.id); if (!r.firstStart) return [];
    const start = Date.parse(r.firstStart); if (start < t || start > t + UPCOMING_DAYS * DAY) return [];
    if (r.ready !== (key === 'upcomingReady')) return [];
    return [{ id: x.id, deliveryId: x.id, title: x.title, detail: r.ready ? 'Valmis aloitukseen' : r.missing.join(' · '), ownerId: x.production_owner_id }];
  });
  else if (key === 'overdue' || key === 'exceptions') rows = exceptions(d, now).filter(e => key === 'exceptions' || e.kind === 'overdue_task').map(e => ({ id: e.key, deliveryId: e.deliveryId, title: `${EXCEPTION_LABEL[e.kind]}: ${e.label}`, detail: byId.get(e.deliveryId)?.title ?? '', ownerId: e.ownerId }));
  else if (key === 'billingReady') rows = orderBillingQueue(d, now);
  return mineId ? rows.filter(r => r.ownerId === mineId) : rows;
}
