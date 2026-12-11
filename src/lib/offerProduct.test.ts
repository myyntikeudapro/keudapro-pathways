import { describe, expect, it } from 'vitest';
import { historyNet, historySummary, offerOutcome, productMatches, type OfferHistoryRow } from './offerProduct';

const row = (p: Partial<OfferHistoryRow>): OfferHistoryRow => ({ offer_id: 'o1', lead_id: 'l1', title: 'Edustusruokakurssi', status: 'draft', lead_status: 'uusi', created_at: '2026-12-01T10:00:00Z',
  amount: 0, customer: 'Asiakas', approved_at: null, starts_on: null, participants: null, duration: null, delivery_mode: null, lines: [], ...p });

describe('earlier offers for a product', () => {
  it('totals the price lines without VAT', () => {
    expect(historyNet(row({ amount: 1, lines: [{ description: 'Kurssi', quantity: 4, unit_price: '4000' }, { description: 'Materiaalit', quantity: 1, unit_price: 1900 }] }))).toBe(17900);
  });
  it('uses the offer sum when there are no price lines', () => {
    expect(historyNet(row({ amount: '1860.00' }))).toBe(1860);
  });
  it('names the outcome: accepted is won, a lost customer is lost, withdrawn stays withdrawn', () => {
    expect(offerOutcome('accepted', 'koulutukseen')).toBe('Voitettu');
    expect(offerOutcome('sent', 'ei jatkoon')).toBe('Hävitty');
    expect(offerOutcome('withdrawn', 'ei jatkoon')).toBe('Peruttu');
    expect(offerOutcome('sent', 'yhteydessä')).toBe('Lähetetty');
    expect(offerOutcome('draft', 'uusi')).toBe('Luonnos');
  });
  it('leaves the offer being edited out of the comparison and gives the price range', () => {
    const s = historySummary([row({ offer_id: 'a', amount: 1000, status: 'accepted' }), row({ offer_id: 'b', amount: 3000 }), row({ offer_id: 'me', amount: 99999 })], 'me');
    expect(s).toMatchObject({ count: 2, won: 1, min: 1000, max: 3000 });
  });
});

describe('choosing a product for an offer', () => {
  const products = [
    { id: '1', name: 'Edustusruokakurssi', status: 'luonnos', listing_kind: 'catalog' },
    { id: '2', name: 'Ruokakurssi edustustilaisuuksiin', status: 'julkaistu', listing_kind: 'catalog' },
    { id: '3', name: 'Edustusruokakurssi (vanha)', status: 'arkistoitu', listing_kind: 'catalog' },
  ];
  it('offers drafts too but never archived products', () => {
    expect(productMatches(products, 'edustus').map(p => p.id)).toEqual(['1', '2']);
  });
  it('waits for two characters', () => {
    expect(productMatches(products, 'e')).toEqual([]);
  });
});
