// Pure rules for one Netvisor sales invoice per billing installment. No network, no Deno APIs:
// the edge function and the tests share this file, and the browser imports only its types.
export const NETVISOR_PAYMENT_TERM_DAYS = 14;
export const NETVISOR_VAT_RATE = 25.5;

export type InvoiceBlocker =
  | 'PERSONAL_CASE' | 'NO_PROJECT_NUMBER' | 'NO_BUSINESS_ID' | 'VAT_NOT_STANDARD' | 'KEUDA_INVOICES' | 'NO_PRODUCT_CODE' | 'INVALID_LINE'
  | 'ALREADY_INVOICED' | 'ORDER_CANCELLED' | 'PLAN_CHANGED' | 'NOT_YET_DUE' | 'NO_PLAN'
  | 'NETVISOR_UNAVAILABLE' | 'NETVISOR_CUSTOMER_NOT_FOUND' | 'NETVISOR_CUSTOMER_CHOOSE' | 'NETVISOR_PRODUCT_NOT_FOUND' | 'NETVISOR_EINVOICE_MISMATCH';

export type InvoiceLine = { productCode: string | null; description: string; quantity: number; unitNetCents: number; netCents: number };
export type InvoiceDraft = {
  installmentId: string; orderId: string; projectNumber: number | null; seq: number; installmentCount: number;
  date: string; paymentTermDays: number; dueDate: string; vatRate: number;
  customer: { organizationId: string; name: string; businessId: string | null; netvisorKey: string | null; netvisorCode: string | null; netvisorName: string | null; einvoiceAddress?: string; einvoiceOperator?: string };
  ourReference: string; yourReference: string; freeText: string; privateComment: string;
  lines: InvoiceLine[]; netCents: number; vatCents: number; grossCents: number;
};
export type InvoiceSource = {
  installment: { id: string; seq: number; amount: number | string; due_on: string; payment_status: string };
  installmentCount: number;
  order: { id: string; vat_rate: number | string; vat_basis: string; cancelled_at: string | null };
  organization: { id: string; name: string; business_id: string | null; country_code?: string | null; einvoice_address?: string | null; einvoice_operator?: string | null };
  contactName: string | null;
  product: { product_code: string | null; invoicer: string | null; name: string } | null;
  lines: { description: string; quantity: number | string; unit_price: number | string; typeCode: string | null }[];
  projectNumber: number | null; personal: boolean;
  /** From crm_read_billing_plan: the one authority on whether the contract allows invoicing today. */
  plan: { exists: boolean; stale: boolean; cancelled: boolean; today: string };
};

