// Systematic capture for "Tuo tarjous tai keskustelu": what later steps will ask for is named up front, and
// information already written in one field is carried to the structured field that needs it. Everything here is
// a proposal marked uncertain; nothing is approved, and a person can change every value before saving.
import { normalizeBusinessId, parseDay, type ImportFieldKey, type ImportFields } from './offerImport';

const DATE_GROUP = /((?:\d{1,2}\.(?:\d{1,2}\.)?\s*(?:[–-]|,|ja|&)\s*)*)(\d{1,2})\.(\d{1,2})\.(\d{4})/g;
const PART = /(\d{1,2})\.(?:(\d{1,2})\.)?/g;

/** Every calendar day written in the text, in order: "21.10.2026", "21.–22.10.2026", "21.10.–3.11.2026", "21., 22. ja 23.10.2026". */
export function daysInText(text: string | null | undefined): string[] {
  const out: string[] = [];
  for (const m of (text ?? '').matchAll(DATE_GROUP)) {
    const [, prefix, d, mo, y] = m;
    for (const p of prefix.matchAll(PART)) { const iso = parseDay(`${p[1]}.${p[2] ?? mo}.${y}`); if (iso) out.push(iso); }
    const iso = parseDay(`${d}.${mo}.${y}`); if (iso) out.push(iso);
  }
  return [...new Set(out)].sort();
}
/** First and last day written in the text. */
export function windowInText(text: string | null | undefined): { start: string; end: string } | null {
  const days = daysInText(text);
  return days.length ? { start: days[0], end: days[days.length - 1] } : null;
}
/** A named trainer: "kouluttaja Ritva Räisänen", "kouluttajana: Matti Meikäläinen". */
export function trainerInText(text: string | null | undefined): string | null {
  const m = /kouluttaja(?:na|ksi)?\s*:?\s+(\p{Lu}[\p{L}-]+(?:\s+\p{Lu}[\p{L}-]+){1,2})/u.exec(text ?? '');
  return m ? m[1] : null;
}

export type CaptureValues = Record<ImportFieldKey, string>;
export type Carried = Partial<Record<ImportFieldKey, { value: string; from: string }>>;
/** Empty structured fields that another field already answers. Filled fields are never touched. */
export function carryOver(v: CaptureValues): Carried {
  const out: Carried = {};
  const w = windowInText(v.schedule);
  if (w && !v.starts_on.trim()) out.starts_on = { value: w.start, from: 'Päivät ja kellonajat' };
  if (w && !v.ends_on.trim() && (!v.starts_on.trim() || parseDay(v.starts_on)! <= w.end)) out.ends_on = { value: w.end, from: 'Päivät ja kellonajat' };
  if (!v.trainer_wish.trim()) {
    for (const [k, from] of [['schedule', 'Päivät ja kellonajat'], ['other_requests', 'Muut toiveet toteutukseen'], ['location', 'Paikka ja tilatoiveet']] as const) {
      const t = trainerInText(v[k]); if (t) { out.trainer_wish = { value: t, from }; break; }
    }
  }
  return out;
}
/** Applied when saving: what a person wrote once is not asked again later. */
export function withCarried(v: CaptureValues): CaptureValues {
  const next = { ...v };
  for (const [k, c] of Object.entries(carryOver(v))) next[k as ImportFieldKey] = c!.value;
  return next;
}

const OWN_BUSINESS_ID = '2764396-2';
const OWN_EMAIL = /@(keuda|keudapro)\.(fi|com)$/i;
const unsure = (value: string, quote: string) => ({ value, confidence: 'epavarma' as const, quote });
/**
 * Backstop after the model: an uncertain proposal beats an empty field. Only unambiguous finds are used:
 * the one customer email or business ID in the source, and days or a trainer the model put in another field.
 */
export function backfill(fields: ImportFields, source: string): ImportFields {
  const out = { ...fields };
  if (!out.contact_email.value) {
    const emails = [...new Set((source.match(/[^\s<>()"',;:]+@[^\s<>()"',;:]+\.[a-zåäö]{2,}/gi) ?? []).map(e => e.toLowerCase().replace(/\.$/, '')))].filter(e => !OWN_EMAIL.test(e));
    if (emails.length === 1) out.contact_email = unsure(emails[0], emails[0]);
  }
  if (!out.business_id.value) {
    const ids = [...new Set((source.match(/\b\d{7}-\d\b/g) ?? []).map(i => normalizeBusinessId(i)).filter((i): i is string => !!i && i !== OWN_BUSINESS_ID))];
    if (ids.length === 1) out.business_id = unsure(ids[0], ids[0]);
  }
  const values = Object.fromEntries(Object.entries(out).map(([k, f]) => [k, f.value ?? ''])) as CaptureValues;
  for (const [k, c] of Object.entries(carryOver(values))) out[k as ImportFieldKey] = unsure(c!.value, out.schedule.quote ?? c!.from);
  return out;
}

/** The card's own contact fills a missing email (or a missing contact) when the source names the same person or nobody. */
export function cardContact(fields: ImportFields, card: { name?: string | null; email?: string | null } | null | undefined): ImportFields {
  const email = (card?.email ?? '').trim().toLowerCase(); const name = (card?.name ?? '').trim();
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || fields.contact_email.value) return fields;
  const found = (fields.contact_name.value ?? '').trim();
  if (found && found.toLowerCase() !== name.toLowerCase()) return fields;
  if (!found && !name) return fields;
  return { ...fields, contact_name: found ? fields.contact_name : unsure(name, 'Myyntikortin yhteystieto'), contact_email: unsure(email, 'Myyntikortin yhteystieto') };
}

/** What the next steps (order, programme, handoff, billing) will ask for, in the order they ask it. */
export const ASKED_LATER: [ImportFieldKey, string][] = [
  ['contact_name', 'tilaajan yhteyshenkilö (tilaus)'], ['contact_email', 'yhteyshenkilön sähköposti (tilaus)'],
  ['starts_on', 'koulutuksen alkamispäivä (tilaus)'], ['ends_on', 'koulutuksen päättymispäivä (tilaus)'],
  ['participants', 'osallistujamäärä (ohjelma ja kapasiteetti)'], ['location', 'paikka (ohjelma)'],
  ['billing_mode', 'laskutustapa (laskutus)'], ['payment_terms', 'maksuehto (tilaus)'], ['terms', 'sopimusehdot (tilaus)'],
];
/** Later-needed fields that are still empty after carrying over what other fields already say. */
export function missingLater(v: CaptureValues): { key: ImportFieldKey; label: string }[] {
  const full = withCarried(v);
  return ASKED_LATER.filter(([k]) => !full[k].trim()).map(([key, label]) => ({ key, label }));
}
/** A contact is stored in the customer register only with an email; say so before the name is lost. */
export const contactNote = (v: CaptureValues) => v.contact_name.trim() && !v.contact_email.trim()
  ? 'Yhteyshenkilön sähköposti puuttuu. Ilman sitä henkilöä ei tallenneta asiakkaan yhteyshenkilöksi, ja tilausvaihe kysyy hänet uudelleen.' : null;
