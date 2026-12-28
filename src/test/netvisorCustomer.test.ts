// @vitest-environment node
// Rules for creating a missing customer in Netvisor. No external calls: the transport is always a stub.
import { describe, expect, it, vi } from 'vitest';
import { buildCustomer, buildCustomerXml, customerFingerprint, customerMismatches, type CustomerSource } from '../../supabase/functions/_shared/netvisor/customer';
import { postCustomer } from '../../supabase/functions/_shared/netvisor/netvisorWrite';
import { netvisorTransferAllowed } from '../../supabase/functions/_shared/netvisor/releaseGate';
import { actionResultText, blockerText, customerBlockerText } from '@/lib/netvisorInvoice';

const unit = (id: string, street: string | null = 'Testikatu 1', postal_code: string | null = '04200', city: string | null = 'Kerava') => ({ id, name: `Yksikkö ${id}`, street, postal_code, city });
const src = (over: Partial<CustomerSource['organization']> = {}, units = [unit('u1')]): CustomerSource => ({ organization: { id: 'org', name: 'TESTI Oy', business_id: '1234567-1', country_code: 'FI', ...over }, units });
const cfg = (t: unknown) => ({ sender: 'S', customerId: 'cid', customerKey: 'ck', partnerId: 'pid', partnerKey: 'pk', fetch: t as typeof fetch });

describe('Netvisor customer creation', () => {
  it('builds the customer from the customer card with its business ID and only address', () => {
    const { draft, blockers } = buildCustomer(src());
    expect(blockers).toEqual([]);
    expect(draft).toEqual({ organizationId: 'org', name: 'TESTI Oy', businessId: '1234567-1', street: 'Testikatu 1', postalCode: '04200', city: 'Kerava', country: 'FI', einvoiceAddress: '', einvoiceOperator: '' });
  });
  it('requires a Finnish business ID and never invents a missing address', () => {
    expect(buildCustomer(src({ business_id: null })).blockers).toContain('NO_BUSINESS_ID');
    expect(buildCustomer(src({ country_code: 'SE' })).blockers).toContain('NO_BUSINESS_ID');
    const none = buildCustomer(src({}, [unit('u1', 'Testikatu 1', null, 'Kerava')]));
    expect(none.blockers).toEqual(['NO_ADDRESS']); expect(none.draft.street).toBe('');
    expect(() => buildCustomerXml(none.draft)).toThrow('NETVISOR_CUSTOMER_ADDRESS_REQUIRED');
  });
  it('asks a person to choose when the customer has several different addresses', () => {
    const s = src({ registry_street: 'Rekisterikatu 2', registry_postal_code: '00100', registry_city: 'Helsinki' }, [unit('u1'), unit('u2'), unit('u3', 'Toinen tie 3', '04400', 'Järvenpää')]);
    const open = buildCustomer(s);
    expect(open.addresses.map(a => a.key)).toEqual(['registry', 'u1', 'u3']);
    expect(open.blockers).toEqual(['CHOOSE_ADDRESS']);
    const chosen = buildCustomer(s, 'u3');
    expect(chosen.blockers).toEqual([]); expect(chosen.draft.city).toBe('Järvenpää');
    expect(buildCustomer(s, 'unknown').blockers).toEqual(['CHOOSE_ADDRESS']);
  });
  it('lets Netvisor assign the customer number and sends no e-invoice or contact details', () => {
    const xml = buildCustomerXml(buildCustomer(src({ name: 'A & B <Oy>' })).draft);
    expect(xml).toContain('<internalidentifier type="automatic"></internalidentifier>');
    expect(xml).toContain('<externalidentifier>1234567-1</externalidentifier>');
    expect(xml).toContain('<name>A &amp; B &lt;Oy&gt;</name>');
    expect(xml).toContain('<isprivatecustomer>0</isprivatecustomer>');
    expect(xml).not.toMatch(/finvoice|email|contact/i);
  });
  it('changes the fingerprint when any previewed detail changes', () => {
    const a = buildCustomer(src()).draft;
    expect(customerFingerprint(a)).toBe(customerFingerprint(buildCustomer(src()).draft));
    expect(customerFingerprint(a)).not.toBe(customerFingerprint({ ...a, street: 'Muu katu 9' }));
  });
  it('reports differences between the created customer and the sent one', () => {
    const d = buildCustomer(src()).draft;
    expect(customerMismatches({ name: 'testi oy', businessId: '1234567-1', address: 'Testikatu 1', postalCode: '04200', city: 'KERAVA' }, d)).toEqual([]);
    expect(customerMismatches({ name: 'Muu Oy', businessId: '7654321-1', address: 'Testikatu 1', postalCode: '04201', city: 'Kerava' }, d)).toEqual(['nimi', 'Y-tunnus', 'osoite']);
  });
  it('posts only an add to the test company and treats an unclear answer as uncertain', async () => {
    const ok = vi.fn(async (_url: string, _init: RequestInit) => new Response('<Root><ResponseStatus><Status>OK</Status></ResponseStatus><Replies><InsertedDataIdentifier>2451</InsertedDataIdentifier></Replies></Root>'));
    expect(await postCustomer(cfg(ok), '<root/>', 'tx')).toEqual({ kind: 'created', key: '2451' });
    expect(String(ok.mock.calls[0][0])).toBe('https://isvapi.netvisor.fi/customer.nv?method=add');
    expect((ok.mock.calls[0][1] as RequestInit).headers).toMatchObject({ 'X-Netvisor-Organisation-ID': '4715299-2' });
    expect((await postCustomer(cfg(async () => { throw new Error('down'); }), '<root/>', 'tx')).kind).toBe('uncertain');
    expect((await postCustomer(cfg(async () => new Response('<Root><ResponseStatus><Status>FAILED</Status><Status>INVALID_DATA</Status></ResponseStatus></Root>', { status: 400 })), '<root/>', 'tx')).kind).toBe('rejected');
  });
  it('stays closed and explains every outcome in plain Finnish', () => {
    expect(netvisorTransferAllowed()).toBe(false);
    expect(customerBlockerText('NO_ADDRESS')).toContain('laskutusosoite');
    expect(blockerText('NETVISOR_CUSTOMER_NOT_FOUND', { missingProducts: [], invoice: { customer: { businessId: '1234567-1' } } as never })).toContain('perusta asiakas alla');
    expect(actionResultText({ outcome: 'customer_created', customerCode: '57' })).toEqual({ ok: true, text: expect.stringContaining('asiakasnumerolla 57') });
    expect(actionResultText({ outcome: 'customer_exists' }).text).toContain('Uutta ei perustettu');
    expect(actionResultText({ outcome: 'customer_uncertain' }).ok).toBe(false);
  });
});


