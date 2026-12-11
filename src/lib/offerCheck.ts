import { installmentErrors, validDay } from './contractBilling';
import { contractText, type Contract } from './orderReview';
import { APPROVAL_METHODS, versionContentErrors, type VersionApprovalDraft } from './offerVersionApproval';
import type { StepGap } from './stepChecks';
import { windowInText } from './offerCapture';

// Guided offer check: everything already known is prefilled and marked; AI only proposes, a person saves and approves.
export type CheckField = keyof VersionApprovalDraft;
export type FieldMark = { origin: 'tarjous' | 'aiempi' | 'ai' | 'user'; quote?: string | null; unsure?: boolean };
export type CheckMarks = Partial<Record<CheckField, FieldMark>>;
export type AiField = { value: string | null; confidence: 'varma' | 'epavarma'; quote: string | null };
export type AiCheck = { fields: Record<CheckField extends infer K ? K extends string ? K : never : never, AiField>; conflicts: { topic: string; offer_value: string; source_value: string; quote: string }[] };

export const CHECK_FIELDS: [CheckField, string][] = [['startsOn', 'Koulutus alkaa'], ['endsOn', 'Koulutus päättyy'], ['terms', 'Sopimusehdot'], ['paymentTerms', 'Maksuehto'], ['method', 'Miten asiakas hyväksyi'], ['note', 'Hyväksynnän viite ja päiväys']];
const AI_KEYS: Record<CheckField, string> = { startsOn: 'starts_on', endsOn: 'ends_on', terms: 'terms', paymentTerms: 'payment_terms', method: 'approval_method', note: 'approval_note' };
export const MARK_LABEL: Record<FieldMark['origin'], string> = { user: 'Muokattu käsin', tarjous: 'Esitäytetty tarjouksen tiedoista – tarkista', aiempi: 'Esitäytetty asiakkaan edellisestä hyväksytystä tarjouksesta – tarkista', ai: 'Tekoälyn ehdotus – tarkista' };

/** The single wished date the import stored in the offer content ("Toivottu ajankohta: 28.11.2026"); several dates give nothing. */
export function wishedDay(content: string | null | undefined): string | null {
  const line = (content ?? '').split('\n').find(l => /^\s*Toivottu ajankohta\s*:/i.test(l));
  if (!line) return null;
  const found = [...line.matchAll(/(\d{1,2})\.(\d{1,2})\.(\d{4})/g)];
  if (found.length !== 1) return null;
  const [, d, m, y] = found[0];
  const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return validDay(iso) ? iso : null;
}
/** A one-day or hour-long training ends on its start day; anything longer is left for a person or the sources. */
const singleDay = (content: string | null | undefined) => /^\s*Kesto\s*:\s*(1\s*(päivä|pv)|\d+([.,]\d+)?\s*(h|t|tuntia|tunti))(?![\p{L}\d])/imu.test(content ?? '');

/** Deterministic prefill from what the workspace already holds. Never touches approval method or reference. */
export function prefillCheck(c: Contract, previous?: { terms?: string | null; payment_terms?: string | null } | null): { draft: VersionApprovalDraft; marks: CheckMarks } {
  const draft: VersionApprovalDraft = { startsOn: c.starts_on ?? '', endsOn: c.ends_on ?? '', terms: c.terms ?? '', paymentTerms: c.payment_terms ?? '', method: '', note: '' };
  const marks: CheckMarks = {};
  const day = wishedDay(c.content);
  if (!draft.startsOn && day) { draft.startsOn = day; marks.startsOn = { origin: 'tarjous', quote: 'Toivottu ajankohta' }; }
  if (!draft.endsOn && day && draft.startsOn === day && singleDay(c.content)) { draft.endsOn = day; marks.endsOn = { origin: 'tarjous', quote: 'Kesto' }; }
  // Days a person or the import wrote on the offer's schedule line are proposed, never asked again from scratch.
  const span = windowInText((c.content ?? '').split('\n').find(l => /^\s*Päivät ja kellonajat\s*:/i.test(l)));
  if (span && !draft.startsOn) { draft.startsOn = span.start; marks.startsOn = { origin: 'tarjous', quote: 'Päivät ja kellonajat' }; }
  if (span && !draft.endsOn && draft.startsOn && span.end >= draft.startsOn) { draft.endsOn = span.end; marks.endsOn = { origin: 'tarjous', quote: 'Päivät ja kellonajat' }; }
  if (!contractText(draft.terms) && contractText(previous?.terms)) { draft.terms = contractText(previous?.terms); marks.terms = { origin: 'aiempi' }; }
  if (!contractText(draft.paymentTerms) && contractText(previous?.payment_terms)) { draft.paymentTerms = contractText(previous?.payment_terms); marks.paymentTerms = { origin: 'aiempi' }; }
  return { draft, marks };
}

