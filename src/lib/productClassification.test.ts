import { describe, expect, it } from 'vitest';
import { csvProducts, filterLeadsByCategory, listOptions, outsideLeadIds, outsideOffer, parseCsv, publishGap, type ProductLists, type ProductRef } from './productClassification';

const lists: ProductLists = {
  categories: [{ id: 'c1', name: 'Korttikoulutukset', sort_order: 50, active: true }, { id: 'c2', name: 'Pätevyyskoulutukset', sort_order: 40, active: true }, { id: 'c3', name: 'Vanha', sort_order: 1, active: false }],
  focusAreas: [{ id: 'f1', name: 'Muutosturva', year: 2027, sort_order: 20, active: true }, { id: 'f0', name: 'Ei kärki', year: null, sort_order: 90, active: true }],
  lineTypes: [],
};
const areas: [string, string][] = [['osaaminen', 'Osaaminen'], ['aly', 'Äly']];
const products = new Map<string, ProductRef>([['own', { id: 'own', invoicer: 'keudapro', category_id: 'c1' }], ['ky', { id: 'ky', invoicer: 'kuntayhtyma', category_id: 'c2' }], ['open', { id: 'open', invoicer: null }]]);

describe('publication needs the Netvisor product code when KeudaPRO Oy invoices', () => {
  it('blocks a KeudaPRO-invoiced product without a code', () => {
    expect(publishGap({ invoicer: 'keudapro', netvisor_product_code: ' ' })).toMatch(/Netvisorin tuotekoodin/);
  });
  it('allows it with a code, and never requires one for the kuntayhtymä or an unset invoicer', () => {
    expect(publishGap({ invoicer: 'keudapro', netvisor_product_code: 'KOUL1' })).toBeNull();
    expect(publishGap({ invoicer: 'kuntayhtyma', netvisor_product_code: null })).toBeNull();
    expect(publishGap({ invoicer: null, netvisor_product_code: null })).toBeNull();
  });
});

describe('open sales count only what KeudaPRO Oy invoices', () => {
  it('leaves out an offer whose product the kuntayhtymä invoices, and keeps offers without a product', () => {
    expect(outsideOffer({ product_id: 'ky' }, products)).toBe(true);
    expect(outsideOffer({ product_id: 'own' }, products)).toBe(false);
    expect(outsideOffer({ product_id: 'open' }, products)).toBe(false);
    expect(outsideOffer({ product_id: null }, products)).toBe(false);
  });
  it('leaves out sales work only when every product-linked live offer is invoiced by the kuntayhtymä', () => {
    const ids = outsideLeadIds([
      { lead_id: 'a', status: 'sent', product_id: 'ky' },
      { lead_id: 'b', status: 'sent', product_id: 'ky' }, { lead_id: 'b', status: 'draft', product_id: 'own' },
      { lead_id: 'c', status: 'sent', product_id: null },
      { lead_id: 'd', status: 'withdrawn', product_id: 'ky' },
      { lead_id: 'e', status: 'sent', product_id: 'ky' }, { lead_id: 'e', status: 'declined', product_id: 'own' },
    ], products);
    expect([...ids].sort()).toEqual(['a', 'e']);
  });
});

describe('category filter of the sales views', () => {
  const leads = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const offers = [{ lead_id: 'a', status: 'sent', product_id: 'own' }, { lead_id: 'b', status: 'withdrawn', product_id: 'own' }, { lead_id: 'c', status: 'draft', product_id: null }];
  it('shows everything without a category', () => { expect(filterLeadsByCategory(leads, 'all', offers, products)).toHaveLength(3); });
  it('shows only sales work with a live offer of a product in the category', () => {
    expect(filterLeadsByCategory(leads, 'c1', offers, products).map(l => l.id)).toEqual(['a']);
  });
});

describe('list options', () => {
  it('orders by the list order and hides retired rows unless one is the stored value', () => {
    expect(listOptions(lists.categories).map(([k]) => k)).toEqual(['none', 'c2', 'c1']);
    expect(listOptions(lists.categories, 'c3')[1]).toEqual(['c3', 'Vanha (poistettu käytöstä)']);
  });
});

describe('CSV import', () => {
  it('reads semicolon files with quoted fields', () => {
    expect(parseCsv('\uFEFFNimi;Kuvaus\r\n"Kortti; A";"sanoi ""hei""\nrivi 2"\r\n\r\n')).toEqual([['Nimi', 'Kuvaus'], ['Kortti; A', 'sanoi "hei"\nrivi 2']]);
  });
  it('reads comma files', () => { expect(parseCsv('Nimi,Palvelualue\nA,B')).toEqual([['Nimi', 'Palvelualue'], ['A', 'B']]); });
  it('maps labels to stored values', () => {
    const r = csvProducts('Nimi;Palvelualue;Kategoria;Kärki;Toteutustyyppi;Tuotantomalli;Laskuttaja;Netvisor-tuotekoodi\nTulityökortti;osaaminen;korttikoulutukset;Muutosturva (2027);Koulutus;Alihankinta;KeudaPRO Oy;K100', lists, areas, []);
    expect(r.error).toBeNull();
    expect(r.rows[0].errors).toEqual([]);
    expect(r.rows[0].fields).toEqual({ name: 'Tulityökortti', service_key: 'osaaminen', category_id: 'c1', focus_area_id: 'f1', delivery_type: 'koulutus', production_model: 'alihankinta', invoicer: 'keudapro', netvisor_product_code: 'K100' });
  });
  it('reports unknown values and duplicates instead of guessing', () => {
    const r = csvProducts('Nimi;Palvelualue;Kategoria\nUusi;Äly;Tuntematon\nOlemassa;aly;\nUusi;aly;\nX;;', lists, areas, ['olemassa']);
    expect(r.rows.map(x => x.errors)).toEqual([
      ['Kategoria ”Tuntematon” ei ole listalla'],
      ['Samanniminen tuote on jo luettelossa tai tiedostossa'],
      ['Samanniminen tuote on jo luettelossa tai tiedostossa'],
      ['Nimen pituus on 2–200 merkkiä', 'Palvelualue puuttuu'],
    ]);
  });
  it('requires the name column and a data row', () => {
    expect(csvProducts('Palvelualue\naly', lists, areas, []).error).toMatch(/Nimi/);
    expect(csvProducts('Nimi;Palvelualue', lists, areas, []).error).toMatch(/vähintään yksi/);
  });
});
