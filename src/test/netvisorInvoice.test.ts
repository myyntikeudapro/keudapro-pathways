// @vitest-environment node
// Rules of the Netvisor invoice transfer. No external calls: the transport is always a stub.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { addDays, buildInvoice, buildSalesInvoiceXml, invoiceFingerprint, invoiceMismatches, referenceFor, validReference, type InvoiceSource } from '../../supabase/functions/_shared/netvisor/invoice';
import { postSalesInvoice } from '../../supabase/functions/_shared/netvisor/netvisorWrite';
import { netvisorTransferAllowed } from '../../supabase/functions/_shared/netvisor/releaseGate';
import { actionResultText, blockerText, transferStateText } from '@/lib/netvisorInvoice';

const src = (over: Partial<InvoiceSource> = {}): InvoiceSource => ({
  installment: { id: 'i1', seq: 1, amount: 7040, due_on: '2026-12-01', payment_status: 'ei_laskutettu' }, installmentCount: 1,
  order: { id: 'o1', vat_rate: 25.5, vat_basis: 'yleinen', cancelled_at: null },
  organization: { id: 'org', name: 'TESTI Oy', business_id: '1234567-1', country_code: 'FI' }, contactName: 'Testi Henkilö',
  product: { product_code: '45', invoicer: 'keudapro', name: 'Perehdytys' },
  lines: [{ description: 'Perehdyttäjän koulutus', quantity: 4, unit_price: 1760, typeCode: null }],
  projectNumber: 2004, personal: false, plan: { exists: true, stale: false, cancelled: false, today: '2026-12-28' }, ...over,
});
const cfg = (t: unknown) => ({ sender: 'S', customerId: 'cid', customerKey: 'ck', partnerId: 'pid', partnerKey: 'pk', fetch: t as typeof fetch });

