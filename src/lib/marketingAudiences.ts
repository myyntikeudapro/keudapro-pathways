/** Markkinoinnin kohderyhmät: erillinen kontaktivaranto. Listalla olo ei ole markkinointilupa. */
export type MarketingStatus = 'unverified' | 'confirmed' | 'opted_out';
export type AudienceSummary = { audience_id: string; key: string; name: string; description: string | null; total: number; unverified: number; confirmed: number; opted_out: number };
export type AudienceMembership = { audience_id: string; source_lists: string[] };
export type AudienceContact = { id: string; email: string; first_name: string | null; last_name: string | null; phone: string | null; organization: string | null; marketing_status: MarketingStatus; status_note: string | null; groups: AudienceMembership[] };

export const AUDIENCE_PAGE_SIZE = 50;
export const STATUS_LABELS: Record<MarketingStatus, string> = { unverified: 'Ei varmennettu', confirmed: 'Lupa vahvistettu', opted_out: 'Markkinointikielto' };
export const STATUS_OPTIONS = Object.entries(STATUS_LABELS) as [MarketingStatus, string][];
export const isStatus = (v: string | null): v is MarketingStatus => !!v && v in STATUS_LABELS;

/** Search text safe for a database filter: letters, digits and the characters of an email address only. */
export const cleanAudienceSearch = (v: string) => v.replace(/[^\p{L}\p{N}@._\- ]/gu, '').trim().slice(0, 80);
export const validAudienceEmail = (v: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim()) && v.trim().length <= 254;
export const contactName = (c: Pick<AudienceContact, 'first_name' | 'last_name'>) => [c.first_name, c.last_name].filter(Boolean).join(' ');

/** Group names and original source lists of one contact, in the order of the group list. */
export function contactGroups(c: Pick<AudienceContact, 'groups'>, audiences: Pick<AudienceSummary, 'audience_id' | 'name'>[]) {
  const names = audiences.filter(a => c.groups.some(g => g.audience_id === a.audience_id)).map(a => a.name);
  const sources = [...new Set(c.groups.flatMap(g => g.source_lists))].sort((a, b) => a.localeCompare(b, 'fi'));
  return { names, sources };
}

export const AUDIENCE_EXPORT_HEADERS = ['Sähköposti', 'Etunimi', 'Sukunimi', 'Puhelin', 'Organisaatio', 'Kohderyhmät', 'Alkuperäinen lista', 'Markkinointilupa', 'Luvan peruste tai huomio'];
export function audienceExportRow(c: AudienceContact, audiences: Pick<AudienceSummary, 'audience_id' | 'name'>[]) {
  const g = contactGroups(c, audiences);
  return [c.email, c.first_name ?? '', c.last_name ?? '', c.phone ?? '', c.organization ?? '', g.names.join(' | '), g.sources.join(' | '), STATUS_LABELS[c.marketing_status], c.status_note ?? ''];
}

const ERRORS: [string, string][] = [
  ['MKT_AUDIENCE_FORBIDDEN', 'Sinulla ei ole oikeutta muuttaa kohderyhmiä.'],
  ['MKT_AUDIENCE_EMAIL_INVALID', 'Tarkista sähköpostiosoite.'],
  ['MKT_AUDIENCE_EMAIL_EXISTS', 'Sama sähköpostiosoite on jo kohderyhmissä. Hae se listasta ja muokkaa sen ryhmiä.'],
  ['MKT_AUDIENCE_GROUP_REQUIRED', 'Valitse vähintään yksi kohderyhmä.'],
  ['MKT_AUDIENCE_BASIS_REQUIRED', 'Kirjaa, mihin markkinointilupa perustuu.'],
  ['MKT_AUDIENCE_CONTACT_NOT_FOUND', 'Yhteystietoa ei enää löytynyt. Päivitä lista.'],
];
export const audienceError = (message: string | null | undefined) => ERRORS.find(([code]) => message?.includes(code))?.[1] ?? 'Tallennus ei onnistunut. Yritä uudelleen.';
