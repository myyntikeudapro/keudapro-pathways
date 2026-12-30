// @vitest-environment node
// Phase 3a rules: the real-company probe only reads, only counts, and never borrows the test company's user keys.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { PRODUCTION_PROBES, productionProductList, productionReadProbe, readProductionReadConfig } from '../../supabase/functions/_shared/netvisor/productionRead';

const env = (v: Record<string, string>) => (k: string) => v[k];
const testKeys = { NETVISOR_CUSTOMER_ID: 'testUser', NETVISOR_CUSTOMER_KEY: 'testKey', NETVISOR_PARTNER_ID: 'tp', NETVISOR_PARTNER_KEY: 'tpk' };

describe('Netvisor phase 3a: read probe of the real company', () => {
  it('contains no write request', () => {
    for (const f of ['supabase/functions/_shared/netvisor/productionRead.ts', 'supabase/functions/netvisor-production-read/index.ts']) {
      const code = readFileSync(f, 'utf8');
      expect(code).not.toMatch(/method:\s*'(POST|PUT|DELETE|PATCH)'/);
      expect(code).not.toMatch(/method=add|\.insert\(|\.update\(|\.rpc\(/);
    }
  });
  it('refuses to run with only the test company user keys', () => {
    const r = readProductionReadConfig(env(testKeys), fetch);
    expect(r.cfg).toBeNull();
    expect(r.missing).toEqual(['NETVISOR_PROD_CUSTOMER_ID', 'NETVISOR_PROD_CUSTOMER_KEY']);
  });
  it('falls back to the test partner only for the partner id and says so', () => {
    const base = { ...testKeys, NETVISOR_PROD_CUSTOMER_ID: 'u', NETVISOR_PROD_CUSTOMER_KEY: 'k' };
    expect(readProductionReadConfig(env(base), fetch).cfg).toMatchObject({ customerId: 'u', customerKey: 'k', partnerId: 'tp', partnerSource: 'testiympäristö' });
    expect(readProductionReadConfig(env({ ...base, NETVISOR_PROD_PARTNER_ID: 'pp', NETVISOR_PROD_PARTNER_KEY: 'ppk' }), fetch).cfg).toMatchObject({ partnerId: 'pp', partnerKey: 'ppk', partnerSource: 'tuotanto' });
  });
  it('reads with GET from the real company only and returns a count, not content', async () => {
    const t = vi.fn(async () => new Response('<Root><ResponseStatus><Status>OK</Status></ResponseStatus><Customerlist><Customer><Name>Salainen Oy</Name></Customer><Customer/></Customerlist></Root>'));
    const cfg = readProductionReadConfig(env({ ...testKeys, NETVISOR_PROD_CUSTOMER_ID: 'u', NETVISOR_PROD_CUSTOMER_KEY: 'k' }), t as unknown as typeof fetch).cfg!;
    const r = await productionReadProbe(cfg, PRODUCTION_PROBES[0], 'tx');
    expect(r).toEqual({ name: 'asiakkaat', ok: true, httpStatus: 200, count: 2, error: null });
    const [url, o] = t.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://integration.netvisor.fi/customerlist.nv');
    expect(o.method).toBe('GET');
    expect((o.headers as Record<string, string>)['X-Netvisor-Organisation-ID']).toBe('2764396-2');
    expect(JSON.stringify(r)).not.toContain('Salainen');
  });
  it('reports a refusal without keys or long numbers', async () => {
    const t = vi.fn(async () => new Response('<Root><ResponseStatus><Status>FAILED</Status><Status>AUTHENTICATION_FAILED :: Partner 1234567 key 0123456789ABCDEF0123</Status></ResponseStatus></Root>', { status: 401 }));
    const cfg = readProductionReadConfig(env({ ...testKeys, NETVISOR_PROD_CUSTOMER_ID: 'u', NETVISOR_PROD_CUSTOMER_KEY: 'k' }), t as unknown as typeof fetch).cfg!;
    const r = await productionReadProbe(cfg, PRODUCTION_PROBES[1], 'tx');
    expect(r.ok).toBe(false);
    expect(r.httpStatus).toBe(401);
    expect(r.error).toContain('AUTHENTICATION_FAILED');
    expect(r.error).not.toMatch(/1234567|0123456789ABCDEF/);
  });
  it('3c: reads the product list with one GET and returns only key, code and name as text', async () => {
    const t = vi.fn(async () => new Response('<Root><ResponseStatus><Status>OK</Status></ResponseStatus><ProductList><Product><NetvisorKey>7</NetvisorKey><ProductCode>09</ProductCode><Name>Kurssi &amp; testi</Name><UnitPrice>120,00</UnitPrice></Product><Product><NetvisorKey>8</NetvisorKey><ProductCode>Tilavuokra</ProductCode><Name>Tila</Name></Product></ProductList></Root>'));
    const cfg = readProductionReadConfig(env({ ...testKeys, NETVISOR_PROD_CUSTOMER_ID: 'u', NETVISOR_PROD_CUSTOMER_KEY: 'k' }), t as unknown as typeof fetch).cfg!;
    const r = await productionProductList(cfg, 'tx');
    expect(r).toEqual({ ok: true, httpStatus: 200, error: null, products: [{ key: '7', code: '09', name: 'Kurssi & testi' }, { key: '8', code: 'Tilavuokra', name: 'Tila' }] });
    expect(t).toHaveBeenCalledTimes(1);
    const [url, o] = t.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://integration.netvisor.fi/productlist.nv');
    expect(o.method).toBe('GET');
  });
  it('3c: a refused product read returns no products', async () => {
    const t = vi.fn(async () => new Response('<Root><ResponseStatus><Status>FAILED</Status><Status>Ei oikeutta</Status></ResponseStatus></Root>', { status: 403 }));
    const cfg = readProductionReadConfig(env({ ...testKeys, NETVISOR_PROD_CUSTOMER_ID: 'u', NETVISOR_PROD_CUSTOMER_KEY: 'k' }), t as unknown as typeof fetch).cfg!;
    expect(await productionProductList(cfg, 'tx')).toMatchObject({ ok: false, httpStatus: 403, products: [] });
  });
});
