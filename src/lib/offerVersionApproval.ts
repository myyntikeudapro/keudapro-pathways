import { validDay } from './contractBilling';
import { contractText, vatErrors, type Contract } from './orderReview';

// Staff record the customer's approval of an imported or saved offer version; nothing here confirms an order.
export const APPROVAL_METHODS = [['sahkoposti', 'Sähköposti'], ['allekirjoitus', 'Allekirjoitus'], ['suullinen_muistio', 'Suullinen, muistio']] as const;
export type ApprovalMethod = typeof APPROVAL_METHODS[number][0];
export type VersionApprovalDraft = { startsOn: string; endsOn: string; terms: string; paymentTerms: string; method: string; note: string };

/** Fields the version itself must already carry; these come from the saved offer and are not edited here. */
export function versionContentErrors(c: Contract): string[] {
  const e = [...vatErrors(c.vat_basis, c.vat_rate, c.vat_reason)];
  if (!contractText(c.content)) e.push('sovittu sisältö');
  if (!c.lines.length || c.lines.some(l => !contractText(l.description) || !(l.quantity > 0) || !(l.unit_price >= 0))) e.push('hinnoitellut tarjousrivit');
  return e;
}

/** What staff must fill before recording the customer's approval. */
export function versionApprovalErrors(d: VersionApprovalDraft): string[] {
  const e: string[] = [];
  if (!d.startsOn || !validDay(d.startsOn)) e.push('alkamispäivä');
  if (!d.endsOn || !validDay(d.endsOn)) e.push('päättymispäivä');
  if (d.startsOn && d.endsOn && validDay(d.startsOn) && validDay(d.endsOn) && d.endsOn < d.startsOn) e.push('päättymispäivä ennen alkua');
  if (!contractText(d.terms)) e.push('sopimusehdot');
  if (!contractText(d.paymentTerms)) e.push('maksuehto');
  if (!APPROVAL_METHODS.some(([k]) => k === d.method)) e.push('hyväksyntätapa');
  if (!contractText(d.note)) e.push('hyväksynnän viite ja päiväys');
  return e;
}

type Db = { from: (t: string) => any; rpc?: (name: string, args: Record<string, unknown>) => Promise<any> };
/** Locks the version as customer-approved; the database trigger stamps approver and time and blocks later edits. */
export async function approveOfferVersion(db: Db, versionId: string, d: VersionApprovalDraft, expected?: number) {
  const errors = versionApprovalErrors(d);
  if (errors.length) throw new Error(`Puuttuu: ${errors.join(', ')}`);
  if (expected !== undefined && db.rpc) {
    const { data, error } = await db.rpc('crm_approve_offer_checked', { p_version: versionId, p_expected: expected, p_draft: d });
    if (error) throw error;
    if (!data?.approved_at || !data?.approved_by) throw new Error('OFFER_VERSION_NOT_APPROVED');
    return data as { id: string; approved_at: string; approved_by: string };
  }
  const { data, error } = await db.from('crm_offer_versions').update({
    starts_on: d.startsOn, ends_on: d.endsOn, terms: contractText(d.terms), payment_terms: contractText(d.paymentTerms),
    approval_method: d.method, approval_note: contractText(d.note), approved_at: new Date().toISOString(),
  }).eq('id', versionId).is('approved_at', null).select('id,approved_at,approved_by');
  if (error) throw error;
  if (!data?.length || !data[0].approved_at || !data[0].approved_by) throw new Error('OFFER_VERSION_NOT_APPROVED');
  return data[0] as { id: string; approved_at: string; approved_by: string };
}