describe('Netvisor invoice content', () => {
  it('sends plain hyphens and straight quotes, because Netvisor shows typographic ones as question marks', () => {
    const { invoice } = buildInvoice(src({ installmentCount: 2, organization: { id: 'org', name: 'TESTI – ”Oy”', business_id: '1234567-1', country_code: 'FI' }, product: { product_code: '45', invoicer: 'keudapro', name: 'Johtaminen — osa 1' } }));
    expect(invoice.lines[0].description).toBe('Johtaminen - osa 1 - erä 1/2');
    const xml = buildSalesInvoiceXml({ ...invoice, freeText: 'Koulutus – ”kevät”', customer: { netvisorKey: '3' } }, '199982');
    expect(xml).toContain('Koulutus - &quot;kevät&quot;');
    expect(xml).not.toMatch(/[\u2010-\u2015\u2018-\u201F]/);
    expect(xml).toContain('Johtaminen - osa 1 - erä 1/2');
  });
  it('uses 14 days net and 25.5 % VAT from the invoice day', () => {
    const { invoice, blockers } = buildInvoice(src());
    expect(blockers).toEqual([]);
    expect(invoice.paymentTermDays).toBe(14); expect(invoice.date).toBe('2026-12-28'); expect(invoice.dueDate).toBe('2027-01-11');
    expect(invoice.netCents).toBe(704000); expect(invoice.vatCents).toBe(179520); expect(invoice.grossCents).toBe(883520);
    expect(addDays('2027-02-20', 14)).toBe('2027-03-06');
  });
  it('carries the project number and identifies the customer by business ID', () => {
    const { invoice } = buildInvoice(src());
    expect(invoice.ourReference).toBe('Projekti 2004'); expect(invoice.customer.businessId).toBe('1234567-1');
    expect(buildInvoice(src({ projectNumber: null })).blockers).toContain('NO_PROJECT_NUMBER');
    expect(buildInvoice(src({ organization: { id: 'org', name: 'X', business_id: null } })).blockers).toContain('NO_BUSINESS_ID');
  });
  it('invoices the order lines when the installment is the whole order, and one line for a part payment', () => {
    expect(buildInvoice(src()).invoice.lines).toEqual([{ productCode: '45', description: 'Perehdyttäjän koulutus', quantity: 4, unitNetCents: 176000, netCents: 704000, vatRate: 25.5 }]);
    const part = buildInvoice(src({ installment: { id: 'i2', seq: 2, amount: 3520, due_on: '2026-12-01', payment_status: 'ei_laskutettu' }, installmentCount: 2 })).invoice;
    expect(part.lines).toEqual([{ productCode: '45', description: 'Perehdytys - erä 2/2', quantity: 1, unitNetCents: 352000, netCents: 352000, vatRate: 25.5 }]);
    expect(part.freeText).toContain('laskutuserä 2/2');
  });
  it('takes the product code from the line type first, then from the order product, and never invents one', () => {
    expect(buildInvoice(src({ lines: [{ description: 'Tila', quantity: 4, unit_price: 1760, typeCode: '77' }] })).invoice.lines[0].productCode).toBe('77');
    expect(buildInvoice(src({ product: null })).blockers).toContain('NO_PRODUCT_CODE');
  });
  it('blocks what the contract or the workspace rules do not allow', () => {
    expect(buildInvoice(src({ plan: { exists: true, stale: false, cancelled: false, today: '2026-11-30' } })).blockers).toContain('NOT_YET_DUE');
    expect(buildInvoice(src({ plan: { exists: true, stale: true, cancelled: false, today: '2026-12-28' } })).blockers).toContain('PLAN_CHANGED');
    expect(buildInvoice(src({ plan: { exists: true, stale: false, cancelled: true, today: '2026-12-28' } })).blockers).toContain('ORDER_CANCELLED');
    expect(buildInvoice(src({ installment: { id: 'i1', seq: 1, amount: 7040, due_on: '2026-12-01', payment_status: 'laskutettu' } })).blockers).toContain('ALREADY_INVOICED');
    expect(buildInvoice(src({ order: { id: 'o1', vat_rate: 0, vat_basis: 'muu', cancelled_at: null } })).blockers).toContain('VAT_NOT_STANDARD');
    expect(buildInvoice(src({ product: { product_code: '45', invoicer: 'kuntayhtyma', name: 'X' } })).blockers).toContain('KEUDA_INVOICES');
    expect(buildInvoice(src({ personal: true })).blockers).toContain('PERSONAL_CASE');
  });
  it('makes valid Finnish reference numbers', () => {
    expect(referenceFor(1001)).toBe('10016'); expect(referenceFor(19999)).toBe('199995');
    expect(validReference('10016')).toBe(true); expect(validReference('10017')).toBe(false);
  });
  it('writes an unsent invoice with payment term, references and escaped text', () => {
    const { invoice } = buildInvoice(src({ contactName: 'A & B <x>' }));
    invoice.customer.netvisorKey = '12';
    const xml = buildSalesInvoiceXml(invoice, '200004');
    expect(xml).toContain('<SalesInvoiceStatus type="netvisor">unsent</SalesInvoiceStatus>');
    expect(xml).toContain('<PaymentTermNetDays>14</PaymentTermNetDays>'); expect(xml).not.toContain('SalesInvoiceDueDate');
    expect(xml).toContain('<InvoicingCustomerIdentifier type="netvisor">12</InvoicingCustomerIdentifier>');
    expect(xml).toContain('<SalesInvoiceOurReference>Projekti 2004</SalesInvoiceOurReference>');
    expect(xml).toContain('A &amp; B &lt;x&gt;'); expect(xml).toContain('<SalesInvoiceAmount>8835,20</SalesInvoiceAmount>');
    expect(xml).toContain('<ProductVatPercentage vatcode="KOMY">25,5</ProductVatPercentage>');
    expect(() => buildSalesInvoiceXml(invoice, '200007')).toThrow('NETVISOR_REFERENCE_INVALID');
    expect(() => buildSalesInvoiceXml({ ...invoice, customer: { netvisorKey: null } }, '200004')).toThrow('NETVISOR_CUSTOMER_REQUIRED');
  });
  it('accepts a read-back only when everything matches', () => {
    const { invoice } = buildInvoice(src()); invoice.customer.netvisorKey = '12';
    const read = { key: '7', number: '4', reference: '200004', amountCents: 883520, dueDate: '2027-01-11', customerKey: '12', lines: [{ productCode: '45', quantity: 4, unitNetCents: 176000, vatRate: 25.5 }] };
    expect(invoiceMismatches(read, invoice, '200004')).toEqual([]);
    expect(invoiceMismatches({ ...read, amountCents: 1, customerKey: '9' }, invoice, '200004')).toEqual(['summa', 'asiakas']);
  });
  it('changes the fingerprint when the previewed content changes', () => {
    const a = buildInvoice(src()).invoice; const b = buildInvoice(src({ contactName: 'Toinen' })).invoice;
    expect(invoiceFingerprint(a)).not.toBe(invoiceFingerprint(b));
  });
});

