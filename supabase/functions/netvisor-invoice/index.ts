// Netvisor sales invoices for billing installments: preview for staff; transfer, its follow-up and creating a missing
// customer or a new product for admins only (products.ts). An existing Netvisor customer or product is never edited.
// Host and company stay pinned to the ISV test company (see _shared/netvisor). Real installments are sent only while
// releaseGate.ts is open; the one-off synthetic trial has its own switch below and touches no workspace record.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { z } from 'npm:zod@3.25.76';
import { NETVISOR_TEST_HOST, NETVISOR_TEST_ORGANISATION_ID, netvisorReadRoot, readNetvisorReadConfig, type NetvisorReadConfig } from '../_shared/netvisor/netvisor.ts';
import { customerDetail, customerList, invoiceDetail, invoiceList, productDetail, productList } from '../_shared/netvisor/netvisorReadback.ts';
import { netvisorTransferAllowed } from '../_shared/netvisor/releaseGate.ts';
import { postCustomer, postProduct, postSalesInvoice } from '../_shared/netvisor/netvisorWrite.ts';
import { buildCustomer, buildCustomerXml, customerFingerprint, customerMismatches, type XmlCustomer } from '../_shared/netvisor/customer.ts';
import { assignCode, createProduct, linkProduct, productStatus } from './products.ts';
import { buildProductXml, isNewCode, productMismatches, sameProductName, type ProductDraft } from '../_shared/netvisor/product.ts';
import { buildInvoice, buildSalesInvoiceXml, invoiceFingerprint, invoiceMismatches, referenceFor, validReference, addDays, vatCentsOf, NETVISOR_PAYMENT_TERM_DAYS, NETVISOR_VAT_RATE, type InvoiceBlocker, type InvoiceDraft, type ReadInvoice } from '../_shared/netvisor/invoice.ts';

/** The owner-approved trial ran on 28.12.2026 (test invoice 4, reference 199995, read back without differences). A new trial needs a new approval. */
const TRIAL_OPEN = false;
const TRIAL_REFERENCE = referenceFor(19999);
/** Chain trial (stage 2 of taking Netvisor into use): one invented customer, product and invoice in the test company, each read back.
 *  Fixed content, no client input and no workspace record. The owner-approved run was on 29.12.2026: customer 3, product 999001 (key 8)
 *  and test invoice 5 (reference 199982) were created and read back without differences; the product card read (getproduct.nv) was refused
 *  with 403, so product group and VAT were not compared. A new run needs a new approval. */
const TRIAL_CHAIN_OPEN = false;
/** Rules trial (owner request 30.12.2026): in the test company with invented data, one run. Answers three questions before
 *  production: what a repeated product code does, whether group and sales account can be set through the API, and whether
 *  Netvisor gives an invoice its own reference when none is sent. Product 999002 marks the run, so it cannot repeat.
 *  Ran once on 30.12.2026: the repeated code created a second product (Netvisor does not refuse it), group and account 3000 were
 *  accepted but getproduct.nv answered 403 so they were not read back, and the invoice got reference 599620098 and number 6. */
const TRIAL_RULES_OPEN = false;
const CHAIN_REFERENCE = referenceFor(19998);
// 9999999-2 has a valid check digit but lies far above every issued business ID, so it is no real company.
const CHAIN_CUSTOMER: XmlCustomer = { name: 'TESTI Koeasiakas Oy (Työtilan siirtokoe)', businessId: '9999999-2', street: 'Testikatu 1', postalCode: '04200', city: 'Kerava', country: 'FI', einvoiceAddress: '003799999992', einvoiceOperator: '003721291126' };
const CHAIN_PRODUCT: ProductDraft = { productId: 'trial', code: '999001', name: 'TESTI Koetuote (Työtilan siirtokoe)', group: 'TESTI', unit: 'kpl', vatRate: NETVISOR_VAT_RATE };

const uuid = z.string().uuid();
const nvKey = z.string().regex(/^[1-9]\d{0,14}$/);
const addressKey = z.union([uuid, z.literal('registry')]);
const hex = z.string().regex(/^[0-9a-f]{64}$/);
/** One picked VAT rate per invoice line; the server accepts only rates active in crm_vat_rates. */
const lineVat = z.array(z.number().positive().lt(100)).min(1).max(100);
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('preview'), installmentId: uuid, customerKey: nvKey.optional(), addressKey: addressKey.optional(), lineVat: lineVat.optional() }).strict(),
  z.object({ action: z.literal('createCustomer'), installmentId: uuid, addressKey: addressKey.optional(), hash: z.string().regex(/^[0-9a-f]{64}$/) }).strict(),
  z.object({ action: z.literal('transfer'), installmentId: uuid, customerKey: nvKey, hash: hex, expectedVersion: z.number().int().min(1), lineVat: lineVat.optional() }).strict(),
  z.object({ action: z.literal('productStatus'), productId: uuid }).strict(),
  z.object({ action: z.literal('assignCode'), productId: uuid, code: z.string().regex(/^[0-9]{3,6}$/), expected: z.string().regex(/^[0-9]{0,6}$/) }).strict(),
  z.object({ action: z.literal('createProduct'), productId: uuid, group: z.string().trim().min(1).max(50), hash: hex }).strict(),
  z.object({ action: z.literal('linkProduct'), productId: uuid, hash: hex }).strict(),
  z.object({ action: z.literal('reconcile'), transferId: uuid }).strict(),
  z.object({ action: z.literal('release'), transferId: uuid }).strict(),
  z.object({ action: z.literal('overview') }).strict(),
  z.object({ action: z.literal('trialChain') }).strict(),
  z.object({ action: z.literal('trialRules'), expectInvoices: z.number().int().min(0).max(500) }).strict(),
  z.object({ action: z.literal('trial'), customerKey: nvKey, productCode: z.string().regex(/^[\w\-]{1,40}$/) }).strict(),
]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const tx = () => crypto.randomUUID();
const normId = (s: string) => s.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
const toRead = (root: unknown): ReadInvoice => { const d = invoiceDetail(root); return { key: d.key, number: d.number, reference: d.reference, amountCents: d.amountCents, dueDate: d.dueDate, customerKey: d.customer.key, lines: d.lines }; };