const toCents = (v: number | string) => { const n = Number(v) * 100; return Number.isFinite(n) && Math.abs(n - Math.round(n)) < 1e-6 ? Math.round(n) : null; };
export function addDays(day: string, days: number) {
  const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10);
}
export const vatCentsOf = (netCents: number, rate: number) => Math.round(netCents * rate / 100);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Builds the invoice content and every reason it may not be sent. Never fills in a missing value. */
export function buildInvoice(s: InvoiceSource): { invoice: InvoiceDraft; blockers: InvoiceBlocker[] } {
  const blockers: InvoiceBlocker[] = [];
  if (s.personal) blockers.push('PERSONAL_CASE');
  if (!s.projectNumber) blockers.push('NO_PROJECT_NUMBER');
  if (!s.organization.business_id?.trim() || (s.organization.country_code ?? 'FI') !== 'FI') blockers.push('NO_BUSINESS_ID');
  if (s.order.vat_basis !== 'yleinen' || Number(s.order.vat_rate) !== NETVISOR_VAT_RATE) blockers.push('VAT_NOT_STANDARD');
  if (s.product?.invoicer === 'kuntayhtyma') blockers.push('KEUDA_INVOICES');
  if (!s.plan.exists) blockers.push('NO_PLAN');
  else if (s.installment.payment_status !== 'ei_laskutettu') blockers.push('ALREADY_INVOICED');
  else if (s.plan.cancelled || s.order.cancelled_at) blockers.push('ORDER_CANCELLED');
  else if (s.plan.stale) blockers.push('PLAN_CHANGED');
  else if (s.installment.due_on > s.plan.today) blockers.push('NOT_YET_DUE');

  const amount = toCents(s.installment.amount);
  const orderCode = s.product?.product_code?.trim() || null;
  const orderLines = s.lines.map(l => {
    const unit = toCents(l.unit_price); const q = Number(l.quantity);
    return { productCode: l.typeCode?.trim() || orderCode, description: clean(l.description).slice(0, 200), quantity: q, unitNetCents: unit ?? NaN, netCents: unit === null ? NaN : Math.round(q * unit) };
  });
  const whole = s.installmentCount === 1 && orderLines.length > 0 && orderLines.every(l => Number.isFinite(l.netCents) && l.quantity > 0 && l.unitNetCents >= 0) && orderLines.reduce((a, l) => a + l.netCents, 0) === amount;
  // A part payment cannot repeat the order's lines, so it is one line for the installment's amount.
  const title = clean(s.product?.name || s.lines[0]?.description || 'Koulutus');
  const lines: InvoiceLine[] = whole ? orderLines : [{ productCode: orderCode, description: `${title} – erä ${s.installment.seq}/${s.installmentCount}`.slice(0, 200), quantity: 1, unitNetCents: amount ?? NaN, netCents: amount ?? NaN }];
  if (amount === null || amount <= 0 || lines.some(l => !Number.isFinite(l.netCents))) blockers.push('INVALID_LINE');
  if (lines.some(l => !l.productCode)) blockers.push('NO_PRODUCT_CODE');
  const netCents = lines.reduce((a, l) => a + (Number.isFinite(l.netCents) ? l.netCents : 0), 0);
  const vatCents = lines.reduce((a, l) => a + (Number.isFinite(l.netCents) ? vatCentsOf(l.netCents, NETVISOR_VAT_RATE) : 0), 0);
  const project = s.projectNumber ? `Projekti ${s.projectNumber}` : '';
  return { blockers, invoice: {
    installmentId: s.installment.id, orderId: s.order.id, projectNumber: s.projectNumber, seq: s.installment.seq, installmentCount: s.installmentCount,
    date: s.plan.today, paymentTermDays: NETVISOR_PAYMENT_TERM_DAYS, dueDate: addDays(s.plan.today, NETVISOR_PAYMENT_TERM_DAYS), vatRate: NETVISOR_VAT_RATE,
    customer: { organizationId: s.organization.id, name: s.organization.name, businessId: s.organization.business_id?.trim() || null, netvisorKey: null, netvisorCode: null, netvisorName: null, einvoiceAddress: s.organization.einvoice_address ?? '', einvoiceOperator: s.organization.einvoice_operator ?? '' },
    ourReference: project, yourReference: clean(s.contactName ?? '').slice(0, 200),
    freeText: s.installmentCount > 1 ? `${project} · laskutuserä ${s.installment.seq}/${s.installmentCount}` : project,
    privateComment: `KeudaPRO Työtila · ${project} · erä ${s.installment.seq}/${s.installmentCount}`,
    lines, netCents, vatCents, grossCents: netCents + vatCents,
  } };
}

const esc = (s: string) => s.replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c] ?? c));
const eur = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
const num = (n: number) => String(n).replace('.', ',');

/** Finnish reference number check (7-3-1), mirrored by crm_netvisor_reference in the database. */
export function validReference(ref: string) {
  if (!/^\d{4,20}$/.test(ref)) return false;
  const base = ref.slice(0, -1); let total = 0;
  [...base].reverse().forEach((d, i) => { total += Number(d) * [7, 3, 1][i % 3]; });
  return (10 - (total % 10)) % 10 === Number(ref.slice(-1));
}

