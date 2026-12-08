import { validDay } from './contractBilling';

// The confirmed order is the latest content and dates the customer approved; a new programme starts from them as a
// visible proposal that staff may accept as is or change. Nothing here saves or approves.
export type OrderFacts = { content: string | null; starts_on: string | null; ends_on: string | null };
export type ProgrammeProposal = { text: string; start: string; end: string; fromOrder: { text: boolean; dates: boolean } };

/** Day times are not part of the contract, so a working-day default is used and shown as such. */
export const DEFAULT_START_TIME = '09:00';
export const DEFAULT_END_TIME = '16:00';

export function programmeProposal(order: OrderFacts | null | undefined): ProgrammeProposal {
  const text = (order?.content ?? '').trim();
  const dates = !!order?.starts_on && !!order?.ends_on && validDay(order.starts_on) && validDay(order.ends_on) && order.ends_on >= order.starts_on;
  return { text, start: dates ? `${order!.starts_on}T${DEFAULT_START_TIME}` : '', end: dates ? `${order!.ends_on}T${DEFAULT_END_TIME}` : '', fromOrder: { text: !!text, dates } };
}

/** A ready check note is offered only when the saved programme still equals what the customer approved. */
export function approvalNoteProposal(order: OrderFacts | null | undefined, saved: { text: string; start: string; end: string }): string {
  const p = programmeProposal(order);
  if (!p.fromOrder.text || !p.fromOrder.dates) return '';
  const same = saved.text.trim() === p.text && saved.start.slice(0, 10) === p.start.slice(0, 10) && saved.end.slice(0, 10) === p.end.slice(0, 10);
  return same ? 'Sisältö ja ajankohta vastaavat asiakkaan hyväksymää tilausta.' : '';
}
