// Product codes against Netvisor: status and a free-number proposal for staff; approving a number, creating a new
// product and linking an existing one for admins only. Only a product with an approved new number (602 or above) is
// ever created; codes 1–601 already exist in Netvisor and are matched, never created, edited or renumbered here.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { netvisorReadRoot, type NetvisorReadConfig } from '../_shared/netvisor/netvisor.ts';
import { productDetail, productList } from '../_shared/netvisor/netvisorReadback.ts';
import { postProduct } from '../_shared/netvisor/netvisorWrite.ts';
import { buildProduct, buildProductXml, codeState, isNewCode, linkFingerprint, nextFreeCode, productFingerprint, productMismatches, type NvProduct, type ProductSource } from '../_shared/netvisor/product.ts';
import { NETVISOR_VAT_RATE } from '../_shared/netvisor/invoice.ts';

export type ProductCtx = {
  admin: SupabaseClient; cfg: NetvisorReadConfig | null; userId: string;
  env: { environment: 'test'; organisation: string; transferOpen: boolean; isAdmin: boolean; host: string };
};
const tx = () => crypto.randomUUID();
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const rpcError = (m: string | undefined, prefix: string) => m?.match(new RegExp(`${prefix}_[A-Z_]+`))?.[0] ?? '';

async function source(ctx: ProductCtx, productId: string) {
  const { data: p, error } = await ctx.admin.from('cat_products').select('id,name,product_code,netvisor_product_code,approved_code,invoicer,status,category_id').eq('id', productId).maybeSingle();
  if (error) throw new Error('NETVISOR_SOURCE_READ_FAILED');
  if (!p) return null;
  const [link, codes, vat, category] = await Promise.all([
    ctx.admin.from('crm_netvisor_products').select('id,state,product_code,netvisor_key,last_error,started_at').eq('product_id', p.id).eq('environment', ctx.env.environment).eq('organisation_id', ctx.env.organisation).maybeSingle(),
    workspaceCodes(ctx.admin),
    ctx.admin.from('crm_vat_rates').select('rate').eq('active', true).eq('kind', 'yleinen').maybeSingle(),
    p.category_id ? ctx.admin.from('cat_categories').select('name').eq('id', p.category_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  if (link.error || codes.error || vat.error) throw new Error('NETVISOR_SOURCE_READ_FAILED');
  return { product: p as ProductSource & { category_id: string | null }, link: link.data, workspaceCodes: codes.data, vatRate: vat.data ? Number(vat.data.rate) : NETVISOR_VAT_RATE, group: category.data?.name ?? '' };
}
/** Every workspace code, even when the register grows beyond a Data API page. */
async function workspaceCodes(admin: SupabaseClient) {
  const codes: string[] = []; let offset = 0;
  while (true) {
    const r = await admin.from('cat_products').select('id,product_code').not('product_code', 'is', null).order('id').range(offset, offset + 499);
    if (r.error) return { data: codes, error: r.error };
    if (!r.data?.length) break;
    codes.push(...r.data.map(c => c.product_code as string)); offset += r.data.length;
  }
  return { data: codes, error: null };
}
/** Every Netvisor product that has a code. */
const netvisorProducts = async (cfg: NetvisorReadConfig): Promise<NvProduct[]> => productList(await netvisorReadRoot(cfg, 'productlist.nv', tx())).filter(p => p.code);

/** What a person needs to decide about one product's code. Reads only. */
export async function productStatus(ctx: ProductCtx, productId: string) {
  const s = await source(ctx, productId);
  if (!s) return { ...ctx.env, outcome: 'not_found' };
  const p = s.product; const severa = !!p.netvisor_product_code;
  const base = { ...ctx.env, product: { id: p.id, name: p.name, code: p.product_code, severa, archived: p.status === 'arkistoitu' }, link: s.link ? { state: s.link.state, code: s.link.product_code } : null };
  if (!ctx.cfg) return { ...base, state: 'unavailable' };
  let nv: NvProduct[];
  try { nv = await netvisorProducts(ctx.cfg); } catch { return { ...base, state: 'unavailable' }; }
  const cs = codeState(p, nv);
  const fresh = isNewCode(p.product_code) && !severa;
  const linked = s.link?.state === 'verified' && s.link.product_code === p.product_code;
  const state = linked ? (cs.state === 'free' ? 'linked_missing' : 'linked') : cs.state;
  const canRenumber = !s.link && !severa && p.status !== 'arkistoitu' && (cs.state === 'no_code' || (cs.state === 'other_name' && fresh));
  const c = buildProduct(p, s.group || 'x', s.vatRate);
  return {
    ...base, state, netvisorName: cs.matches.length === 1 ? cs.matches[0].name : null,
    proposal: canRenumber ? nextFreeCode(s.workspaceCodes, nv.map(x => x.code)) : null,
    create: state === 'free' && fresh ? { draft: { ...c.draft, group: s.group }, blockers: c.blockers, hash: await sha256(productFingerprint(c.draft)), pending: s.link?.state === 'pending' } : null,
    linkOffer: cs.state === 'other_name' && fresh && !s.link ? { name: cs.matches[0].name, hash: await sha256(linkFingerprint(p.id, p.product_code!, cs.matches[0])) } : null,
  };
}

/** Approves exactly the number proposed right now: the next number from 602 free both in the workspace and in Netvisor. */
export async function assignCode(ctx: ProductCtx, productId: string, code: string, expected: string) {
  const s = await source(ctx, productId);
  if (!s) return { ...ctx.env, outcome: 'not_found' };
  if (!ctx.cfg) return { ...ctx.env, outcome: 'unavailable' };
  const nv = await netvisorProducts(ctx.cfg);
  const cs = codeState(s.product, nv);
  const allowed = !s.link && !s.product.netvisor_product_code && (cs.state === 'no_code' || (cs.state === 'other_name' && isNewCode(s.product.product_code)));
  if (!allowed || (s.product.product_code ?? '') !== expected || nextFreeCode(s.workspaceCodes, nv.map(x => x.code)) !== code) return { ...ctx.env, outcome: 'changed' };
  const r = await ctx.admin.rpc('cat_product_assign_code', { p_product: productId, p_actor: ctx.userId, p_code: code, p_expected: expected });
  if (r.error) { const m = rpcError(r.error.message, 'CAT_PRODUCT'); return { ...ctx.env, outcome: m === 'CAT_PRODUCT_CODE_TAKEN' || m === 'CAT_PRODUCT_CHANGED' ? 'changed' : 'failed' }; }
  return { ...ctx.env, outcome: 'code_assigned', code };
}

const begin = (ctx: ProductCtx, productId: string, snapshot: unknown, hash: string) =>
  ctx.admin.rpc('crm_netvisor_product_begin', { p_product: productId, p_actor: ctx.userId, p_snapshot: snapshot, p_hash: hash, p_environment: ctx.env.environment, p_organisation: ctx.env.organisation });
const finish = (ctx: ProductCtx, id: string, outcome: string, key: string | null, error: string | null) =>
  ctx.admin.rpc('crm_netvisor_product_finish', { p_id: id, p_actor: ctx.userId, p_outcome: outcome, p_key: key, p_error: error });
const beginOutcome = (m: string | undefined) => { const c = rpcError(m, 'NETVISOR'); return c === 'NETVISOR_PRODUCT_IN_PROGRESS' ? 'product_in_progress' : c === 'NETVISOR_PRODUCT_EXISTS' ? 'product_exists' : 'failed'; };

/** Creates the previewed product in Netvisor behind the release gate, then reads it back. */
export async function createProduct(ctx: ProductCtx, productId: string, group: string, hash: string) {
  const s = await source(ctx, productId);
  if (!s) return { ...ctx.env, outcome: 'not_found' };
  const c = buildProduct(s.product, group, s.vatRate);
  if (c.blockers.length) return { ...ctx.env, outcome: 'blocked', productBlockers: c.blockers };
  if (await sha256(productFingerprint(c.draft)) !== hash) return { ...ctx.env, outcome: 'changed' };
  if (!ctx.env.transferOpen) return { ...ctx.env, outcome: 'closed' };
  if (!ctx.cfg) return { ...ctx.env, outcome: 'unavailable' };
  const cfg = ctx.cfg;
  // Netvisor accepts a repeated code, so the code must be free at this moment.
  const cs = codeState(s.product, await netvisorProducts(cfg));
  if (cs.state !== 'free') {
    if (cs.state === 'match' && s.link?.state === 'pending') await finish(ctx, s.link.id, 'verified', cs.matches[0].key, null);
    return { ...ctx.env, outcome: cs.state === 'match' ? 'product_exists' : 'product_code_taken' };
  }
  const begun = await begin(ctx, productId, c.draft, hash);
  if (begun.error) return { ...ctx.env, outcome: beginOutcome(begun.error.message) };
  const id = begun.data as string;
  // From here the pending row exists: an unrecorded or unclear outcome keeps blocking a second creation for five minutes.
  let outcome = 'uncertain'; let key: string | null = null; let error: string | null = 'NETVISOR_NO_RESPONSE'; let mismatches: string[] = [];
  try {
    const sent = await postProduct(cfg, buildProductXml(c.draft), id);
    if (sent.kind === 'rejected') { outcome = 'rejected'; error = sent.error; }
    else if (sent.kind === 'uncertain') { error = sent.error; }
    else {
      key = sent.key; outcome = 'verified'; error = 'NETVISOR_READBACK_FAILED';
      const d = productDetail(await netvisorReadRoot(cfg, `getproduct.nv?id=${key}`, tx()));
      mismatches = d.key === key ? productMismatches(d, c.draft) : ['tunniste'];
      error = mismatches.length ? `NETVISOR_READBACK_MISMATCH: ${mismatches.join(', ')}` : null;
    }
  } catch { /* a created product stays recorded with its read-back note; otherwise the row stays pending */ }
  const saved = await finish(ctx, id, outcome, key, error);
  if (saved.error) { console.error('netvisor-invoice: product outcome not recorded'); return { ...ctx.env, outcome: 'product_uncertain' }; }
  return { ...ctx.env, outcome: outcome === 'verified' ? (error ? 'product_check' : 'product_created') : outcome === 'rejected' ? 'product_rejected' : 'product_uncertain', code: c.draft.code, error: outcome === 'rejected' ? error : null, mismatches };
}

/** Records an admin's decision that the Netvisor product already using this number is this product. Writes nothing to Netvisor. */
export async function linkProduct(ctx: ProductCtx, productId: string, hash: string) {
  const s = await source(ctx, productId);
  if (!s) return { ...ctx.env, outcome: 'not_found' };
  if (!ctx.cfg) return { ...ctx.env, outcome: 'unavailable' };
  const cs = codeState(s.product, await netvisorProducts(ctx.cfg));
  if (cs.state !== 'other_name' || !isNewCode(s.product.product_code) || s.product.netvisor_product_code || s.link
      || await sha256(linkFingerprint(productId, s.product.product_code!, cs.matches[0])) !== hash) return { ...ctx.env, outcome: 'changed' };
  const nv = cs.matches[0];
  const begun = await begin(ctx, productId, { linked: true, code: s.product.product_code, name: s.product.name, netvisorKey: nv.key, netvisorName: nv.name }, hash);
  if (begun.error) return { ...ctx.env, outcome: beginOutcome(begun.error.message) };
  const saved = await finish(ctx, begun.data as string, 'verified', nv.key, null);
  return { ...ctx.env, outcome: saved.error ? 'failed' : 'product_linked', code: s.product.product_code };
}