export type XmlInvoice = Pick<InvoiceDraft, 'date' | 'paymentTermDays' | 'vatRate' | 'ourReference' | 'yourReference' | 'freeText' | 'privateComment' | 'lines' | 'grossCents'> & { customer: { netvisorKey: string | null; nameOverride?: string } };
/** Arrives in Netvisor as an unsent invoice: a person checks and sends it there. Element order follows salesinvoice.nv. */
export function buildSalesInvoiceXml(i: XmlInvoice, reference: string) {
  if (!validReference(reference)) throw new Error('NETVISOR_REFERENCE_INVALID');
  if (!i.customer.netvisorKey || !/^[1-9]\d{0,14}$/.test(i.customer.netvisorKey)) throw new Error('NETVISOR_CUSTOMER_REQUIRED');
  if (!i.lines.length || i.lines.some(l => !l.productCode || !(l.quantity > 0) || !Number.isSafeInteger(l.unitNetCents) || l.unitNetCents < 0)) throw new Error('NETVISOR_INVALID_LINE');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.date) || !Number.isInteger(i.paymentTermDays) || i.paymentTermDays < 0) throw new Error('NETVISOR_INVALID_DATE');
  const opt = (tag: string, v: string, max: number) => v ? `<${tag}>${esc(v.slice(0, max))}</${tag}>\n` : '';
  const rows = i.lines.map(l => `<InvoiceLine><SalesInvoiceProductLine>
<ProductIdentifier type="customer">${esc(l.productCode ?? '')}</ProductIdentifier>
<ProductName>${esc(l.description.slice(0, 200))}</ProductName>
<ProductUnitPrice type="net">${eur(l.unitNetCents)}</ProductUnitPrice>
<ProductVatPercentage vatcode="KOMY">${num(i.vatRate)}</ProductVatPercentage>
<SalesInvoiceProductLineQuantity>${num(l.quantity)}</SalesInvoiceProductLineQuantity>
</SalesInvoiceProductLine></InvoiceLine>`).join('');
  return `<Root><SalesInvoice>
<SalesInvoiceDate format="ansi">${i.date}</SalesInvoiceDate>
<SalesInvoiceReferenceNumber>${reference}</SalesInvoiceReferenceNumber>
<SalesInvoiceAmount>${eur(i.grossCents)}</SalesInvoiceAmount>
<InvoiceType>invoice</InvoiceType>
<SalesInvoiceStatus type="netvisor">unsent</SalesInvoiceStatus>
${opt('SalesInvoiceFreeTextBeforeLines', i.freeText, 500)}${opt('SalesInvoiceOurReference', i.ourReference, 200)}${opt('SalesInvoiceYourReference', i.yourReference, 200)}${opt('SalesInvoicePrivateComment', i.privateComment, 500)}<InvoicingCustomerIdentifier type="netvisor">${i.customer.netvisorKey}</InvoicingCustomerIdentifier>
${opt('InvoicingCustomerName', i.customer.nameOverride ?? '', 250)}<PaymentTermNetDays>${i.paymentTermDays}</PaymentTermNetDays>
<InvoiceLines>${rows}</InvoiceLines>
</SalesInvoice></Root>`;
}

export type ReadInvoice = { key: string; number: string; reference: string; amountCents: number; dueDate: string; customerKey: string; lines: { productCode: string; quantity: number; unitNetCents: number; vatRate: number }[] };
/** Exact comparison of what Netvisor stored with what was sent; any difference needs a person. */
export function invoiceMismatches(actual: ReadInvoice, sent: Pick<InvoiceDraft, 'dueDate' | 'grossCents' | 'vatRate' | 'lines'> & { customer: { netvisorKey: string | null } }, reference: string) {
  const out: string[] = [];
  if (actual.reference !== reference) out.push('viite');
  if (actual.amountCents !== sent.grossCents) out.push('summa');
  if (actual.dueDate !== sent.dueDate) out.push('eräpäivä');
  if (actual.customerKey !== sent.customer.netvisorKey) out.push('asiakas');
  if (actual.lines.length !== sent.lines.length || sent.lines.some((e, n) => { const a = actual.lines[n]; return !a || a.productCode !== e.productCode || a.quantity !== e.quantity || a.unitNetCents !== e.unitNetCents || a.vatRate !== sent.vatRate; })) out.push('rivit');
  return out;
}

/** Stable text of the previewed content, so the invoice sent is exactly the invoice a person looked at. */
export function invoiceFingerprint(i: InvoiceDraft) {
  return JSON.stringify([i.installmentId, i.date, i.paymentTermDays, i.vatRate, i.customer.organizationId, i.customer.businessId, i.customer.netvisorKey, i.customer.einvoiceAddress ?? '', i.customer.einvoiceOperator ?? '', i.ourReference, i.yourReference, i.freeText, i.lines.map(l => [l.productCode, l.description, l.quantity, l.unitNetCents]), i.grossCents]);
}

/** Reference number for a base number, check digit included. */
export function referenceFor(base: number) {
  let total = 0;
  [...String(base)].reverse().forEach((d, i) => { total += Number(d) * [7, 3, 1][i % 3]; });
  return `${base}${(10 - (total % 10)) % 10}`;
}
