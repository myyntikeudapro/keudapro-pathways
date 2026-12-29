// @vitest-environment node
// Rules of product codes against Netvisor, per-line VAT on invoices and the yearly VAT rate check. No external calls.
import { describe, expect, it } from 'vitest';
import { buildProduct, buildProductXml, codeState, isNewCode, nextFreeCode, productFingerprint, productMismatches, type ProductSource } from '../../supabase/functions/_shared/netvisor/product';
import { buildInvoice, buildSalesInvoiceXml, invoiceFingerprint, invoiceMismatches, type InvoiceSource } from '../../supabase/functions/_shared/netvisor/invoice';
import { parseVeroRates, ratesDiffer } from '../../supabase/functions/vat-rates/parse';
import { productStateText } from '@/lib/netvisorProduct';
import { vatCheckDue } from '@/lib/vatRates';
import { blockerText } from '@/lib/netvisorInvoice';

const product = (over: Partial<ProductSource> = {}): ProductSource => ({ id: 'p1', name: 'Aseptiikka hoitotyössä', product_code: '602', netvisor_product_code: null, invoicer: 'keudapro', status: 'luonnos', ...over });
const nv = [{ key: '1', code: '5', name: 'Ensiapukoulutus: EA1-korttikoulutus' }, { key: '2', code: '602', name: 'Muu tuote' }, { key: '3', code: '9', name: 'A' }, { key: '4', code: '9', name: 'B' }];

describe('product code against Netvisor', () => {
  it('proposes the first number from 602 that neither the workspace nor Netvisor uses', () => {
    expect(nextFreeCode([], [])).toBe('602');
    expect(nextFreeCode(['561', '602', null], ['603', 'KL12', '0604', '585'])).toBe('605');
  });
  it('only treats numbers from 602 as new workspace numbers', () => {
    expect(isNewCode('602')).toBe(true); expect(isNewCode('601')).toBe(false); expect(isNewCode('Tilavuokra')).toBe(false); expect(isNewCode(null)).toBe(false);
  });
  it('tells a free code from a match, another product, a duplicate and a missing code', () => {
    expect(codeState(product({ product_code: null }), nv).state).toBe('no_code');
    expect(codeState(product({ product_code: '700' }), nv).state).toBe('free');
    expect(codeState(product({ product_code: '602', name: ' muu  TUOTE ' }), nv).state).toBe('match');
    expect(codeState(product(), nv).state).toBe('other_name');
    expect(codeState(product({ product_code: '9' }), nv).state).toBe('duplicate');
  });
  it('suggests a correction when a new number is already in another product\'s use, and only a name check for a Severa code', () => {
    const base = { environment: 'test', organisation: 'x', transferOpen: false, isAdmin: true };
    const taken = productStateText({ ...base, state: 'other_name', product: { id: 'p1', name: 'X', code: '602', severa: false, archived: false }, netvisorName: 'Muu tuote', proposal: '603' });
    expect(taken.tone).toBe('warn'); expect(taken.text).toContain('vaihda koodiksi 603');
    const ea2 = productStateText({ ...base, state: 'other_name', product: { id: 'p2', name: 'EA2', code: '5', severa: true, archived: false }, netvisorName: 'Ensiapukoulutus: EA1-korttikoulutus' });
    expect(ea2.tone).toBe('info'); expect(ea2.text).toContain('EA1-korttikoulutus'); expect(ea2.text).not.toContain('vaihda');
  });
});

