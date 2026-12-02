// Pure parsing of PRH/YTJ open data API v3 company objects. Finnish texts (languageCode "1") preferred.
export type RegistryCompany = {
  businessId: string; name: string; companyForm: string | null; businessLine: string | null;
  street: string | null; postalCode: string | null; city: string | null; website: string | null;
  status: string; active: boolean;
};
type Desc = { languageCode?: string; description?: string };
type Any = Record<string, any>;

export function normalizeBusinessId(value: string | null | undefined): string | null {
  let s = (value ?? "").replace(/\s/g, "");
  if (/^\d{8}$/.test(s)) s = `${s.slice(0, 7)}-${s[7]}`;
  if (!/^\d{7}-\d$/.test(s)) return null;
  const w = [7, 9, 10, 5, 8, 4, 2];
  const r = w.reduce((t, k, i) => t + k * Number(s[i]), 0) % 11;
  if (r === 1) return null;
  return (r === 0 ? 0 : 11 - r) === Number(s[8]) ? s : null;
}
const fi = (d?: Desc[]) => d?.find((x) => x.languageCode === "1")?.description ?? d?.[0]?.description ?? null;
const current = <T extends Any>(rows?: T[]) => (rows ?? []).filter((r) => !r.endDate);
const title = (s: string) => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
const clip = (s: string | null, n = 200) => (s ? s.trim().slice(0, n) || null : null);

export function parseCompany(raw: unknown): RegistryCompany | null {
  const c = raw as Any;
  const businessId = normalizeBusinessId(c?.businessId?.value);
  if (!businessId) return null;
  const names = current(c.names as Any[]);
  const name = (names.find((n) => n.type === "1") ?? names[0] ?? (c.names ?? [])[0])?.name;
  if (!name) return null;
  const addresses = (c.addresses ?? []) as Any[];
  const a = addresses.find((x) => x.type === 1 && (x.street || x.postCode)) ?? addresses.find((x) => x.type === 2) ?? null;
  let street: string | null = null;
  if (a) {
    street = [a.street, a.buildingNumber, a.entrance, a.apartmentNumber].filter(Boolean).join(" ").trim()
      || (a.postOfficeBox ? `PL ${a.postOfficeBox}` : "");
    if (a.co) street = `c/o ${a.co}${street ? `, ${street}` : ""}`;
  }
  const office = a?.postOffices?.find((p: Any) => p.languageCode === "1") ?? a?.postOffices?.[0];
  const situations = current(c.companySituations as Any[]).map((s) => fi(s.descriptions) ?? String(s.type)).filter(Boolean);
  const ended = !!c.endDate;
  const status = ended ? `Lopettanut ${c.endDate}` : situations.length ? situations.join(", ") : "Rekisterissä";
  return {
    businessId, name: clip(name)!, companyForm: clip(fi(current(c.companyForms as Any[])[0]?.descriptions)),
    businessLine: clip(fi(c.mainBusinessLine?.descriptions)), street: clip(street), postalCode: clip(a?.postCode ?? null, 10),
    city: office?.city ? clip(title(office.city), 80) : null, website: clip(c.website?.url ?? null),
    status: clip(status)!, active: !ended && situations.length === 0,
  };
}
