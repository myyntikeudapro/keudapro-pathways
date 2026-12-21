import { describe, expect, it } from 'vitest';
import { PRODUCT_CREATION_PAUSED, productError, archiveBlock, deleteBlock, filterProducts, normalizeProductProposal, productErrors, productTotals, emptyForm, reviewDue, reviewState, type Product } from './productRegister';

const base: Product = {
  id: '1', slug: 'a', name: 'Aseptiikka', service_key: 'osaaminen', description: '', status: 'luonnos', listing_kind: 'site_page', public_path: '/osaaminen',
  target_group: null, duration_text: null, delivery_mode: null, price_text: null, reviewed_at: null, reviewed_by: null, review_interval_months: 6, review_note: null,
  archived_at: null, copied_from_id: null, published_at: null, sales_owner_id: 'u', production_owner_id: 'u', updated_at: '2026-01-01T00:00:00Z',
};
const p = (o: Partial<Product>): Product => ({ ...base, ...o });
const now = new Date('2026-12-04T12:00:00Z');
const noUse = { offerings: 0, openOfferings: 0, lockedPrices: 0 };

describe('review state is a dated human confirmation', () => {
  it('is "not reviewed" until someone confirms it', () => {
    expect(reviewState(p({}), now)).toBe('ei_tarkistettu');
  });
  it('stays up to date within the default six months', () => {
    expect(reviewState(p({ reviewed_at: '2026-09-01T10:00:00Z' }), now)).toBe('ajan_tasalla');
  });
  it('turns "soon" 30 days before the due day and "overdue" after it', () => {
    expect(reviewDue(p({ reviewed_at: '2026-06-20T10:00:00Z' }))?.toISOString()).toBe('2026-12-20T10:00:00.000Z');
    expect(reviewState(p({ reviewed_at: '2026-06-20T10:00:00Z' }), now)).toBe('pian');
    expect(reviewState(p({ reviewed_at: '2026-06-01T10:00:00Z' }), now)).toBe('vanhentunut');
  });
  it('uses the product\'s own interval', () => {
    expect(reviewState(p({ reviewed_at: '2026-06-01T10:00:00Z', review_interval_months: 12 }), now)).toBe('ajan_tasalla');
  });
  it('clamps month ends (31 Aug + 6 months = 28 Feb)', () => {
    expect(reviewDue(p({ reviewed_at: '2026-08-31T10:00:00Z' }))?.toISOString().slice(0, 10)).toBe('2027-02-28');
  });
});

describe('totals and filters', () => {
  const list = [
    p({ id: '1' }),
    p({ id: '2', reviewed_at: '2026-06-01T10:00:00Z' }),
    p({ id: '3', reviewed_at: '2026-11-01T10:00:00Z' }),
    p({ id: '4', listing_kind: 'catalog', reviewed_at: '2026-11-01T10:00:00Z' }),
    p({ id: '5', status: 'arkistoitu' }),
  ];
  it('leaves archived products out and counts drafts only among workspace products', () => {
    expect(productTotals(list, now)).toEqual({ total: 4, toReview: 2, overdue: 1, unreviewed: 1, soon: 0, drafts: 1 });
  });
  it('the "to review" filter shows exactly the counted rows, most urgent first', () => {
    expect(filterProducts(list, { state: 'tarkistettavat' }, now).map(x => x.id)).toEqual(['2', '1']);
  });
  it('shows archived products only on request', () => {
    expect(filterProducts(list, { archived: true }, now).map(x => x.id)).toEqual(['5']);
  });
});

describe('a product with history is archived, not deleted', () => {
  const draft = p({ listing_kind: 'catalog', status: 'luonnos' });
  it('allows deleting an unused, never published draft', () => {
    expect(deleteBlock(draft, noUse)).toBeNull();
  });
  it('refuses with offerings, a locked price, a publication or a website entry', () => {
    expect(deleteBlock(draft, { ...noUse, offerings: 1 })).toMatch(/koulutuskertoja/);
    expect(deleteBlock(draft, { ...noUse, lockedPrices: 1 })).toMatch(/lukittu hinta/);
    expect(deleteBlock(p({ listing_kind: 'catalog', status: 'luonnos', published_at: '2026-01-01T00:00:00Z' }), noUse)).toMatch(/Julkaistua/);
    expect(deleteBlock(base, noUse)).toMatch(/Verkkosivun/);
  });
  it('refuses archiving while a published offering is still running', () => {
    expect(archiveBlock(draft, { ...noUse, openOfferings: 1 })).toMatch(/koulutuskerta/);
    expect(archiveBlock(draft, noUse)).toBeNull();
  });
});

describe('form checks', () => {
  it('requires a name and a valid page address', () => {
    expect(productErrors(emptyForm('u')).map(([k]) => k)).toEqual(['name']);
    expect(productErrors({ ...emptyForm('u'), name: 'Kurssi', public_path: 'osaaminen' }).map(([k]) => k)).toEqual(['public_path']);
    expect(productErrors({ ...emptyForm('u'), name: 'Kurssi', public_path: '/osaaminen' })).toEqual([]);
  });
});

describe('AI proposal is only a proposal', () => {
  const source = 'Koulutuksen nimi on Lean-perusteet. Kesto 2 tuntia Teamsissa. Hinta 900 € + alv.';
  it('keeps values whose quote is in the source and marks the rest uncertain', () => {
    const out = normalizeProductProposal({
      name: { value: 'Lean-perusteet', quote: 'nimi on Lean-perusteet', confidence: 'varma' },
      price_text: { value: '1 200 €', quote: 'Hinta 1 200 €', confidence: 'varma' },
      service_key: { value: 'jotain-muuta', quote: 'Lean', confidence: 'varma' },
    }, source);
    expect(out.name).toEqual({ value: 'Lean-perusteet', quote: 'nimi on Lean-perusteet', confidence: 'varma' });
    expect(out.price_text).toEqual({ value: '1 200 €', quote: null, confidence: 'epavarma' });
    expect(out.service_key.value).toBeNull();
    expect(out.description.value).toBeNull();
  });
});

describe('product creation is paused until the matching list is confirmed', () => {
  it('is switched off and explains the refusals in plain words', () => {
    expect(PRODUCT_CREATION_PAUSED).toBe(true);
    expect(productError('P0001: CAT_PRODUCT_CREATE_PAUSED')).toContain('pysäytetty');
    expect(productError('CAT_PRODUCT_NUMBER_PAUSED')).toContain('Uusia tuotenumeroita ei anneta');
  });
});