describe('creating a product in Netvisor', () => {
  it('creates only a product with an approved new number, a group and KeudaPRO as invoicer', () => {
    expect(buildProduct(product(), 'Korttikoulutukset', 25.5).blockers).toEqual([]);
    expect(buildProduct(product({ product_code: '561', netvisor_product_code: '561' }), 'R', 25.5).blockers).toContain('NOT_NEW_CODE');
    expect(buildProduct(product({ product_code: null }), 'R', 25.5).blockers).toContain('NO_CODE');
    expect(buildProduct(product(), ' ', 25.5).blockers).toContain('NO_GROUP');
    expect(buildProduct(product({ invoicer: 'kuntayhtyma' }), 'R', 25.5).blockers).toContain('KEUDA_INVOICES');
    expect(buildProduct(product({ status: 'arkistoitu' }), 'R', 25.5).blockers).toContain('ARCHIVED');
  });
  it('writes the code, group, escaped name and default VAT, and refuses anything else', () => {
    const { draft } = buildProduct(product({ name: 'A & B <x>' }), 'Sote', 25.5);
    const xml = buildProductXml(draft);
    expect(xml).toContain('<productcode>602</productcode>'); expect(xml).toContain('<productgroup>Sote</productgroup>');
    expect(xml).toContain('<unitprice type="net">0</unitprice>');
    expect(xml).toContain('<name>A &amp; B &lt;x&gt;</name>'); expect(xml).toContain('<defaultvatpercentage>25.5</defaultvatpercentage>');
    expect(xml).toContain('<issalesproduct>1</issalesproduct>');
    expect(() => buildProductXml({ ...draft, code: '561' })).toThrow('NETVISOR_PRODUCT_INVALID');
    expect(() => buildProductXml({ ...draft, vatRate: 0 })).toThrow('NETVISOR_PRODUCT_VAT_INVALID');
  });
  it('accepts a read-back only when it matches, and ties the approval to what was shown', () => {
    const { draft } = buildProduct(product(), 'Sote', 25.5);
    expect(productMismatches({ code: '602', name: 'aseptiikka  hoitotyössä', group: 'SOTE', vatRate: 25.5 }, draft)).toEqual([]);
    expect(productMismatches({ code: '603', name: 'X', group: 'Sote', vatRate: 24 }, draft)).toEqual(['tuotekoodi', 'nimi', 'ALV-kanta']);
    expect(productFingerprint(draft)).not.toBe(productFingerprint({ ...draft, name: 'Toinen' }));
  });
});

const src = (over: Partial<InvoiceSource> = {}): InvoiceSource => ({
  installment: { id: 'i1', seq: 1, amount: 1100, due_on: '2026-12-01', payment_status: 'ei_laskutettu' }, installmentCount: 1,
  order: { id: 'o1', vat_rate: 25.5, vat_basis: 'yleinen', cancelled_at: null },
  organization: { id: 'org', name: 'TESTI Oy', business_id: '1234567-1', country_code: 'FI' }, contactName: 'Testi Henkilö',
  product: { id: 'p1', product_code: '236', invoicer: 'keudapro', name: 'Edustusruokakurssi' },
  lines: [{ description: 'Koulutus', quantity: 1, unit_price: 1000, typeCode: null }, { description: 'Tarjoilu', quantity: 1, unit_price: 100, typeCode: null }],
  projectNumber: 2005, personal: false, plan: { exists: true, stale: false, cancelled: false, today: '2026-12-29' },
  vat: { active: [25.5, 13.5, 10] }, ...over,
});

