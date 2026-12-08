import { describe, expect, it } from 'vitest';
import { DELIVERY_FIELDS, editedContract, readOfferDocument, upstreamDefaults, writeOfferDocument } from './offerEditing';
import { agreedTimes, plannedParticipants, programmeProposal } from './programmeDefaults';
import { applyAiCheck, type AiCheck } from './offerCheck';
import type { Contract } from './orderReview';

const content = 'Palvelu: Aseptiikka\nKesto: 2 h\nOsallistujia: 20\nKouluttajatoive: Anna\nPäivät ja kellonajat: 12.1.2027 klo 9.00–11.00\n\nSisältö:\nKäsihygienia\nHarjoittelu';
const contract: Contract = { content, amount: 900, lines: [{ line_no: 1, description: 'Aseptiikka', quantity: 1, unit_price: 900 }], vat_basis: 'yleinen', vat_rate: 25.5, vat_reason: null, starts_on: '2027-01-12', ends_on: '2027-01-12', terms: 'Ehdot', payment_terms: '14 pv', billing_mode: 'start', billing_installments: [] };
describe('human corrections throughout the offer flow', () => {
  it('extracts legacy delivery fields without changing the original source', () => {
    const doc = readOfferDocument(content);
    expect(doc.details.participants).toBe('20');
    expect(doc.details.trainer_wish).toBe('Anna');
    expect(doc.description).toContain('Käsihygienia\nHarjoittelu');
    expect(content).toContain('Osallistujia: 20');
  });
  it('stores all eight delivery fields separately and mirrors them once for downstream readers', () => {
    const doc = readOfferDocument(content);
    for (const [key] of DELIVERY_FIELDS) doc.details[key] = `Korjattu ${key}`;
    doc.details.participants = '32'; doc.details.schedule = '12.1.2027 klo 13.00–15.00';
    const saved = writeOfferDocument(doc);
    expect(readOfferDocument(saved, doc.details).details).toEqual(doc.details);
    expect(saved.match(/Osallistujia:/g)).toHaveLength(1);
    expect(plannedParticipants(saved)).toBe(32);
    expect(agreedTimes(saved)).toEqual({ start: '13:00', end: '15:00' });
  });
  it('uses corrected price rows and VAT without changing the source contract', () => {
    const doc = readOfferDocument(content);
    const corrected = editedContract({ ...contract, vat_basis: 'muu', vat_rate: 14, vat_reason: 'Sovittu verokohtelu', lines: [{ line_no: 1, description: 'Koulutus', quantity: 2, unit_price: 500 }] }, doc);
    expect(corrected.amount).toBe(1000); expect(corrected.vat_rate).toBe(14);
    expect(contract.amount).toBe(900); expect(contract.vat_rate).toBe(25.5);
    expect(programmeProposal({ ...corrected, content: corrected.content }).text).toContain('Käsihygienia');
  });
  it('does not let AI refill a field intentionally cleared by a person', () => {
    const draft = { startsOn: '', endsOn: '', terms: '', paymentTerms: '', method: '', note: '' };
    const ai = { fields: { terms: { value: 'AI:n ehdotus', confidence: 'varma', quote: 'lähde' } }, conflicts: [] } as unknown as AiCheck;
    expect(applyAiCheck(draft, { terms: { origin: 'user' } }, ai).draft.terms).toBe('');
    expect(applyAiCheck(draft, {}, ai).draft.terms).toBe('AI:n ehdotus');
  });
  it('fills only empty untouched fields, never a later human correction', () => {
    const result = upstreamDefaults({ text: 'Oma ohjelma', start: '', end: '' }, { text: 'Uusi tarjous', start: '2027-01-12T13:00', end: '2027-01-12T15:00' }, new Set(['end']));
    expect(result).toEqual({ text: 'Oma ohjelma', start: '2027-01-12T13:00', end: '' });
  });
  it('does not turn trainer wishes, count ranges or multiple time ranges into reservations', () => {
    const doc = readOfferDocument(content);
    doc.details.participants = '15–20'; doc.details.schedule = '12.1.2027 klo 9–11; 19.1.2027 klo 13–15';
    const saved = writeOfferDocument(doc);
    expect(plannedParticipants(saved)).toBeNull(); expect(agreedTimes(saved)).toBeNull();
    expect(readOfferDocument(saved).details.trainer_wish).toBe('Anna');
  });
});
