import { CUSTOMER_STATES, serviceLabel, shortDate, type CustomerLead, type CustomerRecord } from './customerRegister';
import { attentionItems } from './customerAttention';
import { CONTACT_INTERESTS, CONTACT_ROLES, MARKETING_STATUS, MISSING, VERIFY_STATES, type ContactRecord } from './contactRegister';
import { QUALITY_KINDS, type QualityIssue } from './dataQuality';
import { projectNo } from './crm';

/** Export tables of the customer register lists: the same rows and values the list shows, never extra records. */
const eur = (n: number) => n.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (v: string | null | undefined) => v ? shortDate(v) : '';
const known = (v: string) => v === MISSING ? '' : v;
type Person = (id: string | null) => string;

export const ORG_EXPORT_HEADERS = ['Organisaatio', 'Y-tunnus', 'Asiakkuus', 'Asiakkuusvastaava', 'Ostohistoria € (alv 0 %)', 'Tilauksia', 'Viimeisin tilaus', 'Avoimet tarjoukset', 'Avoimet koulutukset', 'Seuraava toimenpide', 'Määräaika', 'Myöhässä olevia tehtäviä', 'Huomiota vaativat asiat', 'Yksiköt', 'Severa-asiakasnumerot', 'Yhteyshenkilöitä'];
export const orgExportRows = (records: CustomerRecord[], person: Person) => records.map(r => [
  r.organization.name, r.organization.business_id ?? '', CUSTOMER_STATES[r.state], person(r.organization.owner_id), eur(r.totalNet), r.orders.length, date(r.lastOrder?.confirmed_at),
  r.openOffers.length, r.deliveries.filter(d => !['päättynyt', 'peruttu'].includes(d.production_status)).length, r.nextStep?.title ?? '', date(r.nextStep?.dueAt), r.overdue.length + r.customerOverdue.length,
  attentionItems(r).map(i => i.why).join(' | '), r.units.map(u => u.name).join(' | '), r.units.map(u => u.source_customer_no).filter(Boolean).join(', '), r.contacts.length,
]);

export const CONTACT_EXPORT_HEADERS = ['Nimi', 'Organisaatio', 'Tehtävänimike', 'Asiakkuusroolit', 'Sähköposti', 'Puhelin', 'Kiinnostusalueet', 'Avainhenkilö', 'Yhteystietojen tarkistus', 'Markkinointikäyttö', 'Yhteydenottoja', 'Tarjouksia', 'Tilauksia', 'Muut asiakkaat', 'Yksiköt', 'Lähde'];
export const contactExportRows = (records: ContactRecord[]) => records.map(r => [
  r.contact.name, r.organizationName, r.jobTitle ?? '', r.roles.map(k => CONTACT_ROLES[k]).join(', '), known(r.email), known(r.phone), r.interests.map(k => CONTACT_INTERESTS[k]).join(', '),
  r.isKeyPerson ? 'Kyllä' : '', VERIFY_STATES[r.verify], MARKETING_STATUS, r.leads.length, r.offers.length, r.orders.length,
  r.links.organizations.filter(o => !o.primary).map(o => o.name).join(' | '), r.links.units.map(u => u.name).join(' | '), r.links.source ?? '',
]);

export const UNLINKED_EXPORT_HEADERS = ['Nimi', 'Ilmoitettu organisaatio', 'Projektinumero', 'Saapunut', 'Palvelu', 'Myyntivastuu', 'Myyntivaihe', 'Sähköposti'];
export const unlinkedExportRows = (leads: CustomerLead[], person: Person) => leads.map(l => [l.name, l.organization ?? '', projectNo(l.project_number) ?? '', date(l.created_at), serviceLabel(l.service_key), person(l.owner_id), l.status, l.email ?? '']);

export const QUALITY_EXPORT_HEADERS = ['Kohde', 'Tarkistuskohta', 'Selite'];
/** Same order as the panel: by check, then as listed. */
export const qualityExportRows = (issues: QualityIssue[]) => QUALITY_KINDS.flatMap(([kind, label]) => issues.filter(i => i.kind === kind).map(i => [i.title, label, i.detail]));