const validAi = (k: CheckField, v: string) => k === 'startsOn' || k === 'endsOn' ? validDay(v) : k === 'method' ? APPROVAL_METHODS.some(([m]) => m === v) : !!contractText(v);

/** AI proposals fill only fields that are still empty; anything a person or the prefill gave stays. */
export function applyAiCheck(draft: VersionApprovalDraft, marks: CheckMarks, ai: AiCheck): { draft: VersionApprovalDraft; marks: CheckMarks; filled: CheckField[]; notFound: CheckField[] } {
  const next = { ...draft }; const nextMarks = { ...marks }; const filled: CheckField[] = []; const notFound: CheckField[] = [];
  for (const [k] of CHECK_FIELDS) {
    if (contractText(next[k]) || marks[k]?.origin === 'user') continue;
    const f = (ai.fields as Record<string, AiField | undefined>)[AI_KEYS[k]];
    const v = (f?.value ?? '').trim();
    if (!v || !validAi(k, v)) { notFound.push(k); continue; }
    next[k] = v; nextMarks[k] = { origin: 'ai', quote: f?.quote ?? null, unsure: f?.confidence !== 'varma' }; filled.push(k);
  }
  if (next.startsOn && next.endsOn && next.endsOn < next.startsOn) { next.endsOn = draft.endsOn; delete nextMarks.endsOn; }
  return { draft: next, marks: nextMarks, filled, notFound };
}

