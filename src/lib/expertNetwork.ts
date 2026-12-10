/** Rules of the expert network shared by the workspace, the expert portal and their tests. */
export const REVIEW_STATES = ['keskeneräinen', 'saapunut', 'tarkistuksessa', 'täydennettävä', 'hyväksytty', 'hylätty'] as const;
export type ReviewState = typeof REVIEW_STATES[number];
export const REVIEW_LABEL: Record<ReviewState, string> = { keskeneräinen: 'Hakemus kesken', saapunut: 'Saapunut', tarkistuksessa: 'Tarkistuksessa', täydennettävä: 'Täydennettävä', hyväksytty: 'Hyväksytty', hylätty: 'Hylätty' };
export type ReviewAction = 'take' | 'request' | 'approve' | 'reject' | 'reopen';
export const REVIEW_ACTIONS: Record<ReviewAction, { label: string; from: ReviewState[]; to: ReviewState; note: boolean }> = {
  take: { label: 'Ota tarkistukseen', from: ['saapunut'], to: 'tarkistuksessa', note: false },
  request: { label: 'Pyydä täydennystä', from: ['saapunut', 'tarkistuksessa'], to: 'täydennettävä', note: true },
  approve: { label: 'Hyväksy verkostoon', from: ['saapunut', 'tarkistuksessa'], to: 'hyväksytty', note: false },
  reject: { label: 'Hylkää hakemus', from: ['saapunut', 'tarkistuksessa', 'täydennettävä'], to: 'hylätty', note: true },
  reopen: { label: 'Palauta tarkistukseen', from: ['hylätty'], to: 'tarkistuksessa', note: false },
};
export const reviewActions = (state: string) => (Object.keys(REVIEW_ACTIONS) as ReviewAction[]).filter(a => REVIEW_ACTIONS[a].from.includes(state as ReviewState));
export const nextReviewState = (state: string, action: ReviewAction) => REVIEW_ACTIONS[action].from.includes(state as ReviewState) ? REVIEW_ACTIONS[action].to : null;
/** Applications waiting for a staff decision. */
export const inQueue = (state: string) => state === 'saapunut' || state === 'tarkistuksessa';

export const MODES = ['lähi', 'etä', 'hybridi'] as const;
export const MODE_LABEL: Record<string, string> = { lähi: 'Lähikoulutus', etä: 'Etäkoulutus', hybridi: 'Hybridi' };
export const COMMON_LANGUAGES = ['suomi', 'ruotsi', 'englanti'];
export const LEVEL_LABEL: Record<number, string> = { 1: 'Perusosaaja', 2: 'Kokenut', 3: 'Erityisasiantuntija' };

export type Expert = {
  id: string; user_id: string | null; portal_user_id: string | null; name: string; email: string | null; phone: string | null; region: string; kind: string; remote_ok: boolean; status: string;
  source: string; review_state: string; review_note: string | null; review_changed_at: string | null; submitted_at: string | null; organization: string | null;
  specialties: string | null; qualifications: string | null; experience: string | null; industries: string | null; audiences: string | null; industry_tags: string[];
  delivery_modes: string[]; languages: string[]; capacity_note: string | null; open_to_work: boolean;
  verified_at: string | null; verified_by: string | null; verification_note: string | null; recheck_fields: string[]; recheck_since: string | null;
  profile_confirmed_at: string | null; created_at: string; updated_at: string;
};
export type ExpertSkill = { expert_id: string; skill_id: string; level: number };
export type Availability = { id: string; expert_id: string; kind: string; starts_at: string; ends_at: string; note: string | null };

/** Only an approved and active person may be chosen for a training. */
export const selectable = (e: { status: string; review_state?: string | null }) => e.status === 'aktiivinen' && (e.review_state ?? 'hyväksytty') === 'hyväksytty';

