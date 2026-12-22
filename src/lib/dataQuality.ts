import type { CustomerData } from './customerRegister';
import { unlinkedLeads, organizationsWithContact } from './customerRegister';

/** Rule-based register checks. They only point at records to review; nothing is merged or changed from here. */
export type QualityKind = 'org_duplicate' | 'contact_duplicate' | 'org_no_business_id' | 'org_no_contact' | 'org_no_owner' | 'contact_no_reach' | 'unlinked_leads';
export type QualityIssue = { key: string; kind: QualityKind; title: string; detail: string; links: { label: string; href: string }[] };
export const QUALITY_KINDS: [QualityKind, string][] = [
  ['org_duplicate', 'Mahdolliset kaksoiskappaleet: organisaatiot'], ['contact_duplicate', 'Mahdolliset kaksoiskappaleet: yhteyshenkilöt'],
  ['unlinked_leads', 'Liittämättömät yhteydenotot'], ['org_no_business_id', 'Y-tunnus puuttuu'], ['org_no_contact', 'Yhteyshenkilö puuttuu'],
  ['org_no_owner', 'Asiakkuusvastaava puuttuu'], ['contact_no_reach', 'Yhteystieto puuttuu'],
];
const orgHref = (id: string) => `/admin/asiakkaat/${encodeURIComponent(id)}`;
const contactHref = (id: string) => `/admin/asiakkaat/henkilot/${encodeURIComponent(id)}`;
/** Company names are compared without legal form, case and punctuation: "Attendo Oy" and "ATTENDO" look alike. */
export const normalizeOrgName = (name: string) => name.toLocaleLowerCase('fi').replace(/[.,]/g, ' ').replace(/\b(oyj|oy|ab|ry|ky|tmi|osk|ltd|inc)\b/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const groups = <T,>(rows: T[], key: (r: T) => string) => { const m = new Map<string, T[]>(); for (const r of rows) { const k = key(r); if (k) m.set(k, [...(m.get(k) ?? []), r]); } return [...m.entries()].filter(([, v]) => v.length > 1); };

export function dataQuality(data: CustomerData): QualityIssue[] {
  const out: QualityIssue[] = [];
  const orgName = new Map(data.organizations.map(o => [o.id, o.name]));
  for (const [k, list] of groups(data.organizations, o => normalizeOrgName(o.name)))
    out.push({ key: `org_dup:${k}`, kind: 'org_duplicate', title: list.map(o => o.name).join(' · '), detail: 'Sama nimi ilman yhtiömuotoa. Tarkista Y-tunnuksista, onko kyse samasta yrityksestä.', links: list.map(o => ({ label: `${o.name}${o.business_id ? ` (${o.business_id})` : ''}`, href: orgHref(o.id) })) });
  for (const [k, list] of groups(data.contacts, c => (c.email ?? '').trim().toLowerCase()))
    out.push({ key: `contact_dup:${k}`, kind: 'contact_duplicate', title: list.map(c => c.name).join(' · '), detail: 'Sama sähköpostiosoite usealla henkilöllä. Henkilöitä ei yhdistetä automaattisesti.', links: list.map(c => ({ label: `${c.name} – ${orgName.get(c.organization_id) ?? 'organisaatio puuttuu'}`, href: contactHref(c.id) })) });
  const unlinked = unlinkedLeads(data.leads).length;
  if (unlinked) out.push({ key: 'unlinked', kind: 'unlinked_leads', title: `${unlinked} yhteydenottoa ilman asiakasta`, detail: 'Liitä yhteydenotto asiakkaaseen, jotta historia näkyy asiakaskortilla.', links: [{ label: 'Avaa liitettävät yhteydenotot', href: '/admin/asiakkaat?jono=liittamattomat' }] });
  const withContact = organizationsWithContact(data);
  for (const o of data.organizations) {
    const link = [{ label: 'Avaa asiakaskortti', href: orgHref(o.id) }];
    if (!o.business_id?.trim()) out.push({ key: `no_bid:${o.id}`, kind: 'org_no_business_id', title: o.name, detail: 'Ilman Y-tunnusta virallisia yritystietoja ei voi hakea eikä tilausta vahvistaa.', links: link });
    if (!withContact.has(o.id)) out.push({ key: `no_contact:${o.id}`, kind: 'org_no_contact', title: o.name, detail: 'Asiakkaalla ei ole yhtään yhteyshenkilöä.', links: link });
    if (!o.owner_id) out.push({ key: `no_owner:${o.id}`, kind: 'org_no_owner', title: o.name, detail: 'Asiakkuudella ei ole vastuuhenkilöä.', links: link });
  }
  for (const c of data.contacts) if (!(c.email ?? '').includes('@') && !c.phone?.trim())
    out.push({ key: `no_reach:${c.id}`, kind: 'contact_no_reach', title: c.name, detail: `${orgName.get(c.organization_id) ?? 'Organisaatio puuttuu'} · ei sähköpostia eikä puhelinnumeroa.`, links: [{ label: 'Avaa henkilökortti', href: contactHref(c.id) }] });
  return out;
}
