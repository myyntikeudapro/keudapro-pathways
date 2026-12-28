import { supabase } from '@/integrations/supabase/client';
import { normalizeBusinessId } from './customerLink';
import type { CustomerData, CustomerRecord } from './customerRegister';

export const DEFAULT_ACCOUNT_OWNER_ID = 'af9d2416-a27e-418e-ad13-a806ffdaba33';
export const DEFAULT_ACCOUNT_OWNER_NAME = 'Heikki Kallunki';
const db = supabase as any;
// All register writes go through role-checked, idempotent database commands; nothing here matches by name.

export type OrganizationForm = { name: string; businessId: string; ownerId: string; einvoiceAddress?: string; einvoiceOperator?: string };
export type ContactForm = { name: string; email: string; phone: string; job_title: string; roles: string[]; is_key_person: boolean };
export const EMPTY_CONTACT: ContactForm = { name: '', email: '', phone: '', job_title: '', roles: [], is_key_person: false };
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function organizationFormErrors(f: Pick<OrganizationForm, 'name' | 'businessId' | 'einvoiceAddress' | 'einvoiceOperator'>): string[] {
  const e: string[] = [];
  if (!f.name.trim()) e.push('nimi');
  else if (f.name.trim().length > 200) e.push('nimi on liian pitkä');
  if (!normalizeBusinessId(f.businessId)) e.push('kelvollinen Y-tunnus');
  const a = f.einvoiceAddress?.trim() ?? ''; const b = f.einvoiceOperator?.trim() ?? '';
  if (!!a !== !!b) e.push('verkkolaskuosoite ja välittäjätunnus yhdessä');
  if ((a && !/^[A-Za-z0-9]{1,50}$/.test(a)) || (b && !/^[A-Za-z0-9]{1,50}$/.test(b))) e.push('verkkolaskutiedot: enintään 50 kirjainta tai numeroa, ei välilyöntejä');
  return e;
}

/** An empty optional first contact is fine; a started one must be complete. */
/** The email is optional for a register contact (name and phone are enough) but required where the person becomes an offer or order contact. */
export function contactFormErrors(c: ContactForm, optional = false, requireEmail = false): string[] {
  if (optional && !c.name.trim() && !c.email.trim()) return [];
  const e: string[] = [];
  if (!c.name.trim()) e.push('yhteyshenkilön nimi');
  if (c.email.trim() ? !EMAIL.test(c.email.trim()) : requireEmail) e.push('yhteyshenkilön sähköposti');
  if (c.phone.trim().length > 40) e.push('puhelinnumero on liian pitkä');
  if (c.job_title.trim().length > 160) e.push('nimike on liian pitkä');
  return e;
}

/** Same rule as the database guard: confirmed orders or approved offer versions fix name and business ID. */
export function organizationHistoryLocked(data: Pick<CustomerData, 'orders' | 'versions'>, organizationId: string) {
  return data.orders.some(o => o.organization_id === organizationId) || data.versions.some(v => v.organization_id === organizationId && !!v.approved_at);
}

export type CustomerKpis = { total: number; active: number; prospect: number; attention: number };
export const needsAttention = (r: Pick<CustomerRecord, 'needsContact' | 'issues'>) => r.needsContact || r.issues.length > 0;
export function customerKpis(records: Pick<CustomerRecord, 'state' | 'needsContact' | 'issues'>[]): CustomerKpis {
  return { total: records.length, active: records.filter(r => r.state === 'active').length, prospect: records.filter(r => r.state === 'prospect').length, attention: records.filter(needsAttention).length };
}

/** Which edit field a register issue points to; other issues are fixed on the sales card. */
export function issueField(issue: string): 'owner' | 'businessId' | null {
  if (issue === 'Asiakkuusvastaava puuttuu') return 'owner';
  if (issue === 'Y-tunnus puuttuu') return 'businessId';
  return null;
}

