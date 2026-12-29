// Phase 3a: count-only GET probe against the real company. No POST exists here; nothing is written to
// Netvisor or the database, and no customer, product or invoice content leaves this module.
import { assertNetvisorReadEndpoint, hmacHex } from './netvisor.ts';

export const NETVISOR_PRODUCTION_HOST = 'integration.netvisor.fi';
/** Keuda Koulutuspalvelut Oy; any other organisation is never addressed. */
export const NETVISOR_PRODUCTION_ORGANISATION_ID = '2764396-2';
export const PRODUCTION_PROBES = [
  { name: 'asiakkaat', endpoint: 'customerlist.nv', tag: 'Customer' },
  { name: 'tuotteet', endpoint: 'productlist.nv', tag: 'Product' },
  { name: 'myyntilaskut', endpoint: 'salesinvoicelist.nv?listtype=draftandinvoice', tag: 'SalesInvoice' },
] as const;

export type ProductionReadConfig = { sender: string; customerId: string; customerKey: string; partnerId: string; partnerKey: string; partnerSource: 'tuotanto' | 'testiympäristö'; fetch: typeof fetch };

/** Production user keys are separate secrets, so the test company's keys are never sent to the real company. */
export function readProductionReadConfig(env: (k: string) => string | undefined, transport: typeof fetch): { cfg: ProductionReadConfig | null; missing: string[] } {
  const read = (n: string) => env(n)?.trim() || undefined;
  const customerId = read('NETVISOR_PROD_CUSTOMER_ID'), customerKey = read('NETVISOR_PROD_CUSTOMER_KEY');
  const prodPartner = read('NETVISOR_PROD_PARTNER_ID'), prodPartnerKey = read('NETVISOR_PROD_PARTNER_KEY');
  const usesProdPartner = !!prodPartner && !!prodPartnerKey;
  const partnerId = usesProdPartner ? prodPartner : read('NETVISOR_PARTNER_ID');
  const partnerKey = usesProdPartner ? prodPartnerKey : read('NETVISOR_PARTNER_KEY');
  const missing = [!customerId && 'NETVISOR_PROD_CUSTOMER_ID', !customerKey && 'NETVISOR_PROD_CUSTOMER_KEY', !partnerId && 'NETVISOR_PARTNER_ID', !partnerKey && 'NETVISOR_PARTNER_KEY'].filter(Boolean) as string[];
  if (!customerId || !customerKey || !partnerId || !partnerKey) return { cfg: null, missing };
  return { cfg: { sender: 'KeudaPRO-tyotila', customerId, customerKey, partnerId, partnerKey, partnerSource: usesProdPartner ? 'tuotanto' : 'testiympäristö', fetch: transport }, missing: [] };
}

export type ProbeResult = { name: string; ok: boolean; httpStatus: number | null; count: number | null; error: string | null };

export async function productionReadProbe(cfg: ProductionReadConfig, probe: (typeof PRODUCTION_PROBES)[number], transactionId: string): Promise<ProbeResult> {
  assertNetvisorReadEndpoint(probe.endpoint);
  const url = `https://${NETVISOR_PRODUCTION_HOST}/${probe.endpoint}`;
  const timestamp = new Date().toISOString().replace('T', ' ').replace('Z', '').slice(0, 23);
  const timestampUnix = String(Math.floor(Date.now() / 1000));
  const org = NETVISOR_PRODUCTION_ORGANISATION_ID;
  const parts = [url, cfg.sender, cfg.customerId, timestamp, 'FI', org, transactionId, timestampUnix, cfg.customerKey, cfg.partnerKey];
  try {
    const mac = await hmacHex(`${cfg.customerKey}&${cfg.partnerKey}`, parts.join('&'));
    const res = await cfg.fetch(url, {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(25000),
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
    const statusOk = /<Status>\s*OK\s*<\/Status>/i.test(text);
    const ok = res.ok && statusOk;
    // Only a short status text survives; emails and long numbers are removed so no key or business data is echoed.
    const raw = text.match(/<Status>\s*FAILED\s*<\/Status>\s*(?:<[^>]+>)?([^<]{0,200})/i)?.[1]?.trim() ?? null;
    const safe = raw ? raw.replace(/[\w.+-]+@[\w.-]+/g, '[poistettu]').replace(/\d{5,}/g, '[poistettu]').replace(/[0-9A-Fa-f]{16,}/g, '[poistettu]').trim() : null;
    return { name: probe.name, ok, httpStatus: res.status, count: ok ? (text.match(new RegExp(`<${probe.tag}[\\s>/]`, 'g')) ?? []).length : null, error: ok ? null : (safe || `HTTP ${res.status}`) };
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    return { name: probe.name, ok: false, httpStatus: null, count: null, error: m.startsWith('NETVISOR_') ? m : 'NETVISOR_CONNECTION_ERROR' };
  }
}
