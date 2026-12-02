import { describe, it, expect } from 'vitest';
import { versionApprovalErrors, versionContentErrors, approveOfferVersion, type VersionApprovalDraft } from './offerVersionApproval';
import type { Contract } from './orderReview';

const draft: VersionApprovalDraft = { startsOn: '2027-01-20', endsOn: '2027-01-20', terms: 'KeudaPRO:n yleiset ehdot', paymentTerms: 'Laskutus koulutuksen alkaessa', method: 'sahkoposti', note: 'Sähköposti 26.11.2026' };
const offer: Contract = { amount: 900, vat_basis: 'yleinen', vat_rate: 25.5, vat_reason: null, content: '2 h Teams-koulutus', lines: [{ line_no: 1, description: 'Aseptiikka', quantity: 1, unit_price: 900 }], starts_on: null, ends_on: null, terms: null, payment_terms: null, billing_mode: 'start', billing_installments: [] };

describe('recording customer approval of an offer version', () => {
  it('a complete draft has no gaps', () => expect(versionApprovalErrors(draft)).toEqual([]));
  it('requires the approval method', () => expect(versionApprovalErrors({ ...draft, method: '' })).toContain('hyväksyntätapa'));
  it('requires an approval reference', () => expect(versionApprovalErrors({ ...draft, note: '  ' })).toContain('hyväksynnän viite ja päiväys'));
  it('requires both contract dates', () => { const e = versionApprovalErrors({ ...draft, startsOn: '', endsOn: '' }); expect(e).toContain('alkamispäivä'); expect(e).toContain('päättymispäivä'); });
  it('rejects an end before the start', () => expect(versionApprovalErrors({ ...draft, endsOn: '2027-01-19' })).toContain('päättymispäivä ennen alkua'));
  it('requires contract and payment terms', () => { const e = versionApprovalErrors({ ...draft, terms: '', paymentTerms: '' }); expect(e).toContain('sopimusehdot'); expect(e).toContain('maksuehto'); });
  it('a version without priced lines cannot be approved', () => expect(versionContentErrors({ ...offer, lines: [] })).toContain('hinnoitellut tarjousrivit'));
  it('a version without VAT choice cannot be approved', () => expect(versionContentErrors({ ...offer, vat_basis: null })).toContain('ALV-valinta'));
  it('the imported Attendo-style version is approvable once dates and terms are filled', () => expect(versionContentErrors(offer)).toEqual([]));
  it('does not write when the draft is incomplete', async () => {
    let called = false; const db = { from: () => { called = true; return {}; } };
    await expect(approveOfferVersion(db, 'v1', { ...draft, note: '' })).rejects.toThrow('Puuttuu');
    expect(called).toBe(false);
  });
  it('reports failure when the version was already approved elsewhere', async () => {
    const chain: any = { update: () => chain, eq: () => chain, is: () => chain, select: async () => ({ data: [], error: null }) };
    await expect(approveOfferVersion({ from: () => chain }, 'v1', draft)).rejects.toThrow('OFFER_VERSION_NOT_APPROVED');
  });
});
