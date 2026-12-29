// Pure rules for creating one missing customer in Netvisor from the workspace's customer card.
// No network, no Deno APIs: the edge function and the tests share this file, and the browser imports only its types.
// An existing Netvisor customer is never edited from here: there is no update request in this project.
import { nvText } from './text.ts';
export type CustomerBlocker = 'NO_NAME' | 'NO_BUSINESS_ID' | 'NO_ADDRESS' | 'CHOOSE_ADDRESS' | 'INVALID_EINVOICE';
export type CustomerAddress = { key: string; label: string; street: string; postalCode: string; city: string };
export type CustomerDraft = { organizationId: string; name: string; businessId: string | null; street: string; postalCode: string; city: string; country: 'FI'; einvoiceAddress?: string; einvoiceOperator?: string };
export type CustomerSource = {
  organization: { id: string; name: string; business_id: string | null; country_code?: string | null; registry_street?: string | null; registry_postal_code?: string | null; registry_city?: string | null; einvoice_address?: string | null; einvoice_operator?: string | null };
  units: { id: string; name: string; street: string | null; postal_code: string | null; city: string | null }[];
};

const clean = (s: string | null | undefined) => nvText(s ?? '').replace(/\s+/g, ' ').trim();
const same = (a: CustomerAddress, b: CustomerAddress) => [a.street, a.postalCode, a.city].join('|').toLocaleLowerCase('fi') === [b.street, b.postalCode, b.city].join('|').toLocaleLowerCase('fi');

/** Complete Finnish addresses only: the registry address first, then each unit's address; duplicates are listed once. */
export function customerAddresses(s: CustomerSource): CustomerAddress[] {
  const all = [
    { key: 'registry', label: 'Kaupparekisterin osoite', street: clean(s.organization.registry_street), postalCode: clean(s.organization.registry_postal_code), city: clean(s.organization.registry_city) },
    ...s.units.map(u => ({ key: u.id, label: clean(u.name) || 'Yksikkö', street: clean(u.street), postalCode: clean(u.postal_code), city: clean(u.city) })),
  ].filter(a => a.street && /^\d{5}$/.test(a.postalCode) && a.city);
  return all.filter((a, n) => all.findIndex(b => same(a, b)) === n);
}

/** The customer exactly as it would be created, and every reason it may not be. Never fills in a missing value. */
export function buildCustomer(s: CustomerSource, addressKey?: string): { draft: CustomerDraft; blockers: CustomerBlocker[]; addresses: CustomerAddress[] } {
  const blockers: CustomerBlocker[] = [];
  const addresses = customerAddresses(s);
  const einvoiceAddress = clean(s.organization.einvoice_address).toUpperCase(); const einvoiceOperator = clean(s.organization.einvoice_operator).toUpperCase();
  if (!validEinvoice(einvoiceAddress, einvoiceOperator)) blockers.push('INVALID_EINVOICE');
  const name = clean(s.organization.name).slice(0, 250);
  const businessId = clean(s.organization.business_id) || null;
  if (!name) blockers.push('NO_NAME');
  if (!businessId || !/^\d{7}-\d$/.test(businessId) || (s.organization.country_code ?? 'FI') !== 'FI') blockers.push('NO_BUSINESS_ID');
  const picked = addressKey ? addresses.find(a => a.key === addressKey) : addresses.length === 1 ? addresses[0] : undefined;
  if (!addresses.length) blockers.push('NO_ADDRESS');
  else if (!picked) blockers.push('CHOOSE_ADDRESS');
  return { blockers, addresses, draft: { organizationId: s.organization.id, name, businessId, street: (picked?.street ?? '').slice(0, 80), postalCode: picked?.postalCode ?? '', city: (picked?.city ?? '').slice(0, 80), country: 'FI', einvoiceAddress, einvoiceOperator } };
}

export const validEinvoice = (address: string, operator: string) => (!address && !operator) || (/^[A-Za-z0-9]{1,50}$/.test(address) && /^[A-Za-z0-9]{1,50}$/.test(operator));

const esc = (s: string) => nvText(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c] ?? c));
export type XmlCustomer = Pick<CustomerDraft, 'name' | 'businessId' | 'street' | 'postalCode' | 'city' | 'country' | 'einvoiceAddress' | 'einvoiceOperator'>;
/** customer.nv?method=add. Netvisor assigns the next free customer number; e-invoice address and operator come from the reviewed customer card. */
export function buildCustomerXml(c: XmlCustomer) {
  if (!c.name || !c.businessId || !/^\d{7}-\d$/.test(c.businessId)) throw new Error('NETVISOR_CUSTOMER_INVALID');
  if (!c.street || !/^\d{5}$/.test(c.postalCode) || !c.city) throw new Error('NETVISOR_CUSTOMER_ADDRESS_REQUIRED');
  if (!validEinvoice(c.einvoiceAddress ?? '', c.einvoiceOperator ?? '')) throw new Error('NETVISOR_CUSTOMER_EINVOICE_INVALID');
  const finvoice = c.einvoiceAddress ? `<customerfinvoicedetails><finvoiceaddress>${esc(c.einvoiceAddress)}</finvoiceaddress><finvoiceroutercode>${esc(c.einvoiceOperator ?? '')}</finvoiceroutercode></customerfinvoicedetails>` : '';
  return `<root><customer><customerbaseinformation>
<internalidentifier type="automatic"></internalidentifier>
<externalidentifier>${esc(c.businessId)}</externalidentifier>
<name>${esc(c.name.slice(0, 250))}</name>
<streetaddress>${esc(c.street.slice(0, 80))}</streetaddress>
<city>${esc(c.city.slice(0, 80))}</city>
<postnumber>${c.postalCode}</postnumber>
<country type="ISO-3166">${c.country}</country>
<isactive>1</isactive>
<isprivatecustomer>0</isprivatecustomer>
</customerbaseinformation>${finvoice}</customer></root>`;
}

const norm = (s: string) => clean(s).toLocaleLowerCase('fi');
const id = (s: string | null) => (s ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
/** Compares what Netvisor stored with what was sent; a difference is shown to a person, never corrected automatically. */
export function customerMismatches(actual: { name: string; businessId: string; address: string; postalCode: string; city: string; einvoiceAddress?: string; einvoiceOperator?: string }, sent: XmlCustomer) {
  const out: string[] = [];
  if (norm(actual.name) !== norm(sent.name)) out.push('nimi');
  if (id(actual.businessId) !== id(sent.businessId)) out.push('Y-tunnus');
  if (norm(actual.address) !== norm(sent.street) || norm(actual.postalCode) !== norm(sent.postalCode) || norm(actual.city) !== norm(sent.city)) out.push('osoite');
  if (sent.einvoiceAddress && (id(actual.einvoiceAddress ?? null) !== id(sent.einvoiceAddress) || id(actual.einvoiceOperator ?? null) !== id(sent.einvoiceOperator ?? null))) out.push('verkkolaskutiedot');
  return out;
}

/** Stable text of the previewed customer, so the customer created is exactly the one a person looked at. */
export const customerFingerprint = (c: CustomerDraft) => JSON.stringify([c.organizationId, c.name, c.businessId, c.street, c.postalCode, c.city, c.country, c.einvoiceAddress ?? '', c.einvoiceOperator ?? '']);
