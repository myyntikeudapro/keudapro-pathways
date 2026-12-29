// The only write requests to Netvisor in this project: add one sales invoice, one missing customer or one new product, to the
// pinned test host and test company. Nothing is ever edited or deleted there.
// Callers must hold either the release gate (real installments and their customers) or the owner's one-off trial approval.
import { hmacHex, NETVISOR_TEST_HOST, NETVISOR_TEST_ORGANISATION_ID, type NetvisorReadConfig } from './netvisor.ts';

export type PostResult =
  | { kind: 'created'; key: string }
  /** Netvisor answered and refused: nothing was created, so a corrected request may be sent. */
  | { kind: 'rejected'; error: string }
  /** No usable answer: the record may or may not exist. Never send again without checking Netvisor. */
  | { kind: 'uncertain'; error: string };

export const postSalesInvoice = (cfg: NetvisorReadConfig, xml: string, transactionId: string) => postAdd(cfg, 'salesinvoice.nv', xml, transactionId);
/** Creates a customer. Call only after an exact business ID lookup found none and the pending row is written. */
export const postCustomer = (cfg: NetvisorReadConfig, xml: string, transactionId: string) => postAdd(cfg, 'customer.nv', xml, transactionId);

/** Creates a product. Call only for an approved new number that no Netvisor product has, after the pending row is written. */
export const postProduct = (cfg: NetvisorReadConfig, xml: string, transactionId: string) => postAdd(cfg, 'product.nv', xml, transactionId);

async function postAdd(cfg: NetvisorReadConfig, resource: 'salesinvoice.nv' | 'customer.nv' | 'product.nv', xml: string, transactionId: string): Promise<PostResult> {
  const url = `https://${NETVISOR_TEST_HOST}/${resource}?method=add`;
  const timestamp = new Date().toISOString().replace('T', ' ').replace('Z', '').slice(0, 23);
  const timestampUnix = String(Math.floor(Date.now() / 1000));
  const org = NETVISOR_TEST_ORGANISATION_ID;
  const mac = await hmacHex(`${cfg.customerKey}&${cfg.partnerKey}`, [url, cfg.sender, cfg.customerId, timestamp, 'FI', org, transactionId, timestampUnix, cfg.customerKey, cfg.partnerKey].join('&'));
  let res: Response; let text: string;
  try {
    res = await cfg.fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000), body: xml,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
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
    text = await res.text();
  } catch { return { kind: 'uncertain', error: 'NETVISOR_NO_RESPONSE' }; }
  const ok = /<Status>\s*OK\s*<\/Status>/i.test(text);
  const key = text.match(/<InsertedDataIdentifier>\s*(\d+)\s*<\/InsertedDataIdentifier>/)?.[1] ?? null;
  if (res.ok && ok && key) return { kind: 'created', key };
  const failed = /<Status>\s*FAILED\s*<\/Status>/i.test(text);
  // Netvisor's own short reason, with anything that looks like an address or a long number removed.
  const raw = (text.match(/<Status>\s*FAILED\s*<\/Status>\s*<Status>([^<]{0,300})<\/Status>/i)?.[1] ?? text.match(/<Status>\s*FAILED\s*<\/Status>\s*([^<]{1,300})/i)?.[1] ?? '').trim();
  const safe = raw.replace(/[\w.+-]+@[\w.-]+/g, '[poistettu]').replace(/\d{7,}/g, '[poistettu]').slice(0, 180);
  if (failed && res.status < 500) return { kind: 'rejected', error: safe || `HTTP ${res.status}` };
  return { kind: 'uncertain', error: res.status >= 500 ? `HTTP ${res.status}` : 'NETVISOR_ANSWER_UNCLEAR' };
}
