// VAT rates in force, checked against the Tax Administration's public page. Admin only.
// check: reads the page, compares with the stored rates and logs the check. apply: reads the page again and stores
// exactly what it shows, only when that equals what the admin was shown. Rates never come from the browser.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { parseVeroRates, ratesFingerprint, VERO_RATES_URL } from './parse.ts';

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('check') }).strict(),
  z.object({ action: z.literal('apply'), hash: z.string().regex(/^[0-9a-f]{64}$/) }).strict(),
]);
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Vain POST' }, 405);
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Kirjautuminen vaaditaan' }, 401);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: claims, error: authError } = await admin.auth.getClaims(token);
  const userId = claims?.claims?.sub;
  if (authError || !userId) return json({ error: 'Kirjautuminen vaaditaan' }, 401);
  const { data: roles } = await admin.from('user_roles').select('role').eq('user_id', userId).eq('role', 'admin');
  if (!roles?.length) return json({ error: 'Vain pääkäyttäjä' }, 403);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);

  let found;
  try {
    const res = await fetch(VERO_RATES_URL, { redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KeudaPRO-Tyotila)', 'Accept-Language': 'fi' } });
    found = res.ok ? parseVeroRates(await res.text()) : null;
  } catch { found = null; }
  // The page could not be read as expected: nothing is logged or changed, and a person checks the page.
  if (!found) return json({ outcome: 'unreadable', source: VERO_RATES_URL });
  const hash = await sha256(ratesFingerprint(found));
  if (parsed.data.action === 'apply' && parsed.data.hash !== hash) return json({ outcome: 'changed', found, hash, source: VERO_RATES_URL });
  const saved = await admin.rpc('crm_vat_rates_save', { p_actor: userId, p_found: found, p_apply: parsed.data.action === 'apply' });
  if (saved.error) { console.error('vat-rates: save failed'); return json({ outcome: 'failed' }); }
  const r = saved.data as { differs: boolean; applied: boolean };
  return json({ outcome: r.applied ? 'applied' : r.differs ? 'differs' : 'same', found, hash, source: VERO_RATES_URL });
});