const MESSAGES: Record<string, string> = {
  ORGANIZATION_EXISTS: 'Tällä Y-tunnuksella on jo asiakas rekisterissä.',
  CONTACT_EXISTS: 'Organisaatiossa on jo yhteyshenkilö tällä sähköpostilla.',
  INVALID_BUSINESS_ID: 'Y-tunnus ei ole kelvollinen (muoto 1234567-8 ja tarkistusnumero).',
  ORGANIZATION_NAME_REQUIRED: 'Asiakkaan nimi puuttuu.',
  ORGANIZATION_HISTORY_LOCKED: 'Asiakkaalla on vahvistettu tilaus tai hyväksytty tarjous, joten nimeä ja Y-tunnusta ei voi muuttaa. Asiakkuusvastaavan voi vaihtaa.',
  ORGANIZATION_CHANGED: 'Asiakkaan tietoja muutettiin toisaalla. Avaa lomake uudelleen.',
  ORGANIZATION_NOT_FOUND: 'Asiakasta ei löytynyt.',
  DEFAULT_ACCOUNT_OWNER_UNAVAILABLE: 'Heikki Kallunkia ei voida asettaa asiakkuusvastaavaksi. Pyydä pääkäyttäjää tarkistamaan hänen käyttöoikeutensa.',
  INVALID_ACCOUNT_OWNER: 'Asiakkuusvastaavalla on oltava myynnin käyttöoikeus.',
  CONTACT_NAME_REQUIRED: 'Yhteyshenkilön nimi puuttuu.',
  CONTACT_EMAIL_REQUIRED: 'Yhteyshenkilön sähköposti puuttuu tai ei kelpaa. Tarjous ja tilaus vaativat sen: lisää osoite henkilökortilla.',
  CONTACT_ORGANIZATION_MISMATCH: 'Yhteyshenkilö ei kuulu valittuun asiakkaaseen.',
  FIELD_TOO_LONG: 'Jokin kenttä on liian pitkä.',
  TITLE_REQUIRED: 'Anna myyntityölle nimi.', VALUE_INVALID: 'Tarkista arvioitu arvo.', SERVICE_INVALID: 'Valitse palvelu listalta.',
  OP_KEY_REUSED: 'Lomake muuttui kesken tallennuksen. Avaa lomake uudelleen.',
  '42501': 'Sinulla ei ole oikeutta tähän toimintoon.',
};
export function registerErrorText(e: unknown): string {
  const err = e as { message?: string; code?: string };
  const key = Object.keys(MESSAGES).find(k => err?.message?.includes(k) || err?.code === k);
  return key ? MESSAGES[key] : 'Tallennus epäonnistui. Mitään ei muutettu.';
}
/** Existing record id returned with ORGANIZATION_EXISTS / CONTACT_EXISTS, so the UI can offer to open it. */
export const existingId = (e: unknown) => { const d = (e as { details?: string })?.details; return d && /^[0-9a-f-]{36}$/i.test(d) ? d : null; };

const must = <T,>(r: { data: T; error: any }) => { if (r.error) throw r.error; return r.data; };
const contactPayload = (c: ContactForm) => ({ ...c, name: c.name.trim(), email: c.email.trim(), phone: c.phone.trim(), job_title: c.job_title.trim() });

export async function createOrganization(f: OrganizationForm, contact: ContactForm | null, opKey: string) {
  return must(await db.rpc('crm_create_organization_billing', { p_name: f.name.trim(), p_business_id: f.businessId.trim(), p_owner_id: f.ownerId || null, p_contact: contact && (contact.name.trim() || contact.email.trim()) ? contactPayload(contact) : null, p_op_key: opKey, p_einvoice_address: f.einvoiceAddress?.trim() || null, p_einvoice_operator: f.einvoiceOperator?.trim() || null })) as { organization_id: string; contact_id: string | null };
}
export async function createContact(organizationId: string, c: ContactForm, opKey: string) {
  return must(await db.rpc('crm_create_contact', { p_organization_id: organizationId, p: contactPayload(c), p_op_key: opKey })) as { contact_id: string };
}
export async function updateOrganization(id: string, expectedUpdatedAt: string, f: OrganizationForm) {
  return must(await db.rpc('crm_update_organization_billing', { p_id: id, p_expected_updated_at: expectedUpdatedAt, p_name: f.name.trim(), p_business_id: f.businessId.trim(), p_owner_id: f.ownerId || null, p_einvoice_address: f.einvoiceAddress?.trim() || null, p_einvoice_operator: f.einvoiceOperator?.trim() || null })) as { id: string; updated_at: string };
}
export async function createCustomerSalesWork(i: { organizationId: string; contactId: string; title: string; service: string; value: number | null; ownerId: string; opKey: string }) {
  return must(await db.rpc('crm_create_customer_sales_work', { p_organization_id: i.organizationId, p_contact_id: i.contactId || null, p_title: i.title.trim(), p_service_key: i.service, p_deal_value: i.value, p_owner_id: i.ownerId || null, p_op_key: i.opKey })) as string;
}