describe('VAT on the Netvisor invoice', () => {
  it('uses the general 25.5 % on every line unless another rate is picked at invoicing', () => {
    const { invoice, blockers } = buildInvoice(src());
    expect(blockers).toEqual([]);
    expect(invoice.lines.map(l => l.vatRate)).toEqual([25.5, 25.5]);
    expect(invoice.vat).toEqual([{ rate: 25.5, netCents: 110000, vatCents: 28050 }]); expect(invoice.grossCents).toBe(138050);
    expect(invoice.vatRates).toEqual([25.5, 13.5, 10]);
  });
  it('lets a line take another active rate and totals each rate separately', () => {
    const { invoice, blockers } = buildInvoice(src({ vat: { active: [25.5, 13.5, 10], chosen: [25.5, 13.5] } }));
    expect(blockers).toEqual([]);
    expect(invoice.vat).toEqual([{ rate: 25.5, netCents: 100000, vatCents: 25500 }, { rate: 13.5, netCents: 10000, vatCents: 1350 }]);
    expect(invoice.grossCents).toBe(136850);
    invoice.customer.netvisorKey = '12';
    const xml = buildSalesInvoiceXml(invoice, '200004');
    expect(xml).toContain('<ProductVatPercentage vatcode="KOMY">25,5</ProductVatPercentage>'); expect(xml).toContain('<ProductVatPercentage vatcode="KOMY">13,5</ProductVatPercentage>');
    expect(xml).toContain('<SalesInvoiceAmount>1368,50</SalesInvoiceAmount>');
    const read = { key: '7', number: '4', reference: '200004', amountCents: 136850, dueDate: '2027-01-12', customerKey: '12', lines: [{ productCode: '236', quantity: 1, unitNetCents: 100000, vatRate: 25.5 }, { productCode: '236', quantity: 1, unitNetCents: 10000, vatRate: 13.5 }] };
    expect(invoiceMismatches(read, invoice, '200004')).toEqual([]);
    expect(invoiceMismatches({ ...read, lines: [read.lines[0], { ...read.lines[1], vatRate: 25.5 }] }, invoice, '200004')).toEqual(['rivit']);
    expect(invoiceFingerprint(invoice)).not.toBe(invoiceFingerprint(buildInvoice(src()).invoice));
  });
  it('refuses a rate that is not in force, a wrong number of picks, and a tax-free or reverse-charge contract', () => {
    expect(buildInvoice(src({ vat: { active: [25.5, 13.5], chosen: [25.5, 14] } })).blockers).toEqual(['VAT_RATE_NOT_ACTIVE']);
    expect(buildInvoice(src({ vat: { active: [25.5, 13.5], chosen: [13.5] } })).blockers).toEqual(['VAT_RATE_NOT_ACTIVE']);
    expect(buildInvoice(src({ vat: { active: [26, 13.5] } })).blockers).toEqual(['VAT_RATE_NOT_ACTIVE']);
    expect(buildInvoice(src({ order: { id: 'o1', vat_rate: 0, vat_basis: 'kaannetty', cancelled_at: null } })).blockers).toEqual(['VAT_NOT_STANDARD']);
    expect(blockerText('VAT_RATE_NOT_ACTIVE')).toContain('voimassa');
  });
});

describe('VAT rates from the Tax Administration page', () => {
  const page = '<h1>Arvonlisäveroprosentit</h1><h2>1. Yleinen verokanta 25,5&nbsp;%</h2><p>x</p><h2><span>2. Alennettu verokanta: 13,5 %</span></h2><h3>Vuodesta 2026 alkaen:</h3><h2>3. Alennettu verokanta 10 %</h2><h2>Nollaverokannan alainen myynti (0 %)</h2>';
  it('reads the general and reduced rates from the headings', () => {
    expect(parseVeroRates(page)).toEqual([{ rate: 25.5, kind: 'yleinen' }, { rate: 13.5, kind: 'alennettu' }, { rate: 10, kind: 'alennettu' }]);
  });
  it('returns nothing rather than a guess when the page is not as expected', () => {
    expect(parseVeroRates('<h2>Alennettu verokanta 10 %</h2>')).toBeNull();
    expect(parseVeroRates('<h2>Yleinen verokanta 25,5 %</h2><h2>Yleinen verokanta 24 %</h2>')).toBeNull();
    expect(parseVeroRates('<p>Yleinen verokanta 25,5 %</p>')).toBeNull();
    expect(parseVeroRates('')).toBeNull();
  });
  it('notices a changed rate', () => {
    const now = parseVeroRates(page)!;
    expect(ratesDiffer(now, [...now].reverse())).toBe(false);
    expect(ratesDiffer(now, [{ rate: 25.5, kind: 'yleinen' }, { rate: 14, kind: 'alennettu' }, { rate: 10, kind: 'alennettu' }])).toBe(true);
  });
  it('asks for a check when none was made this Helsinki calendar year or a difference is still open', () => {
    expect(vatCheckDue([], new Date('2026-12-29T09:00:00Z')).reason).toBe('never');
    const done = [{ checked_at: '2026-12-29T09:00:00Z', differs: false, applied: false }];
    expect(vatCheckDue(done, new Date('2026-12-31T21:59:00Z')).due).toBe(false);
    // 1.1.2027 00:00 in Helsinki is 31.12.2026 22:00 UTC.
    expect(vatCheckDue(done, new Date('2026-12-31T22:00:00Z'))).toMatchObject({ due: true, year: 2027, reason: 'new_year' });
    expect(vatCheckDue([{ checked_at: '2027-01-02T09:00:00Z', differs: true, applied: false }], new Date('2027-01-03T09:00:00Z')).reason).toBe('differs');
    expect(vatCheckDue([{ checked_at: '2027-01-02T09:00:00Z', differs: true, applied: true }], new Date('2027-01-03T09:00:00Z')).due).toBe(false);
  });
});
