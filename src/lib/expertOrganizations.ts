/** Rules for organisations in the expert network: partner profiles, a person's organisation relationships and the organisations of an assignment.
 *  Pure: mirrors the exp_org_* / exp_affiliation_* database functions, which stay the authority. Nothing here is inferred from an email address. */
import { normalizeBusinessId } from '@/lib/customerLink';

export const RELATIONS = ['kumppani', 'alihankkija'] as const;
export type Relation = (typeof RELATIONS)[number];
export const RELATION_LABEL: Record<Relation, string> = { kumppani: 'Kumppani', alihankkija: 'Alihankkija' };
export const PARTNER_STATES = ['ehdolla', 'aktiivinen', 'tauolla', 'päättynyt'] as const;
export type PartnerState = (typeof PARTNER_STATES)[number];
export const PARTNER_STATE_LABEL: Record<PartnerState, string> = { ehdolla: 'Ehdolla', aktiivinen: 'Aktiivinen', tauolla: 'Tauolla', päättynyt: 'Päättynyt' };
export const AFFILIATION_KINDS = ['työsuhde', 'yrittäjä', 'alihankinta', 'muu'] as const;
export type AffiliationKind = (typeof AFFILIATION_KINDS)[number];
export const AFFILIATION_LABEL: Record<AffiliationKind, string> = { työsuhde: 'Työsuhde', yrittäjä: 'Yrittäjä (oma yritys)', alihankinta: 'Alihankintasuhde', muu: 'Muu yhteistyösuhde' };
export const AUTHORITIES = ['ei', 'tiedot', 'sitoumukset'] as const;
export type Authority = (typeof AUTHORITIES)[number];
export const AUTHORITY_LABEL: Record<Authority, string> = { ei: 'Ei valtuutusta', tiedot: 'Saa hoitaa organisaation tietoja', sitoumukset: 'Saa antaa sitoumuksia organisaation puolesta' };
export const AGREEMENT_KINDS = ['puitesopimus', 'alihankintasopimus', 'yhteistyösopimus', 'salassapitosopimus', 'muu'] as const;
export type AgreementKind = (typeof AGREEMENT_KINDS)[number];
export const AGREEMENT_LABEL: Record<AgreementKind, string> = { puitesopimus: 'Puitesopimus', alihankintasopimus: 'Alihankintasopimus', yhteistyösopimus: 'Yhteistyösopimus', salassapitosopimus: 'Salassapitosopimus', muu: 'Muu sopimus' };
export const REFERENCE_STATE_LABEL = { ilmoitettu: 'Ilmoitettu, varmentamatta', varmennettu: 'KeudaPROn varmentama', hylätty: 'Ei voitu varmentaa' } as const;

export type Organization = { id: string; name: string; business_id: string | null; country_code: string; foreign_registration_id: string | null; registry_company_form?: string | null; registry_business_line?: string | null; registry_street?: string | null; registry_postal_code?: string | null; registry_city?: string | null; registry_status?: string | null; registry_checked_at?: string | null; updated_at?: string };
export type Partner = { id: string; organization_id: string; relations: Relation[]; own_entity: boolean; state: PartnerState; valid_from: string | null; valid_to: string | null; service_areas: string[]; note: string | null; updated_at: string };
export type Agreement = { id: string; organization_id: string; kind: AgreementKind; title: string; contract_ref: string | null; own_entity_id: string | null; valid_from: string | null; valid_to: string | null; note: string | null };
export type OrgReference = { id: string; organization_id: string; title: string; customer_name: string | null; started_on: string | null; ended_on: string | null; description: string | null; proof: string | null; state: keyof typeof REFERENCE_STATE_LABEL; verified_by: string | null; verified_at: string | null; verify_note: string | null };
export type Affiliation = { id: string; expert_id: string; organization_id: string; kind: AffiliationKind; title: string | null; valid_from: string | null; valid_to: string | null; invoices: boolean; authority: Authority; confirmed_at: string | null; confirmed_by: string | null; confirm_note: string | null; note: string | null };
type Period = { valid_from: string | null; valid_to: string | null };

/** Where a dated period stands on a day (ISO dates compare as text). Open ends are unbounded. */
export const periodState = (p: Period, day: string): 'tuleva' | 'voimassa' | 'päättynyt' => p.valid_from && p.valid_from > day ? 'tuleva' : p.valid_to && p.valid_to < day ? 'päättynyt' : 'voimassa';
export const PERIOD_LABEL = { tuleva: 'Alkaa myöhemmin', voimassa: 'Voimassa', päättynyt: 'Päättynyt' } as const;

/** Cooperation is in force only when staff marked it active and the day is inside its dates; the stored state never overrides an expired date. */
export function partnerStanding(p: Pick<Partner, 'state' | 'valid_from' | 'valid_to'>, day: string): { active: boolean; label: string } {
  const period = periodState(p, day);
  if (p.state !== 'aktiivinen') return { active: false, label: PARTNER_STATE_LABEL[p.state] };
  if (period === 'päättynyt') return { active: false, label: 'Voimassaolo päättynyt' };
  if (period === 'tuleva') return { active: false, label: 'Alkaa myöhemmin' };
  return { active: true, label: 'Aktiivinen' };
}

/** Every role one organisation holds at once. Customer is derived from its orders; a procurement role belongs to a procurement and is not listed here. */
export function organizationRoles(partner: Pick<Partner, 'relations' | 'own_entity'> | null, isCustomer: boolean): string[] {
  return [partner?.own_entity && 'KeudaPROn oma toimija', isCustomer && 'Asiakas', ...(partner?.relations ?? []).map(r => RELATION_LABEL[r])].filter(Boolean) as string[];
}