async function load(admin: SupabaseClient, userDb: SupabaseClient, installmentId: string, chosenVat?: number[]) {
  const { data: inst } = await admin.from('crm_billing_installments').select('id,order_id,seq,amount,due_on,payment_status').eq('id', installmentId).maybeSingle();
  if (!inst) return null;
  const { data: order } = await admin.from('crm_orders').select('id,lead_id,organization_id,contact_id,product_id,vat_rate,vat_basis,cancelled_at').eq('id', inst.order_id).maybeSingle();
  if (!order) return null;
  const [org, contact, product, lines, count, lead, transfer, plan, units, link, vat, productLink] = await Promise.all([
    admin.from('crm_organizations').select('id,name,business_id,country_code,registry_street,registry_postal_code,registry_city,einvoice_address,einvoice_operator').eq('id', order.organization_id).maybeSingle(),
    admin.from('crm_contacts').select('name').eq('id', order.contact_id).maybeSingle(),
    order.product_id ? admin.from('cat_products').select('id,name,product_code,netvisor_product_code,invoicer').eq('id', order.product_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    admin.from('crm_order_lines').select('line_no,description,quantity,unit_price,line_type_id').eq('order_id', order.id).order('line_no'),
    admin.from('crm_billing_installments').select('id', { count: 'exact', head: true }).eq('order_id', order.id),
    admin.from('booking_requests').select('project_number,mt_personal').eq('id', order.lead_id).maybeSingle(),
    admin.from('crm_netvisor_transfers').select('id,state,reference,netvisor_key,netvisor_invoice_number,last_error,created_at,verified_at,environment').eq('installment_id', inst.id).maybeSingle(),
    // The caller's own token: the contract's billing readiness comes from the same function the workspace uses.
    userDb.rpc('crm_read_billing_plan', { p_order_id: order.id }),
    admin.from('crm_org_units').select('id,name,street,postal_code,city').eq('organization_id', order.organization_id).is('archived_at', null).order('name').order('id').limit(200),
    admin.from('crm_netvisor_customers').select('id,state,netvisor_key,netvisor_code,last_error,started_at').eq('organization_id', order.organization_id).eq('environment', 'test').eq('organisation_id', NETVISOR_TEST_ORGANISATION_ID).maybeSingle(),
    admin.from('crm_vat_rates').select('rate').eq('active', true),
    order.product_id ? admin.from('crm_netvisor_products').select('state,product_code').eq('product_id', order.product_id).eq('environment', 'test').eq('organisation_id', NETVISOR_TEST_ORGANISATION_ID).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  if (!org.data || org.error || lines.error || lead.error || transfer.error || plan.error || count.error || units.error || link.error || vat.error || productLink.error || !vat.data?.length) throw new Error('NETVISOR_SOURCE_READ_FAILED');
  const typeIds = [...new Set((lines.data ?? []).map(l => l.line_type_id).filter(Boolean))];
  const types = typeIds.length ? (await admin.from('crm_billing_line_types').select('id,netvisor_product_code').in('id', typeIds)).data ?? [] : [];
  const p = plan.data as { plan: { version: number } | null; stale: boolean; cancelled: boolean; today: string };
  const built = buildInvoice({
    installment: inst, installmentCount: count.count ?? 0, order, organization: org.data, contactName: contact.data?.name ?? null, product: product.data,
    lines: (lines.data ?? []).map(l => ({ description: l.description, quantity: l.quantity, unit_price: l.unit_price, typeCode: types.find(t => t.id === l.line_type_id)?.netvisor_product_code ?? null })),
    projectNumber: lead.data?.project_number ?? null, personal: !!lead.data?.mt_personal,
    plan: { exists: !!p.plan, stale: p.stale, cancelled: p.cancelled, today: p.today },
    vat: { active: vat.data.map(v => Number(v.rate)), chosen: chosenVat },
  });
  // The order's own product when it carries a workspace-approved number: only that one can clash with, or be created in, Netvisor.
  const pr = product.data;
  const own = pr && pr.product_code && !pr.netvisor_product_code && isNewCode(pr.product_code) ? { code: pr.product_code as string, name: pr.name as string, linked: productLink.data?.state === 'verified' && productLink.data.product_code === pr.product_code } : null;
  return { ...built, own, version: p.plan?.version ?? 0, transfer: transfer.data, customerSource: { organization: org.data, units: units.data ?? [] }, link: link.data };
}

type Candidate = { key: string; code: string; name: string; einvoiceAddress?: string; einvoiceOperator?: string };
/** Read-only Netvisor checks: the customer by exact business ID and every product code. */
async function findCustomers(cfg: NetvisorReadConfig, businessId: string) {
  const out: Candidate[] = [];
  for (const h of customerList(await netvisorReadRoot(cfg, `customerlist.nv?keyword=${businessId}`, tx())).slice(0, 15)) {
    if (!/^[1-9]\d{0,14}$/.test(h.key)) continue;
    const d = customerDetail(await netvisorReadRoot(cfg, `getcustomer.nv?id=${h.key}`, tx()));
    if (d.key === h.key && normId(d.businessId) === normId(businessId)) out.push({ key: d.key, code: d.code, name: d.name, einvoiceAddress: d.einvoiceAddress, einvoiceOperator: d.einvoiceOperator });
  }
  return out;
}
/** `chosen` is the admin's pick, or the customer this workspace created earlier. */
type Own = { code: string; name: string; linked: boolean } | null;
async function netvisorChecks(cfg: NetvisorReadConfig, invoice: InvoiceDraft, blockers: InvoiceBlocker[], own: Own, chosen?: string) {
  let candidates: Candidate[] = []; const missingProducts: string[] = []; const products: { code: string; name: string | null }[] = [];
  if (!invoice.customer.businessId) return { candidates, missingProducts, products };
  try {
    candidates = await findCustomers(cfg, invoice.customer.businessId);
    const pick = chosen && candidates.some(c => c.key === chosen) ? candidates.find(c => c.key === chosen) : candidates.length === 1 ? candidates[0] : undefined;
    if (!candidates.length) blockers.push('NETVISOR_CUSTOMER_NOT_FOUND');
    else if (!pick) blockers.push('NETVISOR_CUSTOMER_CHOOSE');
    else {
      invoice.customer = { ...invoice.customer, netvisorKey: pick.key, netvisorCode: pick.code, netvisorName: pick.name };
      if (invoice.customer.einvoiceAddress && (normId(pick.einvoiceAddress ?? '') !== normId(invoice.customer.einvoiceAddress) || normId(pick.einvoiceOperator ?? '') !== normId(invoice.customer.einvoiceOperator ?? ''))) blockers.push('NETVISOR_EINVOICE_MISMATCH');
    }
    for (const code of [...new Set(invoice.lines.map(l => l.productCode).filter((c): c is string => !!c))]) {
      const hits = /^[\w\- ]{1,40}$/.test(code) ? productList(await netvisorReadRoot(cfg, `productlist.nv?keyword=${code}`, tx())).filter(p => p.code === code) : [];
      products.push({ code, name: hits.length === 1 ? hits[0].name : null });
      if (!hits.length) missingProducts.push(code);
      else if (hits.length > 1) { if (!blockers.includes('NETVISOR_PRODUCT_DUPLICATE')) blockers.push('NETVISOR_PRODUCT_DUPLICATE'); }
      // A workspace number that Netvisor already uses under another name, and that nobody has confirmed as the same product.
      else if (own && own.code === code && !own.linked && !sameProductName(hits[0].name, own.name)) blockers.push('NETVISOR_PRODUCT_CODE_TAKEN');
    }
    if (missingProducts.length) blockers.push('NETVISOR_PRODUCT_NOT_FOUND');
  } catch { blockers.push('NETVISOR_UNAVAILABLE'); }
  return { candidates, missingProducts, products };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Vain POST' }, 405);
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Kirjautuminen vaaditaan' }, 401);
  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: claims, error: authError } = await admin.auth.getClaims(token);
  const userId = claims?.claims?.sub;
  if (authError || !userId) return json({ error: 'Kirjautuminen vaaditaan' }, 401);
  const { data: roles } = await admin.from('user_roles').select('role').eq('user_id', userId).in('role', ['admin', 'editor']);
  if (!roles?.length) return json({ error: 'Vain henkilökunta' }, 403);
  const isAdmin = roles.some(r => r.role === 'admin');
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const body = parsed.data;
  if (body.action !== 'preview' && body.action !== 'productStatus' && !isAdmin) return json({ error: 'Vain pääkäyttäjä' }, 403);

  const env = { host: NETVISOR_TEST_HOST, organisation: NETVISOR_TEST_ORGANISATION_ID, environment: 'test' as const, transferOpen: netvisorTransferAllowed(), isAdmin };
  const { cfg } = readNetvisorReadConfig((k) => Deno.env.get(k), fetch);
  const userDb = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
  const finish = (id: string, outcome: string, key: string | null, number: string | null, error: string | null) =>
    admin.rpc('crm_netvisor_finish', { p_transfer: id, p_actor: userId, p_outcome: outcome, p_key: key, p_number: number, p_error: error });

  try {
    if (body.action === 'productStatus') return json(await productStatus({ admin, cfg, userId, env }, body.productId));
    if (body.action === 'assignCode') return json(await assignCode({ admin, cfg, userId, env }, body.productId, body.code, body.expected));
    if (body.action === 'createProduct') return json(await createProduct({ admin, cfg, userId, env }, body.productId, body.group, body.hash));
    if (body.action === 'linkProduct') return json(await linkProduct({ admin, cfg, userId, env }, body.productId, body.hash));
    if (body.action === 'createCustomer') {
      const src = await load(admin, userDb, body.installmentId);
      if (!src) return json({ ...env, error: 'NETVISOR_INSTALLMENT_NOT_FOUND' }, 404);
      if (src.transfer || src.blockers.includes('PERSONAL_CASE')) return json({ ...env, outcome: 'blocked' });
      const c = buildCustomer(src.customerSource, body.addressKey);
      if (c.blockers.length) return json({ ...env, outcome: 'blocked', customerBlockers: c.blockers });
      if (await sha256(customerFingerprint(c.draft)) !== body.hash) return json({ ...env, outcome: 'changed' });
      if (!env.transferOpen) return json({ ...env, outcome: 'closed' });
      if (!cfg) return json({ ...env, outcome: 'unavailable' });
      const done = (id: string, outcome: string, key: string | null, code: string | null, error: string | null) =>
        admin.rpc('crm_netvisor_customer_finish', { p_id: id, p_actor: userId, p_outcome: outcome, p_key: key, p_code: code, p_error: error });
      // Never a second card for the same business ID: an existing customer is used as it is.
      const found = await findCustomers(cfg, c.draft.businessId!);
      if (found.length) {
        if (found.length === 1 && src.link?.state === 'pending') await done(src.link.id, 'verified', found[0].key, found[0].code, null);
        return json({ ...env, outcome: 'customer_exists' });
      }
      const begun = await admin.rpc('crm_netvisor_customer_begin', { p_organization: c.draft.organizationId, p_actor: userId, p_snapshot: c.draft, p_hash: body.hash, p_environment: env.environment, p_organisation: env.organisation });
      if (begun.error) { const m = begun.error.message.match(/NETVISOR_[A-Z_]+/)?.[0] ?? ''; return json({ ...env, outcome: m === 'NETVISOR_CUSTOMER_IN_PROGRESS' ? 'customer_in_progress' : m === 'NETVISOR_CUSTOMER_EXISTS' ? 'customer_exists' : 'failed' }); }
      const id = begun.data as string;
      // From here the pending row exists: an unrecorded or unclear outcome keeps blocking a second creation for five minutes.
      let outcome = 'uncertain'; let key: string | null = null; let code: string | null = null; let error: string | null = 'NETVISOR_NO_RESPONSE'; let mismatches: string[] = [];
      try {
        const sent = await postCustomer(cfg, buildCustomerXml(c.draft), id);
        if (sent.kind === 'rejected') { outcome = 'rejected'; error = sent.error; }
        else if (sent.kind === 'uncertain') { error = sent.error; }
        else {
          key = sent.key; outcome = 'verified'; error = 'NETVISOR_READBACK_FAILED';
          const d = customerDetail(await netvisorReadRoot(cfg, `getcustomer.nv?id=${key}`, tx()));
          code = d.code || null;
          mismatches = d.key === key ? customerMismatches(d, c.draft) : ['tunniste'];
          error = mismatches.length ? `NETVISOR_READBACK_MISMATCH: ${mismatches.join(', ')}` : null;
        }
      } catch { /* a created customer stays recorded with its read-back note; otherwise the row stays pending */ }
      const saved = await done(id, outcome, key, code, error);
      if (saved.error) { console.error('netvisor-invoice: customer outcome not recorded'); return json({ ...env, outcome: 'customer_uncertain' }); }
      return json({ ...env, outcome: outcome === 'verified' ? (error ? 'customer_check' : 'customer_created') : outcome === 'rejected' ? 'customer_rejected' : 'customer_uncertain', customerCode: code, error: outcome === 'rejected' ? error : null, mismatches });
    }

    if (body.action === 'preview' || body.action === 'transfer') {
      const src = await load(admin, userDb, body.installmentId, body.lineVat);
      if (!src) return json({ ...env, error: 'NETVISOR_INSTALLMENT_NOT_FOUND' }, 404);
      const { invoice, blockers } = src;
      const hardLocal = blockers.some(b => ['PERSONAL_CASE', 'NO_BUSINESS_ID'].includes(b));
      const checks = src.transfer || hardLocal ? { candidates: [] as Candidate[], missingProducts: [] as string[], products: [] as { code: string; name: string | null }[] }
        : cfg ? await netvisorChecks(cfg, invoice, blockers, src.own, body.customerKey ?? (src.link?.state === 'verified' ? src.link.netvisor_key ?? undefined : undefined)) : (blockers.push('NETVISOR_UNAVAILABLE'), { candidates: [], missingProducts: [], products: [] });
      const hash = await sha256(invoiceFingerprint(invoice));
      if (body.action === 'preview') {
        // Offered only when Netvisor answered and has no customer with this business ID.
        let customerCreate = null;
        if (blockers.includes('NETVISOR_CUSTOMER_NOT_FOUND')) {
          const c = buildCustomer(src.customerSource, body.addressKey);
          customerCreate = { draft: c.draft, blockers: c.blockers, addresses: c.addresses, hash: await sha256(customerFingerprint(c.draft)), pending: src.link?.state === 'pending' };
        }
        return json({ ...env, invoice, blockers, hash, version: src.version, candidates: checks.candidates, missingProducts: checks.missingProducts, products: checks.products, transfer: src.transfer, customerCreate });
      }

      if (src.transfer) return json({ ...env, outcome: 'exists', transfer: src.transfer });
      if (!env.transferOpen) return json({ ...env, outcome: 'closed' });
      if (!cfg) return json({ ...env, outcome: 'blocked', blockers: ['NETVISOR_UNAVAILABLE'] });
      if (blockers.length) return json({ ...env, outcome: 'blocked', blockers });
      if (hash !== body.hash || src.version !== body.expectedVersion) return json({ ...env, outcome: 'changed' });
      const begun = await admin.rpc('crm_netvisor_begin', { p_installment: body.installmentId, p_actor: userId, p_expected_version: body.expectedVersion, p_snapshot: invoice, p_hash: hash, p_environment: env.environment, p_organisation: env.organisation });
      if (begun.error) { const m = begun.error.message.match(/NETVISOR_[A-Z_]+/)?.[0] ?? 'NETVISOR_BEGIN_FAILED'; return json({ ...env, outcome: m === 'NETVISOR_TRANSFER_EXISTS' ? 'exists' : m === 'NETVISOR_BILLING_CHANGED' || m === 'NETVISOR_NOT_DUE' ? 'changed' : 'blocked', error: m }); }
      const { id, reference } = begun.data as { id: string; reference: string };
      // From here the pending row exists: every path below must record an outcome, and an unrecorded one keeps blocking.
      let outcome = 'manual_review'; let key: string | null = null; let number: string | null = null; let error: string | null = 'NETVISOR_NO_RESPONSE'; let mismatches: string[] = [];
      try {
        const sent = await postSalesInvoice(cfg, buildSalesInvoiceXml(invoice, reference), id);
        if (sent.kind === 'rejected') { outcome = 'rejected'; error = sent.error; }
        else if (sent.kind === 'uncertain') { error = sent.error; }
        else {
          key = sent.key; error = 'NETVISOR_READBACK_FAILED';
          const actual = toRead(await netvisorReadRoot(cfg, `getsalesinvoice.nv?netvisorkey=${key}`, tx()));
          mismatches = actual.key === key ? invoiceMismatches(actual, invoice, reference) : ['tunniste'];
          if (mismatches.length) error = `NETVISOR_READBACK_MISMATCH: ${mismatches.join(', ')}`;
          else { outcome = 'verified'; number = actual.number; error = null; }
        }
      } catch { /* outcome stays manual_review */ }
      const saved = await finish(id, outcome, key, number, error);
      if (saved.error) { console.error('netvisor-invoice: outcome not recorded'); return json({ ...env, outcome: 'manual_review', reference, error: 'NETVISOR_OUTCOME_NOT_RECORDED' }); }
      return json({ ...env, outcome, reference, netvisorKey: key, invoiceNumber: number, error, mismatches });
    }

    if (body.action === 'reconcile' || body.action === 'release') {
      if (!cfg) return json({ ...env, outcome: 'unavailable' });
      const { data: t } = await admin.from('crm_netvisor_transfers').select('id,state,reference,snapshot,netvisor_key').eq('id', body.transferId).maybeSingle();
      if (!t) return json({ ...env, outcome: 'not_found' }, 404);
      if (t.state === 'verified') return json({ ...env, outcome: 'verified' });
      const hits = invoiceList(await netvisorReadRoot(cfg, 'salesinvoicelist.nv?listtype=draftandinvoice', tx())).filter(i => i.reference === t.reference || (t.netvisor_key && i.key === t.netvisor_key));
      if (body.action === 'release') {
        // Freed only when Netvisor itself shows no invoice with this reference.
        if (hits.length) return json({ ...env, outcome: 'invoice_exists', reference: t.reference });
        const r = await finish(t.id, 'released', null, null, 'released after check');
        return json({ ...env, outcome: r.error ? (r.error.message.includes('NETVISOR_RELEASE_TOO_EARLY') ? 'too_early' : 'failed') : 'released', reference: t.reference });
      }
      if (hits.length !== 1) return json({ ...env, outcome: hits.length ? 'not_unique' : 'not_in_netvisor', reference: t.reference });
      const actual = toRead(await netvisorReadRoot(cfg, `getsalesinvoice.nv?netvisorkey=${hits[0].key}`, tx()));
      const mismatches = actual.key === hits[0].key ? invoiceMismatches(actual, t.snapshot as InvoiceDraft, t.reference) : ['tunniste'];
      const r = mismatches.length ? await finish(t.id, 'manual_review', actual.key, null, `NETVISOR_READBACK_MISMATCH: ${mismatches.join(', ')}`) : await finish(t.id, 'verified', actual.key, actual.number, null);
      if (r.error) return json({ ...env, outcome: 'failed' });
      return json({ ...env, outcome: mismatches.length ? 'mismatch' : 'verified', reference: t.reference, invoiceNumber: actual.number, mismatches });
    }

    // Test company only below: its own synthetic customers and products, never workspace data.
    if (!cfg) return json({ ...env, outcome: 'unavailable' });
    if (body.action === 'overview') {
      const customers = customerList(await netvisorReadRoot(cfg, 'customerlist.nv', tx())).slice(0, 50);
      const products = productList(await netvisorReadRoot(cfg, 'productlist.nv', tx())).slice(0, 50);
      const invoices = invoiceList(await netvisorReadRoot(cfg, 'salesinvoicelist.nv?listtype=draftandinvoice', tx())).slice(0, 50);
      return json({ ...env, customers, products, invoices, trialOpen: TRIAL_OPEN, trialReference: TRIAL_REFERENCE });
    }
    if (body.action === 'trialChain') {
      if (!TRIAL_CHAIN_OPEN) return json({ ...env, outcome: 'closed' });
      const steps: Record<string, unknown> = {};
      const stop = (outcome: string, error?: string) => json({ ...env, outcome, error, steps });
      // Every step looks first and sends only what is missing, so a repeated run never creates a second record.
      const found = await findCustomers(cfg, CHAIN_CUSTOMER.businessId!);
      if (found.length > 1) return stop('customer_not_unique');
      let customerKey = found[0]?.key ?? null; let customerNew = false;
      if (!customerKey) {
        const sent = await postCustomer(cfg, buildCustomerXml(CHAIN_CUSTOMER), tx());
        if (sent.kind !== 'created') return stop(`customer_${sent.kind}`, sent.error);
        customerKey = sent.key; customerNew = true;
      }
      const cd = customerDetail(await netvisorReadRoot(cfg, `getcustomer.nv?id=${customerKey}`, tx()));
      steps.customer = { sentNow: customerNew, key: customerKey, code: cd.code, name: cd.name, businessId: cd.businessId, einvoiceAddress: cd.einvoiceAddress, einvoiceOperator: cd.einvoiceOperator, mismatches: cd.key === customerKey ? customerMismatches(cd, CHAIN_CUSTOMER) : ['tunniste'] };

      const sameCode = productList(await netvisorReadRoot(cfg, 'productlist.nv', tx())).filter(p => p.code === CHAIN_PRODUCT.code);
      if (sameCode.length > 1) return stop('product_not_unique');
      if (sameCode.length === 1 && !sameProductName(sameCode[0].name, CHAIN_PRODUCT.name)) return stop('product_code_taken');
      let productKey = sameCode[0]?.key ?? null; let productNew = false;
      if (!productKey) {
        const sent = await postProduct(cfg, buildProductXml(CHAIN_PRODUCT), tx());
        if (sent.kind !== 'created') return stop(`product_${sent.kind}`, sent.error);
        productKey = sent.key; productNew = true;
      }
      // The product card read (getproduct.nv) was refused in the 29.12.2026 run: fall back to the product list, which shows code and name only.
      try {
        const pd = productDetail(await netvisorReadRoot(cfg, `getproduct.nv?id=${productKey}`, tx()));
        steps.product = { sentNow: productNew, key: productKey, code: pd.code, name: pd.name, group: pd.group, vatRate: pd.vatRate, mismatches: pd.key === productKey ? productMismatches(pd, CHAIN_PRODUCT) : ['tunniste'] };
      } catch (e) {
        const listed = productList(await netvisorReadRoot(cfg, 'productlist.nv', tx())).filter(p => p.key === productKey);
        const one = listed.length === 1 ? listed[0] : null;
        steps.product = { sentNow: productNew, key: productKey, code: one?.code ?? null, name: one?.name ?? null, detailRead: e instanceof Error && e.message.startsWith('NETVISOR_') ? e.message : 'failed',
          mismatches: !one ? ['tunniste'] : [...(one.code !== CHAIN_PRODUCT.code ? ['tuotekoodi'] : []), ...(sameProductName(one.name, CHAIN_PRODUCT.name) ? [] : ['nimi'])], unchecked: ['tuoteryhmä', 'ALV-kanta'] };
      }

      const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki' }).format(new Date());
      const netC = 10000;
      const chain = { date: day, paymentTermDays: NETVISOR_PAYMENT_TERM_DAYS, dueDate: addDays(day, NETVISOR_PAYMENT_TERM_DAYS), ourReference: 'Projekti TESTI', yourReference: 'TESTI Yhteyshenkilö', freeText: 'KeudaPRO Työtila – keksitty koelasku, ei oikea lasku', privateComment: 'KeudaPRO Työtila · ketjukoe',
        lines: [{ productCode: CHAIN_PRODUCT.code, description: 'TESTI koelasku - Työtilan ketjukoe', quantity: 1, unitNetCents: netC, netCents: netC, vatRate: NETVISOR_VAT_RATE }], grossCents: netC + vatCentsOf(netC, NETVISOR_VAT_RATE), customer: { netvisorKey: customerKey } };
      const earlier = invoiceList(await netvisorReadRoot(cfg, 'salesinvoicelist.nv?listtype=draftandinvoice', tx())).filter(i => i.reference === CHAIN_REFERENCE);
      if (earlier.length > 1) return stop('invoice_not_unique');
      let invoiceKey = earlier[0]?.key ?? null; let invoiceNew = false;
      if (!invoiceKey) {
        const sent = await postSalesInvoice(cfg, buildSalesInvoiceXml(chain, CHAIN_REFERENCE), tx());
        if (sent.kind !== 'created') return stop(`invoice_${sent.kind}`, sent.error);
        invoiceKey = sent.key; invoiceNew = true;
      }
      const root = await netvisorReadRoot(cfg, `getsalesinvoice.nv?netvisorkey=${invoiceKey}`, tx());
      const got = toRead(root); const info = invoiceDetail(root);
      steps.invoice = { sentNow: invoiceNew, ...got, status: info.status, payer: info.customer.name, expectedDueDate: chain.dueDate, expectedGrossCents: chain.grossCents, mismatches: got.key === invoiceKey ? invoiceMismatches(got, chain, CHAIN_REFERENCE) : ['tunniste'] };
      return json({ ...env, outcome: 'chain', steps });
    }
    if (body.action === 'trialRules') {
      if (!TRIAL_RULES_OPEN) return json({ ...env, outcome: 'closed' });
      const steps: Record<string, unknown> = {};
      const stop = (outcome: string, error?: string) => json({ ...env, outcome, error, steps });
      const before = productList(await netvisorReadRoot(cfg, 'productlist.nv', tx()));
      if (before.some(p => p.code === '999002')) return stop('already_run');
      const invoicesBefore = invoiceList(await netvisorReadRoot(cfg, 'salesinvoicelist.nv?listtype=draftandinvoice', tx()));
      if (invoicesBefore.length !== body.expectInvoices) return stop('invoice_count_changed', String(invoicesBefore.length));
      const customers = await findCustomers(cfg, CHAIN_CUSTOMER.businessId!);
      if (customers.length !== 1) return stop('customer_not_unique');

      // 1. New product with an existing group and the default sales account 3000.
      const fresh: ProductDraft = { productId: 'trial', code: '999002', name: 'TESTI Koetuote 2 (ryhmä ja myyntitili)', group: 'TESTI', unit: 'kpl', vatRate: NETVISOR_VAT_RATE };
      const withAccount = buildProductXml(fresh).replace('</defaultvatpercentage>', '</defaultvatpercentage>\n<defaultdomesticaccountnumber>3000</defaultdomesticaccountnumber>');
      let sent = await postProduct(cfg, withAccount, tx());
      const accountAttempt = { kind: sent.kind, error: sent.kind === 'created' ? null : sent.error };
      if (sent.kind === 'uncertain') { steps.newProduct = { accountAttempt }; return stop('product_uncertain', sent.error); }
      let plainAttempt: unknown = null;
      if (sent.kind === 'rejected') {
        sent = await postProduct(cfg, buildProductXml(fresh), tx());
        plainAttempt = { kind: sent.kind, error: sent.kind === 'created' ? null : sent.error };
        if (sent.kind !== 'created') { steps.newProduct = { accountAttempt, plainAttempt }; return stop(`product_${sent.kind}`, sent.error); }
      }
      const freshKey = sent.kind === 'created' ? sent.key : null;
      let detail: unknown;
      try {
        const root = await netvisorReadRoot(cfg, `getproduct.nv?id=${freshKey}`, tx());
        const pd = productDetail(root);
        detail = { code: pd.code, name: pd.name, group: pd.group, vatRate: pd.vatRate, bookkeeping: (root as any).Product?.ProductBookKeepingDetails ?? null };
      } catch (e) { detail = { readFailed: e instanceof Error && e.message.startsWith('NETVISOR_') ? e.message : 'failed' }; }
      steps.newProduct = { key: freshKey, accountAttempt, plainAttempt, detail };

      // 2. A product whose code already exists (999001 from the chain trial), under another name.
      const repeat = await postProduct(cfg, buildProductXml({ ...CHAIN_PRODUCT, name: 'TESTI Koetuote toistokoe (sama koodi)' }), tx());
      const sameCode = productList(await netvisorReadRoot(cfg, 'productlist.nv', tx())).filter(p => p.code === CHAIN_PRODUCT.code);
      steps.repeatedCode = { kind: repeat.kind, error: repeat.kind === 'created' ? null : repeat.error, newKey: repeat.kind === 'created' ? repeat.key : null,
        before: before.filter(p => p.code === CHAIN_PRODUCT.code), after: sameCode };
      if (repeat.kind === 'uncertain') return stop('repeat_uncertain', repeat.error);

      // 3. An invoice sent without a reference number: does Netvisor give one?
      const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki' }).format(new Date());
      const netC = 10000;
      const inv = { date: day, paymentTermDays: NETVISOR_PAYMENT_TERM_DAYS, dueDate: addDays(day, NETVISOR_PAYMENT_TERM_DAYS), ourReference: 'Projekti TESTI', yourReference: 'TESTI Yhteyshenkilö', freeText: 'KeudaPRO Työtila – keksitty koelasku ilman viitettä, ei oikea lasku', privateComment: 'KeudaPRO Työtila · viitekoe',
        lines: [{ productCode: fresh.code, description: 'TESTI koelasku - viite Netvisorilta', quantity: 1, unitNetCents: netC, netCents: netC, vatRate: NETVISOR_VAT_RATE }], grossCents: netC + vatCentsOf(netC, NETVISOR_VAT_RATE), customer: { netvisorKey: customers[0].key } };
      const xml = buildSalesInvoiceXml(inv, CHAIN_REFERENCE).replace(/<SalesInvoiceReferenceNumber>[^<]*<\/SalesInvoiceReferenceNumber>\n/, '');
      if (xml.includes('SalesInvoiceReferenceNumber')) return stop('reference_not_removed');
      const posted = await postSalesInvoice(cfg, xml, tx());
      if (posted.kind !== 'created') { steps.invoice = { kind: posted.kind, error: posted.error }; return stop(`invoice_${posted.kind}`, posted.error); }
      const root = await netvisorReadRoot(cfg, `getsalesinvoice.nv?netvisorkey=${posted.key}`, tx());
      const got = toRead(root); const info = invoiceDetail(root);
      const listed = invoiceList(await netvisorReadRoot(cfg, 'salesinvoicelist.nv?listtype=draftandinvoice', tx()));
      steps.invoice = { key: got.key, number: got.number, reference: got.reference, referenceValid: validReference(got.reference), status: info.status, amountCents: got.amountCents, dueDate: got.dueDate, lines: got.lines,
        listReference: listed.find(i => i.key === posted.key)?.reference ?? null, invoicesAfter: listed.length };
      return json({ ...env, outcome: 'rules', steps });
    }
    // trial: one fixed synthetic invoice; the reference makes a second send impossible while the first exists.
    if (!TRIAL_OPEN) return json({ ...env, outcome: 'closed' });
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki' }).format(new Date());
    const net = 10000;
    const draft = { date: today, paymentTermDays: NETVISOR_PAYMENT_TERM_DAYS, dueDate: addDays(today, NETVISOR_PAYMENT_TERM_DAYS), ourReference: 'Projekti TESTI', yourReference: 'TESTI Yhteyshenkilö', freeText: 'KeudaPRO Työtila – keksitty koelasku, ei oikea lasku', privateComment: 'KeudaPRO Työtila · koelähetys',
      lines: [{ productCode: body.productCode, description: 'TESTI koelasku - Työtilan siirtokoe', quantity: 1, unitNetCents: net, netCents: net, vatRate: NETVISOR_VAT_RATE }], grossCents: net + vatCentsOf(net, NETVISOR_VAT_RATE), customer: { netvisorKey: body.customerKey } };
    const existing = invoiceList(await netvisorReadRoot(cfg, 'salesinvoicelist.nv?listtype=draftandinvoice', tx())).filter(i => i.reference === TRIAL_REFERENCE);
    let key = existing[0]?.key ?? null; let sentNow = false;
    if (existing.length > 1) return json({ ...env, outcome: 'not_unique' });
    if (!key) {
      const sent = await postSalesInvoice(cfg, buildSalesInvoiceXml(draft, TRIAL_REFERENCE), tx());
      if (sent.kind !== 'created') return json({ ...env, outcome: sent.kind, error: sent.error });
      key = sent.key; sentNow = true;
    }
    const actual = toRead(await netvisorReadRoot(cfg, `getsalesinvoice.nv?netvisorkey=${key}`, tx()));
    const detail = invoiceDetail(await netvisorReadRoot(cfg, `getsalesinvoice.nv?netvisorkey=${key}`, tx()));
    return json({ ...env, outcome: 'read', sentNow, mismatches: invoiceMismatches(actual, draft, TRIAL_REFERENCE), invoice: { ...actual, status: detail.status, payer: detail.customer.name } });
  } catch (e) {
    const m = e instanceof Error ? e.message : '';
    console.error('netvisor-invoice failed:', m.startsWith('NETVISOR_') ? m : 'error');
    return json({ ...env, outcome: 'error', error: m.startsWith('NETVISOR_') ? m : 'NETVISOR_CONNECTION_ERROR' });
  }
});
