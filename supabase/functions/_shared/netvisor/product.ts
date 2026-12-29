// Pure rules for product codes and for creating one new product in Netvisor. No network, no Deno APIs:
// the edge function and the tests share this file, and the browser imports only its types.
// Codes 1–601 already exist in Severa and Netvisor: they are matched, never created or renumbered from here.
import { nvText } from './text.ts';
export const FIRST_NEW_PRODUCT_CODE = 602;
export type NvProduct = { key: string; code: string; name: string };
export type ProductBlocker = 'NO_NAME' | 'NO_CODE' | 'NOT_NEW_CODE' | 'NO_GROUP' | 'KEUDA_INVOICES' | 'ARCHIVED';
export type ProductSource = { id: string; name: string; product_code: string | null; netvisor_product_code: string | null; approved_code?: string | null; invoicer: string | null; status: string };
export type ProductDraft = { productId: string; code: string; name: string; group: string; unit: 'kpl'; vatRate: number };

const clean = (s: string | null | undefined) => nvText(s ?? '').replace(/\s+/g, ' ').trim();
const norm = (s: string | null | undefined) => clean(s).toLocaleLowerCase('fi');
/** A workspace-approved number: digits only, 602 or above. */
export const isNewCode = (code: string | null | undefined) => /^[0-9]{3,6}$/.test(code ?? '') && Number(code) >= FIRST_NEW_PRODUCT_CODE;
export const sameProductName = (a: string | null | undefined, b: string | null | undefined) => norm(a) !== '' && norm(a) === norm(b);

/** The smallest number from 602 that neither the workspace nor Netvisor uses. Compared as numbers, so 0602 counts as 602. */
export function nextFreeCode(workspaceCodes: (string | null)[], netvisorCodes: string[]): string {
  const taken = new Set([...workspaceCodes, ...netvisorCodes].map(c => clean(c)).filter(c => /^[0-9]+$/.test(c)).map(Number));
  let n = FIRST_NEW_PRODUCT_CODE;
  while (taken.has(n)) n += 1;
  return String(n);
}

export type CodeState =
  | 'no_code'      // the product has no code yet: a new number can be proposed
  | 'free'         // Netvisor has no product with this code
  | 'match'        // exactly one Netvisor product with this code and the same name
  | 'other_name'   // exactly one Netvisor product with this code under another name
  | 'duplicate';   // several Netvisor products share the code
export function codeState(product: Pick<ProductSource, 'name' | 'product_code'>, netvisor: NvProduct[]): { state: CodeState; matches: NvProduct[] } {
  const code = clean(product.product_code);
  if (!code) return { state: 'no_code', matches: [] };
  const matches = netvisor.filter(p => p.code === code);
  if (!matches.length) return { state: 'free', matches };
  if (matches.length > 1) return { state: 'duplicate', matches };
  return { state: sameProductName(matches[0].name, product.name) ? 'match' : 'other_name', matches };
}

/** The product exactly as it would be created, and every reason it may not be. Never fills in a missing value. */
export function buildProduct(p: ProductSource, group: string, vatRate: number): { draft: ProductDraft; blockers: ProductBlocker[] } {
  const blockers: ProductBlocker[] = [];
  const name = clean(p.name).slice(0, 200); const code = clean(p.product_code); const g = clean(group).slice(0, 50);
  if (!name) blockers.push('NO_NAME');
  if (!code) blockers.push('NO_CODE');
  else if (!isNewCode(code) || p.netvisor_product_code) blockers.push('NOT_NEW_CODE');
  if (!g) blockers.push('NO_GROUP');
  if (p.invoicer === 'kuntayhtyma') blockers.push('KEUDA_INVOICES');
  if (p.status === 'arkistoitu') blockers.push('ARCHIVED');
  return { blockers, draft: { productId: p.id, code, name, group: g, unit: 'kpl', vatRate } };
}

const esc = (s: string) => nvText(s).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c] ?? c));
/** product.nv?method=add. Netvisor does not refuse a repeated code, so the caller checks that the code is free first.
 *  Netvisor requires a unit price (found in the 29.12.2026 chain trial); it is sent as 0 because every invoice line carries its own price. */
export function buildProductXml(d: ProductDraft) {
  if (!isNewCode(d.code) || !d.name || !d.group) throw new Error('NETVISOR_PRODUCT_INVALID');
  if (!(d.vatRate > 0 && d.vatRate < 100)) throw new Error('NETVISOR_PRODUCT_VAT_INVALID');
  return `<root><product><productbaseinformation>
<productcode>${d.code}</productcode>
<productgroup>${esc(d.group.slice(0, 50))}</productgroup>
<name>${esc(d.name.slice(0, 200))}</name>
<unitprice type="net">0</unitprice>
<unit>${d.unit}</unit>
<isactive>1</isactive>
<issalesproduct>1</issalesproduct>
</productbaseinformation><productbookkeepingdetails>
<defaultvatpercentage>${String(d.vatRate)}</defaultvatpercentage>
</productbookkeepingdetails></product></root>`;
}

/** Compares what Netvisor stored with what was sent; a difference is shown to a person, never corrected automatically. */
export function productMismatches(actual: { code: string; name: string; group: string; vatRate: number }, sent: ProductDraft) {
  const out: string[] = [];
  if (actual.code !== sent.code) out.push('tuotekoodi');
  if (norm(actual.name) !== norm(sent.name)) out.push('nimi');
  if (norm(actual.group) !== norm(sent.group)) out.push('tuoteryhmä');
  if (actual.vatRate !== sent.vatRate) out.push('ALV-kanta');
  return out;
}

/** Stable text of what the admin looked at. The group is typed in the same step, so it is part of the request, not of this text. */
export const productFingerprint = (d: Pick<ProductDraft, 'productId' | 'code' | 'name' | 'vatRate'>) => JSON.stringify([d.productId, d.code, d.name, d.vatRate]);
/** Stable text of a "this Netvisor product is the same product" confirmation. */
export const linkFingerprint = (productId: string, code: string, nv: NvProduct) => JSON.stringify([productId, code, nv.key, nv.name]);
