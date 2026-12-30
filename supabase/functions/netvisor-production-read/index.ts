// Admin-only reads of the real company (Keuda Koulutuspalvelut Oy). GET only; writes nothing to Netvisor or the
// database. 'probe' (3a) returns counts; 'products' (3c) returns product key, code and name for comparison.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { NETVISOR_PRODUCTION_HOST, NETVISOR_PRODUCTION_ORGANISATION_ID, PRODUCTION_PROBES, productionProductList, productionReadProbe, readProductionReadConfig } from '../_shared/netvisor/productionRead.ts';
import { netvisorTransferAllowed } from '../_shared/netvisor/releaseGate.ts';

const Body = z.object({ action: z.enum(['probe', 'products']) }).strict();
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Vain POST' }, 405);
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Kirjautuminen vaaditaan' }, 401);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: claims, error: authError } = await admin.auth.getClaims(token);
  const userId = claims?.claims?.sub;
  if (authError || !userId) return json({ error: 'Kirjautuminen vaaditaan' }, 401);
  const { data: roles } = await admin.from('user_roles').select('role').eq('user_id', userId).eq('role', 'admin').limit(1);
  if (!roles?.length) return json({ error: 'Vain pääkäyttäjä' }, 403);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);

  const base = { host: NETVISOR_PRODUCTION_HOST, organisation: NETVISOR_PRODUCTION_ORGANISATION_ID, transferOpen: netvisorTransferAllowed() };
  const { cfg, missing } = readProductionReadConfig((k) => Deno.env.get(k), fetch);
  if (!cfg) return json({ ...base, ok: false, error: 'NETVISOR_CREDENTIALS_MISSING', missing });
  const tx = crypto.randomUUID();
  if (parsed.data.action === 'products') {
    const r = await productionProductList(cfg, tx);
    console.log('netvisor-production-read: products', r.ok ? `ok ${r.products.length}` : r.httpStatus ?? 'err');
    return json({ ...base, ok: r.ok, httpStatus: r.httpStatus, error: r.error, products: r.products });
  }
  const results = [];
  for (const [i, probe] of PRODUCTION_PROBES.entries()) results.push(await productionReadProbe(cfg, probe, `${tx}-${i}`));
  console.log('netvisor-production-read:', results.map((r) => `${r.name}=${r.ok ? 'ok' : r.httpStatus ?? 'err'}`).join(' '));
  return json({ ...base, ok: results.every((r) => r.ok), partnerSource: cfg.partnerSource, results });
});