/** One label for the collaboration state shown in lists and used by the filter. */
export function collaboration(e: { status: string; review_state: string }): 'aktiivinen' | 'passiivinen' | 'hakemus' | 'hylätty' {
  if (e.review_state === 'hylätty') return 'hylätty';
  if (e.review_state !== 'hyväksytty') return 'hakemus';
  return e.status === 'aktiivinen' ? 'aktiivinen' : 'passiivinen';
}
export const COLLABORATION_LABEL = { aktiivinen: 'Aktiivinen', passiivinen: 'Passiivinen', hakemus: 'Hakemus käsittelyssä', hylätty: 'Hylätty' } as const;

export function addMonths(date: Date, months: number) { const d = new Date(date); const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + months); d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d; }
export const RETENTION_MONTHS = { hylätty: 6, kesken: 12 } as const;
/** When an application's data is due for removal: rejected after 6 months, unfinished after 12 months. Approved profiles have no removal date. */
export function retentionDate(e: Pick<Expert, 'review_state' | 'review_changed_at' | 'profile_confirmed_at' | 'created_at'>): Date | null {
  if (e.review_state === 'hylätty') return addMonths(new Date(e.review_changed_at ?? e.created_at), RETENTION_MONTHS.hylätty);
  if (e.review_state === 'keskeneräinen' || e.review_state === 'täydennettävä') return addMonths(new Date(e.profile_confirmed_at ?? e.review_changed_at ?? e.created_at), RETENTION_MONTHS.kesken);
  return null;
}
export const retentionDue = (e: Parameters<typeof retentionDate>[0], now = new Date()) => { const d = retentionDate(e); return !!d && d <= now; };
/** Approved or rejected-but-referenced data is never deleted here; the menu tells why. */
export const deleteBlock = (e: Pick<Expert, 'review_state'>) => e.review_state === 'hyväksytty' ? 'Hyväksyttyä asiantuntijaa ei poisteta. Merkitse hänet passiiviseksi.' : null;

export const STALE_MONTHS = 12;
export const profileStale = (e: Pick<Expert, 'profile_confirmed_at' | 'created_at'>, now = new Date()) => addMonths(new Date(e.profile_confirmed_at ?? e.created_at), STALE_MONTHS) <= now;
/** What an approved profile still lacks before it is useful in resource search. */
export function profileGaps(e: Pick<Expert, 'email' | 'phone' | 'region' | 'delivery_modes' | 'languages' | 'specialties'>, skillCount: number): string[] {
  return [!e.email && !e.phone && 'yhteystieto', !skillCount && !e.specialties?.trim() && 'osaamisalat', !e.delivery_modes.length && 'toteutustavat', !e.region.trim() && 'alue', !e.languages.length && 'kielet'].filter(Boolean) as string[];
}

/** Changes to these fields put an approved profile back for a check; the approval itself stays. */
export function recheckFields(before: { skills: { skill_id: string; level: number }[]; specialties: string | null; qualifications: string | null }, after: typeof before): string[] {
  const key = (s: typeof before.skills) => s.map(x => `${x.skill_id}:${x.level}`).sort().join('|'); const text = (v: string | null) => (v ?? '').trim();
  return [key(before.skills) !== key(after.skills) && 'osaamisalat', text(before.specialties) !== text(after.specialties) && 'erityisosaaminen', text(before.qualifications) !== text(after.qualifications) && 'tutkinnot ja pätevyydet'].filter(Boolean) as string[];
}

export type AvailabilityNow = 'käytettävissä' | 'estynyt' | 'ei ilmoitettu';
/** A block wins over an available period that covers the same moment. */
export function availabilityNow(rows: Pick<Availability, 'kind' | 'starts_at' | 'ends_at'>[], now = new Date()): AvailabilityNow {
  const current = rows.filter(r => new Date(r.starts_at) <= now && new Date(r.ends_at) > now);
  return current.some(r => r.kind === 'estynyt') ? 'estynyt' : current.some(r => r.kind === 'käytettävissä') ? 'käytettävissä' : 'ei ilmoitettu';
}

