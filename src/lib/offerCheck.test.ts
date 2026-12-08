import { describe, expect, it } from 'vitest';
import { applyAiCheck, checkGaps, checkNotes, checkRows, prefillCheck, wishedDay, type AiCheck } from './offerCheck';
import type { Contract } from './orderReview';

const contract = (over: Partial<Contract> = {}): Contract => ({ amount: 1860, vat_basis: 'yleinen', vat_rate: 25.5, vat_reason: null,
  content: 'Palvelu: SF6\nKesto: 1 päivä\nToivottu ajankohta: 28.11.2026', lines: [{ line_no: 1, description: 'SF6', quantity: 1, unit_price: 1860 }],
  starts_on: null, ends_on: null, terms: null, payment_terms: 'Laskutus koulutuksen päätyttyä', billing_mode: 'end', billing_installments: [], ...over });
const f = (value: string | null, confidence: 'varma' | 'epavarma' = 'varma') => ({ value, confidence, quote: value ? 'lainaus' : null });
const ai = (over: Record<string, ReturnType<typeof f>> = {}): AiCheck => ({ conflicts: [], fields: { starts_on: f(null), ends_on: f(null), terms: f(null), payment_terms: f(null), approval_method: f(null), approval_note: f(null), ...over } as any });

describe('offer check', () => {
  it('reads one wished date and ignores several', () => {
    expect(wishedDay('Toivottu ajankohta: 28.11.2026')).toBe('2026-11-28');
    expect(wishedDay('Toivottu ajankohta: 28.11.2026 tai 5.12.2026')).toBeNull();
    expect(wishedDay('Toivottu ajankohta: 31.2.2026')).toBeNull();
  });
  it('prefills the dates of a one-day training and keeps saved values', () => {
    const p = prefillCheck(contract());
    expect(p.draft).toMatchObject({ startsOn: '2026-11-28', endsOn: '2026-11-28', paymentTerms: 'Laskutus koulutuksen päätyttyä', method: '', note: '' });
    expect(p.marks.startsOn?.origin).toBe('tarjous');
    expect(p.marks.paymentTerms).toBeUndefined();
  });
  it('leaves the end date open for longer trainings', () => {
    expect(prefillCheck(contract({ content: 'Kesto: 3 päivää\nToivottu ajankohta: 28.11.2026' })).draft.endsOn).toBe('');
  });
  it('takes terms from the previous approved offer only when missing', () => {
    const p = prefillCheck(contract(), { terms: 'Yleiset ehdot', payment_terms: '14 pv netto' });
    expect(p.draft.terms).toBe('Yleiset ehdot'); expect(p.marks.terms?.origin).toBe('aiempi');
    expect(p.draft.paymentTerms).toBe('Laskutus koulutuksen päätyttyä');
  });
  it('never prefills the approval method or reference without AI evidence', () => {
    const p = prefillCheck(contract(), { terms: 'x', payment_terms: 'y' });
    expect(p.draft.method).toBe(''); expect(p.draft.note).toBe('');
  });
  it('AI fills only empty fields and reports what no source gives', () => {
    const p = prefillCheck(contract());
    const r = applyAiCheck(p.draft, p.marks, ai({ starts_on: f('2026-12-01'), approval_method: f('sahkoposti'), approval_note: f('Sähköposti 26.10.2026', 'epavarma') }));
    expect(r.draft.startsOn).toBe('2026-11-28');
    expect(r.draft.method).toBe('sahkoposti');
    expect(r.marks.note).toMatchObject({ origin: 'ai', unsure: true });
    expect(r.filled).toEqual(['method', 'note']);
    expect(r.notFound).toEqual(['terms']);
  });
  it('rejects invalid AI values', () => {
    const r = applyAiCheck({ startsOn: '', endsOn: '', terms: '', paymentTerms: '', method: '', note: '' }, {}, ai({ starts_on: f('28.11.2026'), approval_method: f('puhelin') }));
    expect(r.draft.startsOn).toBe(''); expect(r.draft.method).toBe('');
  });
  it('names approval gaps with their fields, saving needs only valid dates', () => {
    const d = prefillCheck(contract()).draft;
    expect(checkGaps(contract(), d, 'oc', 'save')).toEqual([]);
    expect(checkGaps(contract(), d, 'oc', 'approve').map(g => g.focus)).toEqual(['oc-terms', 'oc-method', 'oc-note']);
    expect(checkGaps(contract(), { ...d, endsOn: '2026-11-01' }, 'oc', 'save')[0].focus).toBe('oc-endsOn');
  });
  it('lists open rows and flags a past start', () => {
    const d = prefillCheck(contract()).draft;
    const rows = checkRows(contract(), d, { organization: 'Romu Oy', contact: null });
    expect(rows.filter(r => !r.ok).map(r => r.key)).toEqual(['customer', 'terms']);
    expect(checkNotes(d, '2026-12-08')).toHaveLength(1);
    expect(checkNotes(d, '2026-11-01')).toHaveLength(0);
  });
});
