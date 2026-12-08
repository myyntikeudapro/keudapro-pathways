import { validDay } from './contractBilling';

// The confirmed order is the latest content and dates the customer approved; a new programme starts from them as a
// visible proposal that staff may accept as is or change. Nothing here saves or approves.
export type OrderFacts = { content: string | null; starts_on: string | null; ends_on: string | null };
export type ProgrammeProposal = { text: string; start: string; end: string; fromOrder: { text: boolean; dates: boolean; times: boolean } };

/** Day times are not part of the contract, so a working-day default is used and shown as such. */
export const DEFAULT_START_TIME = '09:00';
export const DEFAULT_END_TIME = '16:00';

const detailLine = (content: string | null | undefined, label: string) => (content ?? '').split('\n').find(l => l.trim().toLowerCase().startsWith(`${label.toLowerCase()}:`))?.split(':').slice(1).join(':').trim() ?? '';

/** The one agreed daily time range on the offer's "Päivät ja kellonajat" line ("klo 9.00–11.00"); differing ranges give nothing. */
export function agreedTimes(content: string | null | undefined): { start: string; end: string } | null {
  const found = [...detailLine(content, 'Päivät ja kellonajat').matchAll(/klo\s*(\d{1,2})(?:[.:](\d{2}))?\s*[–-]\s*(\d{1,2})(?:[.:](\d{2}))?/gi)]
    .map(m => ({ start: `${m[1].padStart(2, '0')}:${m[2] ?? '00'}`, end: `${m[3].padStart(2, '0')}:${m[4] ?? '00'}` }));
  if (!found.length || found.some(t => t.start !== found[0].start || t.end !== found[0].end)) return null;
  const t = found[0];
  const ok = (v: string) => Number(v.slice(0, 2)) <= 23 && Number(v.slice(3)) <= 59;
  return ok(t.start) && ok(t.end) && t.end > t.start ? t : null;
}

/** A plain participant count on the offer's "Osallistujia" line; ranges and group descriptions are left to a person. */
export function plannedParticipants(content: string | null | undefined): number | null {
  const m = /^(\d{1,3})(\s*(hlö|henkilöä|henkeä|osallistujaa))?\.?$/i.exec(detailLine(content, 'Osallistujia'));
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= 500 ? n : null;
}

export function programmeProposal(order: OrderFacts | null | undefined): ProgrammeProposal {
  const text = (order?.content ?? '').trim();
  const dates = !!order?.starts_on && !!order?.ends_on && validDay(order.starts_on) && validDay(order.ends_on) && order.ends_on >= order.starts_on;
  const times = dates ? agreedTimes(text) : null;
  return { text, start: dates ? `${order!.starts_on}T${times?.start ?? DEFAULT_START_TIME}` : '', end: dates ? `${order!.ends_on}T${times?.end ?? DEFAULT_END_TIME}` : '', fromOrder: { text: !!text, dates, times: !!times } };
}

/** A ready check note is offered only when the saved programme still equals what the customer approved. */
export function approvalNoteProposal(order: OrderFacts | null | undefined, saved: { text: string; start: string; end: string }): string {
  const p = programmeProposal(order);
  if (!p.fromOrder.text || !p.fromOrder.dates) return '';
  const same = saved.text.trim() === p.text && saved.start.slice(0, 10) === p.start.slice(0, 10) && saved.end.slice(0, 10) === p.end.slice(0, 10);
  return same ? 'Sisältö ja ajankohta vastaavat asiakkaan hyväksymää tilausta.' : '';
}