export type CheckRow = { key: string; label: string; ok: boolean; value: string };
const money = (n: number) => `${n.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const fiDay = (iso: string) => validDay(iso) ? iso.split('-').reverse().map(Number).join('.') : iso;

/** What the offer already carries and what is still open, in the order a seller checks it. */
export function checkRows(c: Contract, d: VersionApprovalDraft, customer: { organization?: string | null; contact?: string | null }): CheckRow[] {
  const content = versionContentErrors(c);
  const vatOk = !content.some(e => /alv/i.test(e));
  const linesOk = !content.includes('sovittu sisältö') && !content.includes('hinnoitellut tarjousrivit');
  const datesOk = validDay(d.startsOn) && validDay(d.endsOn) && d.endsOn >= d.startsOn;
  return [
    { key: 'customer', label: 'Asiakas ja yhteyshenkilö', ok: !!customer.organization && !!customer.contact, value: [customer.organization || 'Asiakas valitsematta', customer.contact || 'yhteyshenkilö puuttuu'].join(' · ') },
    { key: 'lines', label: 'Sisältö ja hintarivit', ok: linesOk, value: linesOk ? `${money(c.amount)} (alv 0 %)` : 'Sisältö tai hinnoitellut rivit puuttuvat' },
    { key: 'vat', label: 'ALV', ok: vatOk, value: vatOk ? `${(c.vat_rate ?? 0).toLocaleString('fi-FI')} %` : 'ALV-käsittely puuttuu' },
    { key: 'dates', label: 'Ajankohta', ok: datesOk, value: datesOk ? (d.startsOn === d.endsOn ? fiDay(d.startsOn) : `${fiDay(d.startsOn)}–${fiDay(d.endsOn)}`) : 'Alkamis- tai päättymispäivä puuttuu' },
    { key: 'terms', label: 'Sopimusehdot', ok: !!contractText(d.terms), value: contractText(d.terms) || 'Puuttuu' },
    { key: 'payment', label: 'Maksuehto', ok: !!contractText(d.paymentTerms), value: contractText(d.paymentTerms) || 'Puuttuu' },
  ];
}

/** Gaps for a step button, each pointing at its field. `prefix` keeps ids unique per offer. */
export function checkGaps(c: Contract, d: VersionApprovalDraft, prefix: string, step: 'save' | 'approve'): StepGap[] {
  const gaps: StepGap[] = versionContentErrors(c).map(e => ({ label: `Tarjousversiosta puuttuu: ${e} – avaa Muokkaa tietoja`, focus: `${prefix}-${/alv/i.test(e) ? 'vat_basis' : e.includes('rivit') ? 'line-0-description' : 'content'}` }));
  if (c.billing_mode === 'installments') {
    const errors = installmentErrors({ id: 'draft', total_net: c.amount, starts_on: d.startsOn || null, ends_on: d.endsOn || null }, 'installments', c.billing_installments).filter(e => !e.includes('sopimuspäivät'));
    gaps.push(...errors.map(label => ({ label, focus: `${prefix}-content` })));
  }
  const id = (k: CheckField) => `${prefix}-${k}`;
  const badDay = (v: string) => !!v && !validDay(v);
  if (badDay(d.startsOn)) gaps.push({ label: 'Alkamispäivä on virheellinen', focus: id('startsOn') });
  if (badDay(d.endsOn)) gaps.push({ label: 'Päättymispäivä on virheellinen', focus: id('endsOn') });
  if (validDay(d.startsOn) && validDay(d.endsOn) && d.endsOn < d.startsOn) gaps.push({ label: 'Päättymispäivä on ennen alkamispäivää', focus: id('endsOn') });
  if (step === 'save') return gaps;
  if (!d.startsOn) gaps.push({ label: 'Alkamispäivä', focus: id('startsOn') });
  if (!d.endsOn) gaps.push({ label: 'Päättymispäivä', focus: id('endsOn') });
  if (!contractText(d.terms)) gaps.push({ label: 'Sopimusehdot', focus: id('terms') });
  if (!contractText(d.paymentTerms)) gaps.push({ label: 'Maksuehto', focus: id('paymentTerms') });
  if (!APPROVAL_METHODS.some(([k]) => k === d.method)) gaps.push({ label: 'Miten asiakas hyväksyi', focus: id('method') });
  if (!contractText(d.note)) gaps.push({ label: 'Hyväksynnän viite ja päiväys', focus: id('note') });
  return gaps;
}

/** Things worth a second look that no rule blocks. */
export function checkNotes(d: VersionApprovalDraft, today: string): string[] {
  return validDay(d.startsOn) && d.startsOn < today ? [`Alkamispäivä ${fiDay(d.startsOn)} on jo mennyt – varmista ajankohta.`] : [];
}

type Db = { from: (t: string) => any };
/** Saves the checked contract fields on the still unapproved version; approval and status are separate actions. */
export async function saveCheckedFields(db: Db, versionId: string, d: VersionApprovalDraft) {
  const { data, error } = await db.from('crm_offer_versions').update({
    starts_on: validDay(d.startsOn) ? d.startsOn : null, ends_on: validDay(d.endsOn) ? d.endsOn : null,
    terms: contractText(d.terms) || null, payment_terms: contractText(d.paymentTerms) || null,
  }).eq('id', versionId).is('approved_at', null).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error('Tarjousversio on jo hyväksytty eikä sitä voi muuttaa');
}
