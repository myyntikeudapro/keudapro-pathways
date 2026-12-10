// Admin-only, read-only Netvisor check against the pinned test company. No POST exists in this function
// or its helper; invoice transfer stays closed in _shared/netvisor/releaseGate.ts.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { NETVISOR_TEST_HOST, NETVISOR_TEST_ORGANISATION_ID, netvisorReadCheck, netvisorReadRoot, readNetvisorReadConfig } from '../_shared/netvisor/netvisor.ts';
import { invoiceDetail, invoiceList } from '../_shared/netvisor/netvisorReadback.ts';
import { netvisorTransferAllowed } from '../_shared/netvisor/releaseGate.ts';

// Only the synthetic invoice created on 27.10.2026 may be shown; any other payer is refused.
const TEST_INVOICE_NUMBER = '2';
const TEST_PAYER_PREFIX = 'TESTI-KEUDAPRO-01';
const Body = z.object({ action: z.enum(['connection', 'read_test_invoice']) }).strict();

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

  const base = { host: NETVISOR_TEST_HOST, organisation: NETVISOR_TEST_ORGANISATION_ID, transferOpen: netvisorTransferAllowed() };
  const { cfg, missing } = readNetvisorReadConfig((k) => Deno.env.get(k), fetch);
  if (!cfg) return json({ ...base, ok: false, error: 'NETVISOR_CREDENTIALS_MISSING', missing });
  try {
    if (parsed.data.action === 'connection') return json({ ...base, ...(await netvisorReadCheck(cfg, 'customerlist.nv', crypto.randomUUID())) });
    const tx = crypto.randomUUID();
    const hits = invoiceList(await netvisorReadRoot(cfg, 'salesinvoicelist.nv?listtype=draftandinvoice', `${tx}-list`)).filter((i) => i.number === TEST_INVOICE_NUMBER);
    if (hits.length !== 1) return json({ ...base, ok: false, error: hits.length ? 'NETVISOR_INVOICE_NOT_UNIQUE' : 'NETVISOR_INVOICE_NOT_FOUND' });
    const inv = invoiceDetail(await netvisorReadRoot(cfg, `getsalesinvoice.nv?netvisorkey=${hits[0].key}`, `${tx}-detail`));
    if (inv.key !== hits[0].key) return json({ ...base, ok: false, error: 'NETVISOR_INVOICE_KEY_MISMATCH' });
    if (!inv.customer.name.startsWith(TEST_PAYER_PREFIX)) return json({ ...base, ok: false, error: 'NETVISOR_SYNTHETIC_SCOPE_REQUIRED' });
    return json({ ...base, ok: true, invoice: { number: inv.number, netvisorKey: inv.key, status: inv.status, amountCents: inv.amountCents, reference: inv.reference, dueDate: inv.dueDate, payer: inv.customer.name } });
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    console.error('netvisor-check failed:', m.startsWith('NETVISOR_') ? m : 'connection error');
    return json({ ...base, ok: false, error: m.startsWith('NETVISOR_') ? m : 'NETVISOR_CONNECTION_ERROR' });
  }
});