export type Through = { affiliation: Affiliation; confirmed: boolean };
/** Organisations through which a person is available on a day: relationships in force that day, confirmed ones first. An unconfirmed one is shown, never counted. */
export function availableThrough(rows: Affiliation[], expertId: string, day: string): Through[] {
  return rows.filter(a => a.expert_id === expertId && periodState(a, day) === 'voimassa').map(a => ({ affiliation: a, confirmed: !!a.confirmed_at })).sort((a, b) => Number(b.confirmed) - Number(a.confirmed));
}

/** Why an organisation cannot be the performing or billing organisation of an assignment on that day; null when it can. Mirrors exp_assignment_set_orgs. */
export function assignmentOrgGap(rows: Affiliation[], expertId: string, day: string, performing: string | null, billing: string | null): string | null {
  const ok = (org: string, needInvoice: boolean) => rows.some(a => a.expert_id === expertId && a.organization_id === org && !!a.confirmed_at && periodState(a, day) === 'voimassa' && (!needInvoice || a.invoices));
  if (billing && !performing) return 'Valitse ensin toteuttava organisaatio.';
  if (performing && !ok(performing, false)) return 'Toteuttavaksi organisaatioksi kelpaa vain vahvistettu organisaatiosuhde, joka on voimassa toteutuspäivänä.';
  if (billing && billing !== performing && !ok(billing, true)) return 'Laskuttavaksi organisaatioksi kelpaa vain vahvistettu, toteutuspäivänä voimassa oleva suhde, jonka kautta henkilö laskuttaa.';
  return null;
}

export type NewOrganization = { name: string; country_code: string; business_id: string; foreign_registration_id: string };
/** A Finnish organisation needs a valid business ID; a foreign one needs its country and never a Finnish business ID. */
export function organizationGap(f: NewOrganization): string | null {
  if (!f.name.trim()) return 'Anna organisaation nimi.';
  const cc = f.country_code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return 'Anna maa kaksikirjaimisena maakoodina, esimerkiksi FI, SE tai EE.';
  if (cc === 'FI') return normalizeBusinessId(f.business_id) ? null : 'Anna suomalaisen organisaation Y-tunnus muodossa 1234567-8.';
  if (f.business_id.trim()) return 'Ulkomaiselle organisaatiolle ei anneta suomalaista Y-tunnusta. Kirjaa sen oman maan rekisteritunnus.';
  const id = f.foreign_registration_id.trim();
  return id && (id.length < 2 || id.length > 60) ? 'Rekisteritunnuksen pituus on 2–60 merkkiä.' : null;
}
export const organizationIdText = (o: Pick<Organization, 'business_id' | 'country_code' | 'foreign_registration_id'>) => o.business_id ? `Y-tunnus ${o.business_id}` : o.country_code !== 'FI' ? `${o.country_code}${o.foreign_registration_id ? ` · rekisteritunnus ${o.foreign_registration_id}` : ' · rekisteritunnus puuttuu'}` : 'Y-tunnus puuttuu';

export function affiliationGap(f: { organization_id: string; kind: string; valid_from: string; valid_to: string }): string | null {
  if (!f.organization_id) return 'Valitse organisaatio.';
  if (!AFFILIATION_KINDS.includes(f.kind as AffiliationKind)) return 'Valitse suhteen laji.';
  return f.valid_from && f.valid_to && f.valid_to < f.valid_from ? 'Päättymispäivä ei voi olla ennen alkamispäivää.' : null;
}
/** A confirmed or used relationship is history: it is ended with a date instead of being deleted. */
export const affiliationRemoveBlock = (a: Pick<Affiliation, 'confirmed_at'>) => a.confirmed_at ? 'Vahvistettua suhdetta ei poisteta. Merkitse sille päättymispäivä.' : null;

const ERRORS: [string, string][] = [
  ['INVALID_BUSINESS_ID', 'Y-tunnus ei ole kelvollinen. Tarkista tunnus.'], ['EXP_ADMIN_ONLY', 'Vain pääkäyttäjä voi tehdä tämän muutoksen.'], ['EXP_REASON_REQUIRED', 'Kirjaa peruste.'],
  ['EXP_AFFILIATION_FIXED', 'Suhteen henkilöä tai organisaatiota ei voi vaihtaa. Päätä suhde ja lisää uusi.'], ['EXP_AFFILIATION_IN_USE', 'Vahvistettua tai toimeksiannossa käytettyä suhdetta ei poisteta. Merkitse sille päättymispäivä.'],
  ['EXP_AFFILIATION_REQUIRED', 'Organisaatioksi kelpaa vain vahvistettu, toteutuspäivänä voimassa oleva organisaatiosuhde.'], ['EXP_NOT_FOUND', 'Tietoa ei löytynyt. Päivitä näkymä.'], ['EXP_INVALID', 'Tarkista kentät: jokin tieto puuttuu tai on virheellinen.'],
  ['EXP_FORBIDDEN', 'Sinulla ei ole oikeutta tähän toimintoon.'], ['violates foreign key', 'Tietoa käytetään muualla, joten sitä ei voi poistaa.'],
];
export const organizationError = (error: unknown) => { const m = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error); return ERRORS.find(([code]) => m.includes(code))?.[1] ?? 'Tallennus ei onnistunut. Tarkista yhteys ja yritä uudelleen.'; };
