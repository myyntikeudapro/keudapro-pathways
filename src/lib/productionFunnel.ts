// Production funnel (Luovutuksessa → Valmistelussa → Toteutuksessa → Päättyneet) over the same BoardRow stages
// as the work list, plus the open handoff checklist. Display only – the database decides every transition.
import { billingEligible } from './billingReadiness';
import { HANDOFF_STAGE, handoffSteps } from './handoffSteps';
import type { BoardRow, Stage, Tone } from './productionBoard';
import type { ProductionData } from './productionCenter';
import { productionNextStep, trainingTaskHref } from './workspaceNextStep';

export type FunnelKey = 'luovutus' | 'valmistelu' | 'toteutus' | 'paattyneet';
export const FUNNEL: [FunnelKey, string][] = [['luovutus', 'Luovutuksessa'], ['valmistelu', 'Valmistelussa'], ['toteutus', 'Toteutuksessa'], ['paattyneet', 'Päättyneet']];
export type FunnelCard = { key: string; deliveryId: string | null; orderId: string | null; title: string; tone: Tone; reason: string; action: string; href: string; ownerId: string };
/** A handoff whose production checklist is still open. */
export type OpenHandoff = { id: string; orderId: string; deliveryId: string | null; title: string; ownerId: string; tone: Tone; reason: string; action: string };
export type HandoffSource = { row: { id: string; order_id: string; production_owner_id: string; company_state: string; cancelled_at?: string | null }; snap: any; delivery: { id: string; title: string } | null; tasks: { code: string; completed_at: string | null }[] };

const BEFORE_START: Stage[] = ['aikatauluttamatta', 'valmistelu', 'aloitusvalmis'];
const COLUMN: Partial<Record<Stage, FunnelKey>> = { aikatauluttamatta: 'valmistelu', valmistelu: 'valmistelu', aloitusvalmis: 'valmistelu', kaynnissa: 'toteutus', toteumat: 'toteutus', paattynyt: 'paattyneet' };
/** Funnel column name of a work-list stage. */
export const funnelLabel = (stage: Stage) => FUNNEL.find(([k]) => k === COLUMN[stage])?.[1] ?? null;
export const handoffHref = (id: string) => `/admin/tuotanto?${new URLSearchParams({ osio: 'luovutukset', luovutus: id })}`;

/** Same checklist as the handoff card: null once only "open the preparation" is left. */
export function openHandoff(item: HandoffSource): OpenHandoff | null {
  const { row, snap, delivery, tasks } = item;
  if (row.cancelled_at) return null;
  const base = { id: row.id, orderId: row.order_id, deliveryId: delivery?.id ?? null, title: delivery?.title ?? snap?.programme?.customer ?? 'Yrityskoulutus', ownerId: row.production_owner_id };
  if (!snap || snap.error) return { ...base, tone: 'risk', reason: 'Luovutuksen tietoja ei voitu lukea', action: 'Avaa luovutus' };
  if (row.company_state === 'returned') return { ...base, tone: 'risk', reason: 'Palautettu myyntiin korjattavaksi', action: 'Avaa luovutus' };
  const notify = tasks.find(t => t.code === 'kouluttaja_asiakasviesti');
  const flow = handoffSteps({ state: row.company_state, trainerId: snap.responsible_trainer_id, missing: snap.readiness?.missing ?? [], notifyTask: notify ? { done: !!notify.completed_at } : null });
  const step = flow.steps[flow.current];
  if (!step || step.key === 'prepare') return null;
  return { ...base, tone: 'warn', reason: HANDOFF_STAGE[step.key], action: step.action };
}

/** The Luovutukset list: handoffs that still need production work, and those that are finished (or cancelled) and live on in the training itself. */
export function splitHandoffs<T extends HandoffSource>(items: T[]): { open: T[]; done: T[] } {
  return { open: items.filter(i => openHandoff(i)), done: items.filter(i => !openHandoff(i)) };
}

export function funnelColumns(rows: BoardRow[], handoffs: OpenHandoff[], orderOf: (deliveryId: string) => string | null = () => null): { key: FunnelKey; label: string; cards: FunnelCard[] }[] {
  const byDelivery = new Map(handoffs.filter(h => h.deliveryId).map(h => [h.deliveryId as string, h]));
  const cards = new Map<FunnelKey, FunnelCard[]>(FUNNEL.map(([k]) => [k, []]));
  const fromHandoff = (h: OpenHandoff): FunnelCard => ({ key: `h-${h.id}`, deliveryId: h.deliveryId, orderId: h.orderId, title: h.title, tone: h.tone, reason: h.reason, action: h.action, href: handoffHref(h.id), ownerId: h.ownerId });
  for (const h of handoffs) if (!h.deliveryId) cards.get('luovutus')!.push(fromHandoff(h));
  for (const r of rows) {
    const column = COLUMN[r.stage];
    if (!column) continue;
    const h = byDelivery.get(r.id);
    // An open handoff holds the training in the first column only until the training has actually started.
    if (h && BEFORE_START.includes(r.stage)) { cards.get('luovutus')!.push(fromHandoff(h)); continue; }
    const step = productionNextStep(r).action;
    cards.get(column)!.push({ key: r.id, deliveryId: r.id, orderId: orderOf(r.id), title: r.title, tone: r.tone, reason: r.reason, action: step?.label ?? 'Avaa koulutus', href: step?.href ?? trainingTaskHref(r.id, 'yhteenveto'), ownerId: r.ownerId });
  }
  return FUNNEL.map(([key, label]) => ({ key, label, cards: cards.get(key)! }));
}

/** Mirrors prod_delivery_archive: recorded actuals for every ended session and no billing left open. */
export function archiveGaps(d: ProductionData, id: string, now: Date): string[] {
  const del = d.deliveries.find(x => x.id === id);
  if (!del) return ['Koulutusta ei löydy'];
  const gaps: string[] = [];
  if (del.production_status === 'peruttu' || !billingEligible(d.sessions.filter(s => s.delivery_id === id), d.actuals, now.getTime())) gaps.push('Toteumat kesken – kirjaa kaikkien koulutuskertojen toteumat ennen arkistointia');
  const installments = (d.billingInstallments ?? []).filter(i => del.order_id && i.order_id === del.order_id);
  if (installments.length) {
    const open = installments.filter(i => i.payment_status === 'ei_laskutettu').length;
    if (open) gaps.push(`Laskutus kesken – ${open} laskutuserä${open === 1 ? '' : 'ä'} merkitsemättä laskutetuksi`);
  } else if (!['laskutettu', 'maksettu'].includes(d.billing.find(b => b.delivery_id === id)?.payment_status ?? '')) gaps.push('Laskutus kesken – merkitse laskutetuksi ennen arkistointia');
  return gaps;
}
