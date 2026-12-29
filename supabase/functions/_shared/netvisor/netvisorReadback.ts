import { nvText } from './text.ts';
import { XMLParser, XMLValidator } from 'npm:fast-xml-parser@5.11.2';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', parseTagValue: false, trimValues: true, processEntities: false });
export const array = (value: any): any[] => value == null ? [] : Array.isArray(value) ? value : [value];
export const value = (v: any): string => String(v?.['#text'] ?? v ?? '').trim();
export function parseNetvisorXml(xml: string) {
  if (xml.length > 4_000_000 || /<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error('NETVISOR_INVALID_XML');
  const root = parser.parse(xml).Root;
  if (!root || value(root.ResponseStatus?.Status ?? root.Status) !== 'OK') throw new Error('NETVISOR_READ_FAILED');
  return root;
}
export type CustomerReadback = { key: string; code: string; name: string; businessId: string; address: string; postalCode: string; city: string; country: string; email: string; einvoiceAddress: string; einvoiceOperator: string };
export type InvoiceReadback = { key: string; number: string; reference: string; amountCents: number; dueDate: string; status: string; customer: CustomerReadback; lines: { productCode: string; name: string; quantity: number; unitNetCents: number; vatRate: number; vatCode: string }[] };
const numeric = (v: any) => Number(value(v).replace(/\s/g, '').replace(',', '.'));
const cents = (v: any) => Math.round(numeric(v) * 100);
export function customerList(root: any) {
  return array(root.Customerlist?.Customer).map(c => ({ key: value(c.Netvisorkey ?? c.NetvisorKey), code: value(c.Code), name: value(c.Name) }));
}
export function invoiceList(root: any) {
  return array(root.SalesInvoiceList?.SalesInvoice).map(i => ({ key: value(i.NetvisorKey), number: value(i.InvoiceNumber), reference: value(i.ReferenceNumber), status: value(i.InvoiceStatus) }));
}
export function customerDetail(root: any): CustomerReadback {
  const c = root.Customer;
  if (!c) throw new Error('NETVISOR_CUSTOMER_DETAIL_MISSING');
  const b = c.CustomerBaseInformation ?? {};
  return { key: value(b.NetvisorKey), code: value(b.InternalIdentifier), name: value(b.Name), businessId: value(b.ExternalIdentifier), address: value(b.StreetAddress), postalCode: value(b.PostNumber), city: value(b.City), country: value(b.Country), email: value(b.EmailInvoicingAddress), einvoiceAddress: value(c.CustomerFinvoiceDetails?.FinvoiceAddress), einvoiceOperator: value(c.CustomerFinvoiceDetails?.FinvoiceRouterCode) };
}
export function invoiceDetail(root: any): InvoiceReadback {
  const i = root.SalesInvoice;
  if (!i) throw new Error('NETVISOR_INVOICE_DETAIL_MISSING');
  return { key: value(i.SalesInvoiceNetvisorKey), number: value(i.SalesInvoiceNumber), reference: value(i.SalesInvoiceReferencenumber), amountCents: cents(i.SalesInvoiceAmount), dueDate: value(i.SalesInvoiceDueDate), status: value(i.InvoiceStatus),
    customer: { key: value(i.InvoicingCustomerNetvisorKey), code: value(i.InvoicingCustomerCode), name: value(i.InvoicingCustomerName), businessId: value(i.InvoicingCustomerOrganizationIdentifier), address: value(i.InvoicingCustomerAddressline), postalCode: value(i.InvoicingCustomerPostnumber), city: value(i.InvoicingCustomerTown), country: value(i.InvoicingCustomerCountryCode), email: '', einvoiceAddress: '', einvoiceOperator: '' },
    lines: array(i.InvoiceLines?.InvoiceLine).map(l => l.SalesInvoiceProductLine).filter(Boolean).map(l => ({ productCode: value(l.productidentifier ?? l.ProductIdentifier), name: value(l.ProductName), quantity: numeric(l.SalesInvoiceProductLineQuantity), unitNetCents: cents(l.ProductUnitPrice), vatRate: numeric(l.ProductVatPercentage), vatCode: value(l.ProductVatPercentage?.['@vatcode']) })) };
}
const norm = (s: string | null | undefined) => nvText(s ?? '').trim().toLocaleLowerCase('fi');
const country = (s: string | null | undefined) => /^(fi|finland|suomi)$/i.test((s ?? '').trim()) ? 'fi' : norm(s);
export function matchCustomer(actual: CustomerReadback, expected: { code: string; name: string; businessId: string | null; address?: string | null; postalCode?: string | null; city?: string | null; countryCode?: string | null; email: string; einvoiceAddress?: string | null; einvoiceOperator?: string | null }) {
  const mismatches = Object.entries({ code: [actual.code, expected.code], name: [actual.name, expected.name], businessId: [actual.businessId, expected.businessId], address: [actual.address, expected.address], postalCode: [actual.postalCode, expected.postalCode], city: [actual.city, expected.city], country: [actual.country, expected.countryCode], email: [actual.email, expected.email], einvoiceAddress: [actual.einvoiceAddress, expected.einvoiceAddress], einvoiceOperator: [actual.einvoiceOperator, expected.einvoiceOperator] }).filter(([, pair]) => norm(pair[0]) !== norm(pair[1])).map(([field]) => field);
  return { ok: mismatches.length === 0, mismatches };
}
export function matchInvoice(actual: InvoiceReadback, expected: { reference: string; dueDate?: string; customer: { code?: string; name: string; businessId: string | null; address?: string | null; postalCode?: string | null; city?: string | null; countryCode?: string | null }; lines: { productCode: string; quantity: number; unitNetCents: number; vatRate: number }[] }) {
  const mismatches: string[] = [];
  if (actual.reference !== expected.reference) mismatches.push('reference');
  if (actual.dueDate !== expected.dueDate) mismatches.push('dueDate');
  const total = expected.lines.reduce((s, l) => s + l.quantity * (l.unitNetCents + Math.round(l.unitNetCents * l.vatRate / 100)), 0);
  if (actual.amountCents !== total) mismatches.push('amount');
  for (const field of ['code','name','businessId','address','postalCode','city'] as const) if (norm(actual.customer[field]) !== norm(expected.customer[field])) mismatches.push(`customer.${field}`);
  if (country(actual.customer.country) !== country(expected.customer.countryCode)) mismatches.push('customer.country');
  if (actual.lines.length !== expected.lines.length || expected.lines.some((e, index) => { const a = actual.lines[index]; return !a || a.productCode !== e.productCode || a.quantity !== e.quantity || a.unitNetCents !== e.unitNetCents || a.vatRate !== e.vatRate || a.vatCode !== 'KOMY'; })) mismatches.push('lines');
  return { ok: mismatches.length === 0, mismatches };
}
/** Product codes of a product list answer. */
export function productCodes(root: any): string[] {
  return array(root.ProductList?.Product ?? root.Productlist?.Product).map(p => value(p.ProductCode)).filter(Boolean);
}
export function productList(root: any) {
  return array(root.ProductList?.Product ?? root.Productlist?.Product).map(p => ({ key: value(p.NetvisorKey), code: value(p.ProductCode), name: value(p.Name) }));
}
export function productDetail(root: any) {
  const p = root.Product;
  if (!p) throw new Error('NETVISOR_PRODUCT_DETAIL_MISSING');
  const b = p.ProductBaseInformation ?? {};
  return { key: value(b.NetvisorKey), code: value(b.ProductCode), name: value(b.Name), group: value(b.ProductGroup), vatRate: numeric(p.ProductBookKeepingDetails?.DefaultVatPercent) };
}