describe('Netvisor invoice sending', () => {
  it('keeps real installments closed and sends only where the gate is checked first', () => {
    expect(netvisorTransferAllowed()).toBe(false);
    const code = readFileSync('supabase/functions/netvisor-invoice/index.ts', 'utf8');
    expect(code.indexOf("if (!env.transferOpen) return json({ ...env, outcome: 'closed' })")).toBeGreaterThan(0);
    expect(code.indexOf("if (!env.transferOpen)")).toBeLessThan(code.indexOf("admin.rpc('crm_netvisor_begin'"));
    expect(code).toContain('const TRIAL_OPEN = false;');
    expect(code).toContain('const TRIAL_CHAIN_OPEN = false;');
    expect(code).toContain('const TRIAL_RULES_OPEN = false;');
    expect(code).not.toMatch(/integration\.netvisor\.fi/);
  });
  it('posts to the test host and test company only', async () => {
    const t = vi.fn(async () => new Response('<Root><ResponseStatus><Status>OK</Status></ResponseStatus><Replies><InsertedDataIdentifier>7</InsertedDataIdentifier></Replies></Root>'));
    expect(await postSalesInvoice(cfg(t), '<Root/>', 'tx')).toEqual({ kind: 'created', key: '7' });
    const [url, o] = t.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://isvapi.netvisor.fi/salesinvoice.nv?method=add');
    expect(new Headers(o.headers).get('X-Netvisor-Organisation-ID')).toBe('4715299-2');
  });
  it('tells a refusal from an unclear answer, and keeps addresses out of the reason', async () => {
    const refused = vi.fn(async () => new Response('<Root><ResponseStatus><Status>FAILED</Status><Status>INVALID_DATA :: tuote puuttuu a@b.fi</Status></ResponseStatus></Root>', { status: 400 }));
    const r = await postSalesInvoice(cfg(refused), '<Root/>', 'tx');
    expect(r.kind).toBe('rejected'); expect(JSON.stringify(r)).not.toContain('a@b.fi');
    expect((await postSalesInvoice(cfg(vi.fn(async () => { throw new Error('timeout'); })), '<Root/>', 'tx')).kind).toBe('uncertain');
    expect((await postSalesInvoice(cfg(vi.fn(async () => new Response('x', { status: 502 }))), '<Root/>', 'tx')).kind).toBe('uncertain');
    expect((await postSalesInvoice(cfg(vi.fn(async () => new Response('<Root><ResponseStatus><Status>OK</Status></ResponseStatus></Root>'))), '<Root/>', 'tx')).kind).toBe('uncertain');
  });
  it('explains states in plain Finnish', () => {
    expect(transferStateText({ state: 'verified', reference: '200004', netvisor_invoice_number: '4', last_error: null, environment: 'test' }).text).toContain('testiyritykseen');
    expect(transferStateText({ state: 'pending', reference: '200004', netvisor_invoice_number: null, last_error: null, environment: 'test' }).tone).toBe('warn');
    expect(actionResultText({ outcome: 'manual_review' }).text).toContain('ei lähetetä uudelleen');
    expect(blockerText('NO_PRODUCT_CODE')).toContain('Tuotekoodi puuttuu');
    expect(actionResultText({ outcome: 'too_early' }).text).toContain('viisi minuuttia');
  });
});
