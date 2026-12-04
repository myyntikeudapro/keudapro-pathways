import { salesFlow, type FlowState } from './companyFlow';
import type { CaseStepInput, NextStepState } from './workspaceNextStep';
import type { BoardRow } from './productionBoard';

export type WorkspaceProgress = { steps: FlowState['steps']; current: number };

/** Presentation only: the task resolver remains authoritative for navigation. */
export function caseProgress(i: CaseStepInput, step: NextStepState): WorkspaceProgress | undefined {
  if (!step.action) return undefined;
  if (i.personal || !i.company) return undefined;
  if (new URL(step.action.href, 'https://workspace.invalid').searchParams.get('korjaa') === 'customer-link') return undefined;
  const offer = i.offerId ? i.offers.find(o => o.id === i.offerId) : i.offers.length === 1 ? i.offers[0] : undefined;
  const orders = offer ? i.orders.filter(o => o.offerId === offer.id) : i.orders;
  const order = i.orderId ? orders.find(o => o.id === i.orderId) : orders.length === 1 ? orders[0] : undefined;
  const h = i.handoff;
  const flow = step.flow ?? salesFlow({ hasOffer: offer?.status === 'accepted', hasOrder: !!order,
    programmeSaved: !!i.programme, programmeApproved: i.programme?.approved === true,
    missing: i.programme?.missing ?? [], attached: !!i.delivery,
    handoff: h?.stale ? undefined : h?.state ?? undefined });
  let current = flow.current;
  if (h?.state === 'returned' || h?.stale) current = 2;
  else if (h?.state === 'submitted') current = 6;
  else if (h?.state === 'accepted' && i.delivery) current = h.deferred ? flow.current : -1; // deferred: capacity stays open until production completes it
  const labels = ['Tarjous', 'Tilaus', 'Ohjelma', 'Kapasiteetti', 'Tilauskytkentä', 'Luovutus', 'Vastaanotto'];
  return { current, steps: flow.steps.map((s, index) => ({ ...s, label: labels[index] })) };
}

export function productionProgress(row: BoardRow): WorkspaceProgress | undefined {
  if (row.stage === 'peruttu') return undefined;
  const stages = ['aikatauluttamatta', 'valmistelu', 'aloitusvalmis', 'kaynnissa', 'toteumat', 'paattynyt'];
  const index = stages.indexOf(row.stage);
  if (index < 0) return undefined;
  const current = index === 0 ? 0 : index === 1 ? 1 : index <= 3 ? 2 : index === 4 ? 3 : -1;
  return { current, steps: [
    { key: 'schedule', label: 'Aikataulu', done: index > 0 },
    { key: 'prepare', label: 'Valmistelu', done: index > 1 },
    { key: 'delivery', label: 'Toteutus', done: index > 3 },
    { key: 'actuals', label: 'Toteumakirjaukset', done: index === 5 },
  ] };
}