describe('customer e-invoicing details', () => {
  const source = src({ einvoice_address: '003712345671', einvoice_operator: 'ndeaFIHH' });
  it('includes both reviewed fields in the Netvisor customer XML', () => {
    const { draft, blockers } = buildCustomer(source);
    expect(blockers).toEqual([]);
    expect(draft.einvoiceOperator).toBe('NDEAFIHH');
    expect(buildCustomerXml(draft)).toContain('<customerfinvoicedetails><finvoiceaddress>003712345671</finvoiceaddress><finvoiceroutercode>NDEAFIHH</finvoiceroutercode></customerfinvoicedetails>');
  });
  it('requires the pair, rejects overlong or malformed fields, and never sends a partial pair', () => {
    for (const fields of [{ einvoice_address: '003712345671' }, { einvoice_operator: 'NDEAFIHH' }, { einvoice_address: 'X'.repeat(51), einvoice_operator: 'NDEAFIHH' }, { einvoice_address: '<bad>', einvoice_operator: 'NDEAFIHH' }]) {
      const { draft, blockers } = buildCustomer(src(fields));
      expect(blockers).toContain('INVALID_EINVOICE');
      expect(() => buildCustomerXml(draft)).toThrow('NETVISOR_CUSTOMER_EINVOICE_INVALID');
    }
  });
  it('invalidates approval when the address or operator changes', () => {
    const d = buildCustomer(source).draft;
    expect(customerFingerprint(d)).not.toBe(customerFingerprint({ ...d, einvoiceAddress: '003799999999' }));
    expect(customerFingerprint(d)).not.toBe(customerFingerprint({ ...d, einvoiceOperator: 'DABAFIHH' }));
  });
  it('checks the e-invoicing pair on customer readback', () => {
    const d = buildCustomer(source).draft;
    const actual = { name: d.name, businessId: d.businessId!, address: d.street, postalCode: d.postalCode, city: d.city, einvoiceAddress: d.einvoiceAddress, einvoiceOperator: d.einvoiceOperator };
    expect(customerMismatches(actual, d)).toEqual([]);
    expect(customerMismatches({ ...actual, einvoiceOperator: '' }, d)).toEqual(['verkkolaskutiedot']);
    expect(customerMismatches({ ...actual, einvoiceAddress: '003799999999' }, d)).toEqual(['verkkolaskutiedot']);
  });
});
