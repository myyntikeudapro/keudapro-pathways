import { describe, it, expect } from 'vitest';
import { billingMarkNeeds, manualInvoiceGaps, billingError, parseBillingSnapshot } from './contractBilling';
import { orderBillingQueue, invoiceFacts, MISSING, type BillingQueueData } from './billingQueue';

const now = new Date('2026-12-29T12:00:00Z');
const base = (): BillingQueueData => ({
  orders: [{ id: 'o', organization_id: 'org', owner_id: 'owner', service_key: 'osaaminen', total_net: 900, starts_on: '2026-11-26', ends_on: '2026-12-10', product_id: 'p', vat_rate: 25.5, vat_basis: 'yleinen', payment_terms: '14 päivää netto' }],
  billingPlans: [{ order_id: 'o', mode: 'start', version: 3, total_net: 900, starts_on: '2026-11-26', ends_on: '2026-12-10' }],
  billingInstallments: [{ id: 'i', order_id: 'o', seq: 1, amount: 900, due_on: '2026-11-26', payment_status: 'ei_laskutettu' }],
  deliveries: [], projectNumbers: { o: 2002 }, products: [{ id: 'p', name: 'Ensiapukoulutus EA1', product_code: '41' }],
});

describe('marking an installment invoiced by hand', () => {
  it('needs the Netvisor invoice number and the invoice date', () => {
    expect(manualInvoiceGaps('', '')).toEqual(['Netvisorin laskunumero puuttuu.', 'Laskun päivä puuttuu.']);
    expect(manualInvoiceGaps('1349', '')).toEqual(['Laskun päivä puuttuu.']);
    expect(manualInvoiceGaps('', '2027-01-04')).toEqual(['Netvisorin laskunumero puuttuu.']);
    expect(manualInvoiceGaps(' 1349 ', '2027-01-04')).toEqual([]);
  });
  it('accepts only digits as a number and only a real day', () => {
    expect(manualInvoiceGaps('A-12', '2027-01-04')).toHaveLength(1);
    expect(manualInvoiceGaps('0123', '2027-01-04')).toHaveLength(1);
    expect(manualInvoiceGaps('1349', '2027-02-30')).toHaveLength(1);
  });
  it('asks for the number when leaving "not invoiced", also straight to paid', () => {
    const open = { payment_status: 'ei_laskutettu' as const, invoice_number: null };
    expect(billingMarkNeeds(open, 'laskutettu', false)).toBe('invoice');
    expect(billingMarkNeeds(open, 'maksettu', true)).toBe('invoice');
    expect(billingMarkNeeds({ payment_status: 'laskutettu', invoice_number: '1349' }, 'maksettu', false)).toBeNull();
  });
  it('an installment invoiced earlier without a number is not asked for one afterwards', () => expect(billingMarkNeeds({ payment_status: 'laskutettu', invoice_number: null }, 'maksettu', false)).toBeNull());
});

describe('returning an installment to "not invoiced"', () => {
  it('needs an admin, who must give a reason', () => {
    expect(billingMarkNeeds({ payment_status: 'laskutettu', invoice_number: '1349' }, 'ei_laskutettu', false)).toBe('admin');
    expect(billingMarkNeeds({ payment_status: 'maksettu', invoice_number: null }, 'ei_laskutettu', false)).toBe('admin');
    expect(billingMarkNeeds({ payment_status: 'laskutettu', invoice_number: '1349' }, 'ei_laskutettu', true)).toBe('reason');
  });
  it('a returned installment whose number is still valid is marked again without a new number', () => expect(billingMarkNeeds({ payment_status: 'ei_laskutettu', invoice_number: '1349' }, 'laskutettu', false)).toBeNull());
  it('server refusals are explained in plain words', () => {
    expect(billingError({ message: 'BILLING_INVOICE_NUMBER_DUPLICATE' })).toContain('toisella laskutuserällä');
    expect(billingError({ message: 'BILLING_REVERT_ADMIN_ONLY' })).toContain('pääkäyttäjä');
    expect(billingError({ message: 'BILLING_INVOICE_REQUIRED' })).toContain('laskunumeron ja laskun päivän');
  });
});

describe('invoice facts on the billing-ready row', () => {
  it('shows project number, product code, VAT basis and payment term from existing records', () => {
    const row = orderBillingQueue(base(), now)[0];
    expect(row.facts).toEqual({ projectNumber: '#2002', productCode: '41', productName: 'Ensiapukoulutus EA1', vat: '25,5 % (yleinen verokanta)', paymentTerm: '14 päivää netto' });
    expect(row.planVersion).toBe(3);
  });
  it('says "puuttuu" instead of inventing a value', () => {
    const d = base(); const o = d.orders![0];
    expect(invoiceFacts({ ...o, product_id: null }, d).productCode).toBe(MISSING);
    expect(invoiceFacts(o, { ...d, products: [{ id: 'p', name: 'Luonnos', product_code: null }] }).productCode).toBe(MISSING);
    expect(invoiceFacts(o, { ...d, projectNumbers: {} }).projectNumber).toBe(MISSING);
    expect(invoiceFacts({ ...o, vat_rate: null }, d).vat).toBe(MISSING);
    expect(invoiceFacts({ ...o, vat_basis: null }, d).vat).toBe(MISSING);
    expect(invoiceFacts({ ...o, payment_terms: ' ' }, d).paymentTerm).toBe(MISSING);
    expect(invoiceFacts({ ...o, payment_terms: '30 päivää netto' }, d).paymentTerm).toBe('30 päivää netto');
  });
  it('a tax-free order shows its own rate and basis, not the default', () => expect(invoiceFacts({ ...base().orders![0], vat_rate: 0, vat_basis: 'koulutus_veroton' }, base()).vat).toBe('0 % (veroton koulutuspalvelu)'));
  it('carries a still valid invoice number of a returned installment and does not change which rows are due', () => {
    const d = base(); d.manualInvoices = [{ installment_id: 'i', invoice_number: '1349', invoice_date: '2026-12-29' }];
    const rows = orderBillingQueue(d, now);
    expect(rows.map(r => r.id)).toEqual(['i']);
    expect(rows[0].invoiceNumber).toBe('1349');
    expect(orderBillingQueue(base(), now)[0].invoiceNumber).toBeNull();
  });
});

it('the billing plan read keeps the invoice number, date and voided numbers', () => {
  const s = parseBillingSnapshot({ order: { id: 'o', total_net: 900, starts_on: '2026-11-26', ends_on: '2026-12-10' }, plan: null, today: '2026-12-29', cancelled: false, stale: false,
    installments: [{ id: 'i', order_id: 'o', seq: 1, amount: 900, due_on: '2026-11-26', payment_status: 'laskutettu', invoice_number: '1349', invoice_date: '2026-12-29', invoice_source: 'manual', voided_invoices: [{ invoice_number: '1340', invoice_date: '2026-12-28', voided_at: '2026-12-29T10:00:00Z', void_reason: 'Väärä erä' }] },
      { id: 'j', order_id: 'o', seq: 2, amount: 1, due_on: '2026-11-26', payment_status: 'laskutettu', invoice_number: null, invoice_date: null, invoice_source: null, voided_invoices: [] }] });
  expect(s.installments[0]).toMatchObject({ invoice_number: '1349', invoice_date: '2026-12-29', invoice_source: 'manual' });
  expect(s.installments[0].voided_invoices?.[0].void_reason).toBe('Väärä erä');
  expect(s.installments[1].invoice_number).toBeNull();
});
