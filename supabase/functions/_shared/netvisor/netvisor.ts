// Netvisor read-only helper, restored from the development copy (Remix da2c7d44).
// Step 1 holds only authentication and allow-listed GET reads against the pinned test company.
// It contains no POST: invoice building and transfer arrive later behind releaseGate.ts.
import { parseNetvisorXml } from './netvisorReadback.ts';
export const NETVISOR_TEST_HOST = 'isvapi.netvisor.fi';

export type NetvisorReadConfig = { sender: string; customerId: string; customerKey: string; partnerId: string; partnerKey: string; fetch: typeof fetch };

export function encodeLatin9(value: string): Uint8Array {
  const replacements = new Map([['€', 164], ['Š', 166], ['š', 168], ['Ž', 180], ['ž', 184], ['Œ', 188], ['œ', 189], ['Ÿ', 190]]);
  const displaced = new Set([164, 166, 168, 180, 184, 188, 189, 190]);
  return Uint8Array.from([...value].map(char => {
    const replacement = replacements.get(char);
    if (replacement !== undefined) return replacement;
    const code = char.codePointAt(0);
    if (code === undefined || code > 255 || displaced.has(code)) throw new Error('NETVISOR_MAC_UNSUPPORTED_CHARACTER');
    return code;
  }));
}

export async function hmacHex(key: string, msg: string) {
  const k = await crypto.subtle.importKey('raw', new Uint8Array(encodeLatin9(key)).buffer, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, new Uint8Array(encodeLatin9(msg)).buffer))].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Test company locked for read checks; any other organisation is refused before a request is built. */
export const NETVISOR_TEST_ORGANISATION_ID = '4715299-2';
export const NETVISOR_READ_ENDPOINTS = ['customerlist.nv', 'productlist.nv', 'getcustomer.nv', 'salesinvoicelist.nv', 'getsalesinvoice.nv', 'getproduct.nv'] as const;
export function assertNetvisorReadEndpoint(endpoint: string) {
  const [ep, q = ''] = endpoint.split('?');
  const allowed = (ep === 'customerlist.nv' || ep === 'productlist.nv') ? !q || /^keyword=[\w\- ]{1,40}$/.test(q)
    : ep === 'getcustomer.nv' || ep === 'getproduct.nv' ? /^id=[1-9]\d{0,14}$/.test(q)
    : ep === 'getsalesinvoice.nv' ? /^netvisorkey=[1-9]\d{0,14}$/.test(q)
    : ep === 'salesinvoicelist.nv' ? q === 'listtype=draftandinvoice' : false;
  if (!allowed || endpoint.split('?').length > 2) throw new Error('NETVISOR_ENDPOINT_NOT_ALLOWED');
}

export function readNetvisorReadConfig(env: (k: string) => string | undefined, transport: typeof fetch): { cfg: NetvisorReadConfig | null; missing: string[] } {
  const names = ['NETVISOR_CUSTOMER_ID', 'NETVISOR_CUSTOMER_KEY', 'NETVISOR_PARTNER_ID', 'NETVISOR_PARTNER_KEY'];
  // Pasted credentials often carry a trailing space or line break, which would break the MAC.
  const read = (n: string) => env(n)?.trim();
  const missing = names.filter(n => !read(n));
  if (missing.length) return { cfg: null, missing };
  const [customerId, customerKey, partnerId, partnerKey] = names.map(read);
  if (!customerId || !customerKey || !partnerId || !partnerKey) return { cfg: null, missing: names };
  return { cfg: { sender: env('NETVISOR_SENDER')?.trim() || 'KeudaPRO-testi', customerId, customerKey, partnerId, partnerKey, fetch: transport }, missing: [] };
}

/** Server-only GET; structured callers never return raw XML to the browser. */
async function netvisorReadResponse(cfg: NetvisorReadConfig, endpoint: string, transactionId: string) {
  assertNetvisorReadEndpoint(endpoint);
  const url = `https://${NETVISOR_TEST_HOST}/${endpoint}`;
  const timestamp = new Date().toISOString().replace('T', ' ').replace('Z', '').slice(0, 23);
  const timestampUnix = String(Math.floor(Date.now() / 1000));
  const org = NETVISOR_TEST_ORGANISATION_ID;
  const parts = [url, cfg.sender, cfg.customerId, timestamp, 'FI', org, transactionId, timestampUnix, cfg.customerKey, cfg.partnerKey];
  const mac = await hmacHex(`${cfg.customerKey}&${cfg.partnerKey}`, parts.join('&'));
  const res = await cfg.fetch(url, {
    method: 'GET', redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: {
      'X-Netvisor-Authentication-Sender': cfg.sender,
      'X-Netvisor-Authentication-CustomerId': cfg.customerId,
      'X-Netvisor-Authentication-PartnerId': cfg.partnerId,
      'X-Netvisor-Authentication-Timestamp': timestamp,
      'X-Netvisor-Authentication-TimestampUnix': timestampUnix,
      'X-Netvisor-Authentication-UseHTTPResponseStatusCodes': '1',
      'X-Netvisor-Authentication-TransactionId': transactionId,
      'X-Netvisor-Interface-Language': 'FI',
      'X-Netvisor-Organisation-ID': org,
      'X-Netvisor-Authentication-MAC': mac,
      'X-Netvisor-Authentication-MACHashCalculationAlgorithm': 'HMACSHA256',
    },
  });
  const text = await res.text();
  return { text, res };
}
export async function netvisorReadRoot(cfg: NetvisorReadConfig, endpoint: string, transactionId: string) {
  const { text, res } = await netvisorReadResponse(cfg, endpoint, transactionId);
  if (!res.ok) throw new Error(`NETVISOR_READ_HTTP_${res.status}`);
  return parseNetvisorXml(text);
}
/** Count-only legacy connection check. */
export async function netvisorReadCheck(cfg: NetvisorReadConfig, endpoint: string, transactionId: string) {
  const { text, res } = await netvisorReadResponse(cfg, endpoint, transactionId);
  const statusOk = /<Status>\s*OK\s*<\/Status>/i.test(text);
  // Netvisor error text after <Status>FAILED</Status> is a short code/message; strip anything that looks like data.
  const rawErr = (text.match(/<Status>\s*FAILED\s*<\/Status>\s*([^<]{0,200})/i)?.[1]?.trim() || text.match(/<Status>\s*FAILED\s*<\/Status>\s*<[^>]+>([^<]{0,200})/i)?.[1]) ?? null;
  const safeErr = rawErr ? rawErr.replace(/[\w.+-]+@[\w.-]+/g, '[poistettu]').replace(/\d{5,}/g, '[poistettu]').trim() : null;
  return {
    ok: res.ok && statusOk,
    httpStatus: res.status,
    customerCount: statusOk ? (text.match(/<Customer[\s>/]/g) ?? []).length : null,
    error: res.ok && statusOk ? null : (safeErr || `HTTP ${res.status}`),
  };
}