export type ExpertFilters = { search: string; skill: string; industry?: string; industryGroup?: string; kind: string; mode: string; region: string; state: string; availability: string };
export const EMPTY_FILTERS: ExpertFilters = { search: '', skill: '', kind: '', mode: '', region: '', state: 'aktiivinen', availability: '' };
export function matchesFilters(e: Expert, f: ExpertFilters, ctx: { skills: ExpertSkill[]; skillNames: Record<string, string>; availability: Availability[]; now?: Date; industryGroups?: IndustryGroups }) {
  const own = ctx.skills.filter(s => s.expert_id === e.id); const lower = (v: string) => v.toLocaleLowerCase('fi');
  const haystack = lower([e.name, e.email, e.phone, e.organization, e.region, e.specialties, e.qualifications, e.experience, e.industries, e.audiences, ...(e.industry_tags ?? []), ...e.languages, ...own.map(s => ctx.skillNames[s.skill_id])].filter(Boolean).join(' '));
  if (!lower(f.search).split(/\s+/).filter(Boolean).every(word => haystack.includes(word))) return false;
  if (f.skill && !own.some(s => s.skill_id === f.skill)) return false;
  if (f.industry && !(e.industry_tags ?? []).includes(f.industry)) return false;
  if (f.industryGroup && !(e.industry_tags ?? []).some(t => industryGroupOf(t, ctx.industryGroups ?? {}) === f.industryGroup)) return false;
  if (f.kind && e.kind !== f.kind) return false;
  if (f.mode && !e.delivery_modes.includes(f.mode)) return false;
  if (f.region && !lower(e.region).includes(lower(f.region))) return false;
  if (f.state && collaboration(e) !== f.state) return false;
  if (f.availability === 'avoin' && !e.open_to_work) return false;
  if (f.availability && f.availability !== 'avoin' && availabilityNow(ctx.availability.filter(a => a.expert_id === e.id), ctx.now) !== f.availability) return false;
  return true;
}

export type ExpertForm = { name: string; email: string; phone: string; region: string; organization: string; kind: string; delivery_modes: string[]; languages: string[]; capacity_note: string; open_to_work: boolean;
  specialties: string; qualifications: string; experience: string; industries: string; audiences: string; industry_tags: string[]; skills: { skill_id: string; level: number }[] };
export const toForm = (e: Partial<Expert> | null, skills: { skill_id: string; level: number }[] = []): ExpertForm => ({ name: e?.name ?? '', email: e?.email ?? '', phone: e?.phone ?? '', region: e?.region ?? '', organization: e?.organization ?? '', kind: e?.kind ?? 'ulkoinen',
  delivery_modes: e?.delivery_modes ?? [], languages: e?.languages ?? [], capacity_note: e?.capacity_note ?? '', open_to_work: e?.open_to_work ?? true, specialties: e?.specialties ?? '', qualifications: e?.qualifications ?? '',
  experience: e?.experience ?? '', industries: e?.industries ?? '', audiences: e?.audiences ?? '', industry_tags: e?.industry_tags ?? [], skills: skills.map(s => ({ skill_id: s.skill_id, level: s.level })) });
/** What the applicant must fill before the application can be sent. */
export function submitGaps(f: Pick<ExpertForm, 'name' | 'delivery_modes' | 'specialties' | 'skills'>): string[] {
  return [!f.name.trim() && 'nimi', !f.delivery_modes.length && 'vähintään yksi toteutustapa', !f.skills.length && !f.specialties.trim() && 'vähintään yksi osaamisala tai erityisosaaminen'].filter(Boolean) as string[];
}

