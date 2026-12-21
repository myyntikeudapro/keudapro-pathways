// @vitest-environment node
// Credential-free rules for the read-only Netvisor step, restored from the development copy. No external calls.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { assertNetvisorReadEndpoint, encodeLatin9, hmacHex, netvisorReadCheck, readNetvisorReadConfig, NETVISOR_TEST_ORGANISATION_ID } from '../../supabase/functions/_shared/netvisor/netvisor';
import { customerList, invoiceDetail, invoiceList, parseNetvisorXml } from '../../supabase/functions/_shared/netvisor/netvisorReadback';
import { netvisorTransferAllowed } from '../../supabase/functions/_shared/netvisor/releaseGate';
import { netvisorCheckText } from '@/lib/netvisorCheck';

const cfg = (t: unknown) => ({ sender: 'S', customerId: 'cid', customerKey: 'ck', partnerId: 'pid', partnerKey: 'pk', fetch: t as typeof fetch });
const wrap = (xml: string) => `<Root><ResponseStatus><Status>OK</Status></ResponseStatus>${xml}</Root>`;

describe('Netvisor step 1: read-only test company', () => {
  it('keeps invoice transfer closed regardless of credentials', () => {
    expect(netvisorTransferAllowed()).toBe(false);
  });
  it('contains no write request in the helper or the check function', () => {
    for (const f of ['supabase/functions/_shared/netvisor/netvisor.ts', 'supabase/functions/netvisor-check/index.ts']) {
      const code = readFileSync(f, 'utf8');
      expect(code).not.toMatch(/method:\s*'(POST|PUT|DELETE|PATCH)'/);
      expect(code).not.toMatch(/method=add|integration\.netvisor\.fi/);
    }
  });
  it('matches an independent ISO-8859-15 HMAC vector', async () => {
    expect(await hmacHex('TestiÄ&Avain€', 'Jyväskylä €')).toBe('c4750f1f49a31b635944d1b69314c8e67e574f1e35ae36fd538f74cda9b62834');
  });
  it('reproduces the example signature in Netvisor\'s own authentication guide', async () => {
    const key = '7CD680E89E880553358BC07CD28B0EE2&7F94228D149A96B2F25E3EDAD55096E1';
    const msg = `https://isvapi.netvisor.fi/accounting.nv&ClientName&Integration user identifier&2026-10-20 18:00:00.000&FI&1967543-8&123456&1792519200&${key}`;
    expect(await hmacHex(key, msg)).toBe('4e906334b43c7b9184f782cb0d561e316f059ecdc161305db80470f355e221d6');
  });
  it('rejects characters the signature encoding cannot carry', () => {
    expect([...encodeLatin9('ä€')]).toEqual([228, 164]);
    expect(() => encodeLatin9('😀')).toThrow('NETVISOR_MAC_UNSUPPORTED_CHARACTER');
  });
  it('reads the customer list with GET from the test host and test company only', async () => {
    const t = vi.fn(async () => new Response(wrap('<Customerlist><Customer><Name>X</Name></Customer><Customer/></Customerlist>')));
    const r = await netvisorReadCheck(cfg(t), 'customerlist.nv', 'tx1');
    expect(r).toEqual({ ok: true, httpStatus: 200, customerCount: 2, error: null });
    const [url, o] = t.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://isvapi.netvisor.fi/customerlist.nv');
    expect(o.method).toBe('GET'); expect(o.body).toBeUndefined(); expect(o.redirect).toBe('error');
    const h = new Headers(o.headers);
    expect(h.get('X-Netvisor-Organisation-ID')).toBe('4715299-2');
    expect(NETVISOR_TEST_ORGANISATION_ID).toBe('4715299-2');
    const parts = [url, 'S', 'cid', h.get('X-Netvisor-Authentication-Timestamp'), 'FI', '4715299-2', 'tx1', h.get('X-Netvisor-Authentication-TimestampUnix'), 'ck', 'pk'];
    expect(h.get('X-Netvisor-Authentication-MAC')).toBe(await hmacHex('ck&pk', parts.join('&')));
  });
  it('allows only the listed read addresses', async () => {
    for (const e of ['getcustomer.nv?id=9', 'getsalesinvoice.nv?netvisorkey=3', 'salesinvoicelist.nv?listtype=draftandinvoice']) expect(() => assertNetvisorReadEndpoint(e)).not.toThrow();
    for (const e of ['getcustomer.nv?id=9&method=add', 'https://integration.netvisor.fi/customerlist.nv', 'salesinvoice.nv?method=add', 'customer.nv?method=add', 'getcustomer.nv?id=0']) expect(() => assertNetvisorReadEndpoint(e)).toThrow('NETVISOR_ENDPOINT_NOT_ALLOWED');
    const t = vi.fn();
    await expect(netvisorReadCheck(cfg(t), 'salesinvoice.nv?method=add', 'x')).rejects.toThrow('NETVISOR_ENDPOINT_NOT_ALLOWED');
    expect(t).not.toHaveBeenCalled();
  });
  it('reports a failure without keys, emails or long numbers', async () => {
    const t = vi.fn(async () => new Response('<Root><ResponseStatus><Status>FAILED</Status><Status>AUTHENTICATION_FAILED :: a@b.fi 1234567</Status></ResponseStatus></Root>', { status: 403 }));
    const r = await netvisorReadCheck(cfg(t), 'customerlist.nv', 'x');
    expect(r.ok).toBe(false);
    expect(r.error).not.toContain('a@b.fi'); expect(r.error).not.toContain('1234567'); expect(JSON.stringify(r)).not.toContain('ck');
  });
  it('names missing credentials and makes no request without them', () => {
    const t = vi.fn();
    const r = readNetvisorReadConfig((k) => (k === 'NETVISOR_CUSTOMER_ID' ? 'x' : undefined), t as unknown as typeof fetch);
    expect(r.cfg).toBeNull();
    expect(r.missing).toEqual(['NETVISOR_CUSTOMER_KEY', 'NETVISOR_PARTNER_ID', 'NETVISOR_PARTNER_KEY']);
    expect(t).not.toHaveBeenCalled();
  });
  it('rejects entity declarations and malformed replies', () => {
    expect(() => parseNetvisorXml('<!DOCTYPE Root [<!ENTITY a SYSTEM "file:///etc/passwd">]><Root/>')).toThrow();
    expect(() => parseNetvisorXml('<Root>')).toThrow();
  });
  it('reads an invoice by its Netvisor key, number, sum and status', () => {
    const list = invoiceList(parseNetvisorXml(wrap('<SalesInvoiceList><SalesInvoice><NetvisorKey>4</NetvisorKey><InvoiceNumber>2</InvoiceNumber><ReferenceNumber>10016</ReferenceNumber><InvoiceStatus>Unsent</InvoiceStatus></SalesInvoice></SalesInvoiceList>')));
    expect(list).toEqual([{ key: '4', number: '2', reference: '10016', status: 'Unsent' }]);
    const inv = invoiceDetail(parseNetvisorXml(wrap('<SalesInvoice><SalesInvoiceNetvisorKey>4</SalesInvoiceNetvisorKey><SalesInvoiceNumber>2</SalesInvoiceNumber><SalesInvoiceReferencenumber>10016</SalesInvoiceReferencenumber><SalesInvoiceDueDate>2026-11-10</SalesInvoiceDueDate><SalesInvoiceAmount>1255,00</SalesInvoiceAmount><InvoiceStatus>Unsent</InvoiceStatus><InvoicingCustomerName>TESTI-KEUDAPRO-01</InvoicingCustomerName><InvoicingCustomerPostnumber>04200</InvoicingCustomerPostnumber></SalesInvoice>')));
    expect(inv).toMatchObject({ key: '4', number: '2', amountCents: 125500, status: 'Unsent', dueDate: '2026-11-10' });
    expect(inv.customer.postalCode).toBe('04200');
    expect(customerList(parseNetvisorXml(wrap('<Customerlist><Customer><Netvisorkey>9</Netvisorkey><Code>KP-A</Code><Name>TESTI Oy</Name></Customer></Customerlist>')))[0].key).toBe('9');
  });
  it('tells staff in plain words what the check found', () => {
    expect(netvisorCheckText({ ok: false, error: 'NETVISOR_CREDENTIALS_MISSING', missing: ['a', 'b', 'c', 'd'] })).toEqual({ ok: false, text: 'Testitunnuksia ei ole vielä tallennettu (4 puuttuu). Yhteyttä ei yritetty.' });
    expect(netvisorCheckText({ ok: false, httpStatus: 401, error: 'AUTHENTICATION_FAILED :: Integraatioavaimet eivät kelpaa.' }).text).toContain('testiympäristössä');
    expect(netvisorCheckText({ ok: false, error: 'NETVISOR_READ_HTTP_401' }).text).toBe(netvisorCheckText({ ok: false, httpStatus: 401, error: 'AUTHENTICATION_FAILED :: Integraatioavaimet eivät kelpaa.' }).text);
    expect(netvisorCheckText({ ok: false, error: 'NETVISOR_READ_HTTP_403' }).text).toContain('lukuoikeutta');
    expect(netvisorCheckText({ ok: true, customerCount: 3 }).text).toBe('Yhteys testiyritykseen toimii. Asiakkaita rekisterissä: 3.');
    expect(netvisorCheckText({ ok: true, invoice: { number: '2', netvisorKey: '4', status: 'Unsent', amountCents: 125500, reference: '10016', dueDate: '2026-11-10', payer: 'TESTI-KEUDAPRO-01' } }).text).toContain('1\u00a0255,00 €');
  });
});
