// Fallback sources for business IDs missing from the PRH open data (municipalities, state agencies,
// wellbeing counties, VAT-registered associations): the EU VAT register (VIES) and the public-sector
// organisation register (Suomi.fi PTV). Pure parsing only; index.ts does the fetching.
import type { RegistryCompany } from "./prh.ts";

type Any = Record<string, any>;
const clip = (s: string | null | undefined, n = 200) => (s ? s.trim().slice(0, n) || null : null);
const title = (s: string) => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
const blank = (s: unknown) => typeof s !== "string" || !s.trim() || /^-+$/.test(s.trim());

/** VIES answer for one Finnish VAT number: name plus an address whose last line is "postcode CITY". */
export function parseVies(raw: unknown, businessId: string): RegistryCompany | null {
  const v = raw as Any;
  if (v?.isValid !== true || blank(v.name)) return null;
  const lines = blank(v.address) ? [] : String(v.address).split(/\n/).map((l) => l.trim()).filter(Boolean);
  const last = lines.length ? /^(\d{5})\s+(.+)$/.exec(lines[lines.length - 1]) : null;
  const street = (last ? lines.slice(0, -1) : lines).join(", ").replace(/^c\/o(?=\S)/i, "c/o ");
  return {
    businessId, name: clip(v.name)!, companyForm: null, businessLine: null,
    street: clip(street), postalCode: last ? last[1] : null, city: last ? clip(title(last[2]), 80) : null,
    website: null, status: "Rekisterissä", active: true,
  };
}

const PTV_FORMS: Record<string, string> = {
  Municipality: "Kunta", State: "Valtion virasto tai laitos", RegionalOrganization: "Alueellinen julkisorganisaatio",
  Region: "Hyvinvointialue", Organization: "Julkisoikeudellinen yhteisö", Company: "Yritys",
};
const fiText = (rows: Any[] | undefined) => (rows ?? []).find((x) => x.language === "fi")?.value ?? (rows ?? [])[0]?.value ?? null;

/** Organisation form shared by every published PTV organisation with this business ID, else null. */
export function ptvForm(raw: unknown): string | null {
  const rows = (Array.isArray(raw) ? raw : raw ? [raw] : []) as Any[];
  const types = [...new Set(rows.map((o) => o?.organizationType).filter(Boolean))];
  return types.length === 1 ? PTV_FORMS[types[0]] ?? null : null;
}

/** PTV alone names the organisation only when exactly one uses the business ID: state agencies share theirs. */
export function parsePtv(raw: unknown, businessId: string): RegistryCompany | null {
  const rows = (Array.isArray(raw) ? raw : raw ? [raw] : []) as Any[];
  if (rows.length !== 1 || rows[0]?.businessCode !== businessId) return null;
  const o = rows[0];
  const name = fiText((o.organizationNames as Any[] | undefined)?.filter((n) => n.type === "Name") ?? []) ?? fiText(o.organizationNames);
  if (!name) return null;
  const s = ((o.addresses ?? []) as Any[]).map((a) => a.streetAddress).find((a) => a?.postalCode) ?? null;
  const street = s ? [fiText(s.street), s.streetNumber].filter(Boolean).join(" ") : "";
  return {
    businessId, name: clip(name)!, companyForm: ptvForm(rows), businessLine: null,
    street: clip(street), postalCode: s?.postalCode ?? null, city: s ? clip(title(fiText(s.postOffice) ?? ""), 80) : null,
    website: null, status: "Rekisterissä", active: true,
  };
}