const ERRORS: [string, string][] = [
  ['EXP_STALE', 'Tietoja on muutettu muualla. Sulje lomake, päivitä lista ja yritä uudelleen.'], ['EXP_FORBIDDEN', 'Sinulla ei ole oikeutta tähän toimintoon.'],
  ['EXP_NOT_APPROVED', 'Toiminto on käytössä vasta, kun henkilö on hyväksytty verkostoon ja aktiivinen.'], ['EXP_NOTE_REQUIRED', 'Kirjoita perustelu.'],
  ['EXP_STATE', 'Toiminto ei ole mahdollinen hakemuksen nykyisessä tilassa. Päivitä näkymä.'], ['EXP_DELETE_APPROVED', 'Hyväksyttyä asiantuntijaa ei poisteta. Merkitse hänet passiiviseksi.'],
  ['EXP_DELETE_IN_USE', 'Henkilö on nimetty koulutukselle, joten häntä ei voi poistaa.'], ['EXP_ALREADY_LINKED', 'Henkilöllä on jo kirjautumistunnus, kutsua ei tarvita.'],
  ['EXP_INVITE_INVALID', 'Kutsu ei ole voimassa. Se on jo käytetty, peruttu tai vanhentunut. Pyydä KeudaPROlta uusi kutsu.'],
  ['EXP_INVITE_OTHER_PROFILE', 'Tunnuksellasi on jo oma profiili, joten kutsua ei voi liittää siihen. Ota yhteyttä KeudaPROhon.'],
  ['EXP_EMAIL_UNCONFIRMED', 'Vahvista ensin sähköpostiosoitteesi sinulle lähetetystä viestistä.'], ['EXP_STAFF_USE_INVITE', 'Työtilan käyttäjän profiili liitetään kutsulla. Pyydä kutsu KeudaPROn pääkäyttäjältä.'],
  ['EXP_CONSENT', 'Hyväksy tietojen käsittely ennen lähettämistä.'], ['EXP_INCOMPLETE', 'Täydennä osaamisalat ja toteutustavat ennen lähettämistä.'], ['EXP_LOCKED', 'Hakemus on suljettu, eikä tietoja voi enää muuttaa.'],
  ['EXP_INVALID', 'Tarkista kenttien sisältö ja pituus.'], ['EXP_NO_PROFILE', 'Profiilia ei löytynyt.'], ['EXP_AUTH_REQUIRED', 'Kirjaudu ensin sisään.'],
];
export function expertError(error: unknown) { const m = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error); return ERRORS.find(([code]) => m.includes(code))?.[1] ?? 'Tallennus ei onnistunut. Tarkista yhteys ja yritä uudelleen.'; }
export const fiDate = (iso: string | Date | null | undefined) => iso ? new Intl.DateTimeFormat('fi-FI', { timeZone: 'Europe/Helsinki', day: 'numeric', month: 'numeric', year: 'numeric' }).format(new Date(iso)) : '';
export const PORTAL_PATH = '/asiantuntijat';
export const inviteUrl = (origin: string, token: string) => `${origin}${PORTAL_PATH}/kutsu/${token}`;

/** Industry names in Finnish alphabetical order, with the catch-all "Muu …" choices last — one order for every industry list. */
export const sortIndustries = (names: string[]) => [...new Set(names)].sort((a, b) => Number(/^muu\b/i.test(a)) - Number(/^muu\b/i.test(b)) || a.localeCompare(b, 'fi'));

/** Main industries in their fixed display order; each exp_industries row names one in group_name. People store the individual field names only. */
export const INDUSTRY_GROUPS = ['Teollisuus', 'Logistiikka', 'Maanrakennus', 'Luonnonvara-ala', 'Sote', 'Muut toimialat'] as const;
export type IndustryGroups = Record<string, string>;
export const industryGroupMap = (rows: { name: string; group_name?: string | null }[]): IndustryGroups => Object.fromEntries(rows.map(r => [r.name, r.group_name ?? 'Muut toimialat']));
/** A name that is no longer on the shared list, or has an unknown group, falls under "Muut toimialat". */
export const industryGroupOf = (name: string, groups: IndustryGroups) => (INDUSTRY_GROUPS as readonly string[]).includes(groups[name]) ? groups[name] : 'Muut toimialat';
export const groupIndustries = (names: string[], groups: IndustryGroups) => INDUSTRY_GROUPS.map(group => ({ group, names: sortIndustries(names.filter(n => industryGroupOf(n, groups) === group)) })).filter(g => g.names.length);
