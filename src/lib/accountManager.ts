import type { Tables } from '@/integrations/supabase/types';
import { attentionItems } from './customerAttention';
import { CUSTOMER_STATES, customerProjectLabel, customerOrderProjectNumber, leadHref, shortDate, type CustomerData, type CustomerRecord } from './customerRegister';
import { projectNo } from './crm';
import { DIRECT_TARGET, customerTaskHref } from './customerTasks';

/**
 * Asiakkuusjohtaja: a reading assistant over the shared customer register. Everything here is derived on read from
 * CustomerData (no table, no notification rows); a finding has one stable key, so repeated reads and a later staff
 * digest (accountManagerReport + digestFor) show the same finding once. Nothing here writes, sends or decides.
 */
export const AGREEMENT_DAYS = 90;
export const CONTACT_DAYS = 60;
const DAY = 86_400_000;

export type Framework = Pick<Tables<'crm_frameworks'>, 'id' | 'organization_id' | 'name' | 'status' | 'valid_from' | 'valid_to'>;
export const CATEGORIES = {
  owner: 'Vastuuhenkilö puuttuu', next_step: 'Seuraava tehtävä puuttuu', task_overdue: 'Tehtävä myöhässä', no_contact: 'Ei kirjattua yhteydenpitoa',
  agreement: 'Sopimus päättymässä', data: 'Perustietoja puuttuu', followup: 'Mahdollinen jatkomyynti',
} as const;
export type Category = keyof typeof CATEGORIES;
export const SECTIONS = {
  huomio: { title: 'Huomiota tarvitsevat asiakkuudet', categories: ['task_overdue', 'next_step', 'no_contact', 'owner'] },
  sopimukset: { title: 'Lähestyvät sopimusten päättymiset', categories: ['agreement'] },
  tiedot: { title: 'Puutteelliset tiedot', categories: ['data'] },
  jatkomyynti: { title: 'Mahdolliset jatkomyynnin aiheet', categories: ['followup'] },
} as const satisfies Record<string, { title: string; categories: readonly Category[] }>;
export type SectionKey = keyof typeof SECTIONS;

/** What accepting a proposal opens. It only opens an existing form, prefilled; the person saves through the existing write path. */
export type Proposal =
  | { kind: 'task'; label: string; leadId: string; title: string; ownerId: string | null; dueInDays: number }
  /** A task directly on the customer: used when the customer has no open sales case to carry it. */
  | { kind: 'customerTask'; label: string; title: string; ownerId: string | null; dueInDays: number }
  | { kind: 'card'; label: string; fix: 'owner' | 'businessId' | 'contact' | 'work' | 'size'; title?: string }
  | { kind: 'link'; label: string; href: string };
export type Finding = {
  key: string; orgId: string; orgName: string; ownerId: string | null; category: Category;
  /** Plain statement of the stored fact. */ statement: string;
  /** Which record the statement rests on; carries the project number when the record belongs to a project. */ source: string;
  sourceDate: string | null; uncertainty: string | null; reason: string;
  /** Straight to the customer card. */ href: string;
  /** The customer has open work: such rows are ranked first. */ live: boolean; proposal: Proposal;
};

export const cardHref = (orgId: string, query = '') => `/admin/asiakkaat/${encodeURIComponent(orgId)}${query ? `?${query}` : ''}`;
const openLead = (status: string) => !['koulutukseen', 'ei jatkoon'].includes(status);
const closedDelivery = (status: string) => ['päättynyt', 'peruttu'].includes(status);
const OFFER_STATUS: Record<string, string> = { draft: 'luonnos', sent: 'lähetetty', accepted: 'hyväksytty' };
export const SEVERA_CONTACT_NOTE = 'Severan aikaista yhteydenpitoa ei ole tuotu työtilaan.';
export const LEGACY_NOTE = 'Severa-historian tila, ajankohta, arvo ja laskutus ovat vahvistamatta.';

/** Existing TaskForm prefill: read by the sales card, never saved by the link. */
export function taskDue(now: number, days: number) {
  const d = new Date(now + days * DAY);
  while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() + 1);
  return `${d.toISOString().slice(0, 10)}T09:00`;
}
export function proposalHref(p: Proposal, orgId: string, now = Date.now()) {
  if (p.kind === 'link') return p.href;
  if (p.kind === 'customerTask') return cardHref(orgId, new URLSearchParams({ osio: 'yhteenveto', korjaa: 'customer-task', ehdotus_tehtava: p.title.slice(0, 200), ehdotus_maaraaika: taskDue(now, p.dueInDays), ...(p.ownerId ? { ehdotus_vastuu: p.ownerId } : {}) }).toString());
  if (p.kind === 'card') return cardHref(orgId, new URLSearchParams({ korjaa: p.fix, ...(p.title ? { ehdotus_nimi: p.title.slice(0, 200) } : {}) }).toString());
  return `${leadHref(p.leadId)}&${new URLSearchParams({ kortti: 'yhteenveto', korjaa: 'task-title', ehdotus_tehtava: p.title.slice(0, 200), ehdotus_maaraaika: taskDue(now, p.dueInDays), ...(p.ownerId ? { ehdotus_vastuu: p.ownerId } : {}), paluuKortti: cardHref(orgId) })}`;
}

export const liveWork = (r: Pick<CustomerRecord, 'state' | 'openOffers' | 'leads'>) => r.state === 'active' || r.openOffers.length > 0 || r.leads.some(l => openLead(l.status));
const boughtOrders = (r: Pick<CustomerRecord, 'orders'>) => r.orders.filter(o => !o.cancelled_at);
/** Register gaps that are listed row by row only for customers with live work or an order; the rest are one counted group. */
export const GAPS = { contact: 'Yhteyshenkilö puuttuu', size: 'Kokoluokka puuttuu', businessId: 'Y-tunnus puuttuu' } as const;
export type Gap = keyof typeof GAPS;
export const hasGap = (r: Pick<CustomerRecord, 'organization' | 'contacts'>, gap: Gap) =>
  gap === 'contact' ? r.contacts.length === 0 : gap === 'size' ? (r.organization.size_class ?? 'ei_maaritelty') === 'ei_maaritelty' : !r.organization.business_id?.trim();
const individually = (r: Pick<CustomerRecord, 'state' | 'openOffers' | 'leads' | 'orders'>) => liveWork(r) || r.orders.length > 0;
/** The customers behind a counted gap group: the filtered organisation list shows exactly these. */
export const inGapGroup = (r: CustomerRecord, gap: Gap) => !individually(r) && hasGap(r, gap);
/** The lead a customer-level task would sit on: the newest open sales case; without one the task goes directly on the customer (taskProposal). */
export const taskLead = (r: Pick<CustomerRecord, 'leads'>) => [...r.leads].filter(l => openLead(l.status)).sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))[0];

/** Where an accepted task proposal lands: the newest open sales case's task form, otherwise the customer-task form on the customer card. Never the "add sales work" form. */
export function taskProposal(r: Pick<CustomerRecord, 'leads' | 'organization'>, title: string, dueInDays = 3): Proposal {
  const lead = taskLead(r);
  return lead ? { kind: 'task', label: 'Luo tehtävä', leadId: lead.id, title, ownerId: lead.owner_id ?? r.organization.owner_id, dueInDays }
    : { kind: 'customerTask', label: 'Luo asiakkuustehtävä', title, ownerId: r.organization.owner_id, dueInDays };
}

/** Start of the stored contact history: the first interaction in the workspace. Before it nothing can be concluded. */
export const historyStart = (data: Pick<CustomerData, 'interactions'>) => data.interactions.reduce<string | null>((min, i) => !min || i.occurred_at < min ? i.occurred_at : min, null);

export function customerFindings(r: CustomerRecord, frameworks: Framework[], history: string | null, now = Date.now()): Finding[] {
  const o = r.organization; const live = liveWork(r); const out: Finding[] = [];
  const add = (f: Omit<Finding, 'orgId' | 'orgName' | 'ownerId' | 'href' | 'live'>) => out.push({ ...f, orgId: o.id, orgName: o.name, ownerId: o.owner_id, href: cardHref(o.id), live });
  const label = (leadId: string) => customerProjectLabel(r, leadId);
  const leadOwner = (leadId: string) => r.leads.find(l => l.id === leadId)?.owner_id ?? o.owner_id;
  const attention = attentionItems(r);
  const today = new Date(now).toISOString().slice(0, 10);

  // Owner and overdue tasks: the wording and fix targets of attentionItems, never a second rule.
  const owner = attention.find(i => i.key === 'owner');
  if (owner) add({ key: `owner:${o.id}`, category: 'owner', statement: owner.why, source: 'Asiakkaan perustiedot', sourceDate: o.updated_at, uncertainty: null, reason: owner.fix, proposal: { kind: 'card', label: owner.action.label, fix: 'owner' } });
  for (const t of r.overdue) { const a = attention.find(i => i.key === `task-${t.id}`); if (!a) continue;
    add({ key: `task-overdue:${t.id}`, category: 'task_overdue', statement: a.why, source: `Tehtävä · ${label(t.lead_id)}`, sourceDate: t.due_at, uncertainty: null, reason: a.fix, proposal: { kind: 'link', label: a.action.label, href: a.action.kind === 'link' ? a.action.href : leadHref(t.lead_id) } }); }

  // Overdue task directly on the customer: one finding per task, keyed by the task.
  for (const t of r.customerOverdue) { const a = attention.find(i => i.key === `ctask-${t.id}`); if (!a) continue;
    add({ key: `customer-task-overdue:${t.id}`, category: 'task_overdue', statement: a.why, source: `Asiakkuustehtävä · ${DIRECT_TARGET.toLowerCase()}`, sourceDate: t.due_at, uncertainty: null, reason: a.fix, proposal: { kind: 'link', label: a.action.label, href: customerTaskHref(o.id, t.id) } }); }

  // Open offer whose sales case has no open task.
  const pending = r.tasks.filter(t => !t.completed_at);
  const offerLeads = new Set<string>();
  for (const offer of r.openOffers) { if (pending.some(t => t.lead_id === offer.lead_id)) continue; offerLeads.add(offer.lead_id);
    add({ key: `offer-no-task:${offer.id}`, category: 'next_step', statement: `Avoimella tarjouksella ”${label(offer.lead_id)}” (${OFFER_STATUS[offer.status] ?? offer.status}) ei ole seuraavaa tehtävää`, source: `Tarjous · ${label(offer.lead_id)}`, sourceDate: offer.created_at, uncertainty: null,
      reason: 'Sovi seuraava tehtävä ja määräaika, jotta tarjous etenee.', proposal: { kind: 'task', label: 'Luo tehtävä', leadId: offer.lead_id, title: `Ota yhteyttä tarjouksesta: ${offer.title}`, ownerId: leadOwner(offer.lead_id), dueInDays: 3 } }); }
  // Open sales case without an offer and without a next task: the existing attention reason.
  for (const l of r.noNext) { if (offerLeads.has(l.id)) continue; const a = attention.find(i => i.key === `next-${l.id}`); if (!a) continue;
    add({ key: `lead-no-task:${l.id}`, category: 'next_step', statement: a.why, source: `Myyntityö · ${label(l.id)}`, sourceDate: l.created_at, uncertainty: null, reason: a.fix, proposal: { kind: 'task', label: 'Luo tehtävä', leadId: l.id, title: 'Sovi jatkotoimi asiakkaan kanssa', ownerId: leadOwner(l.id), dueInDays: 3 } }); }

  // Agreements: in force and ending within 90 days, or already past their end date while still in force.
  const mine = frameworks.filter(f => f.organization_id === o.id && f.status === 'voimassa' && f.valid_to);
  for (const f of mine) { const days = Math.round((Date.parse(f.valid_to!) - Date.parse(today)) / DAY); if (days > AGREEMENT_DAYS) continue;
    const ended = days < 0;
    add({ key: `${ended ? 'agreement-ended' : 'agreement-ending'}:${f.id}`, category: 'agreement', statement: ended ? `Puitesopimus ”${f.name}” päättyi ${shortDate(f.valid_to)}, mutta on yhä tilassa Voimassa` : `Puitesopimus ”${f.name}” päättyy ${shortDate(f.valid_to)} (${days === 0 ? 'tänään' : `${days} päivän päästä`})`,
      source: `Puitesopimus · ${f.name}`, sourceDate: f.valid_to, uncertainty: null, reason: ended ? 'Tarkista, jatketaanko sopimusta vai merkitäänkö se päättyneeksi.' : 'Sovi asiakkaan kanssa, jatketaanko sopimusta.',
      proposal: taskProposal(r, `Sovi puitesopimuksen ”${f.name}” jatkosta`, 5) });
    add({ key: `followup-agreement:${f.id}`, category: 'followup', statement: `Mahdollinen jatkomyynnin aihe: puitesopimuksen ”${f.name}” jatko (sopimus ${ended ? 'päättyi' : 'päättyy'} ${shortDate(f.valid_to)})`, source: `Puitesopimus · ${f.name}`, sourceDate: f.valid_to,
      uncertainty: 'Päättymispäivä ei kerro, haluaako asiakas jatkaa.', reason: 'Aihe perustuu vain sopimuksen päättymispäivään.', proposal: { kind: 'card', label: 'Lisää myyntityö', fix: 'work', title: `Puitesopimuksen ”${f.name}” jatko` } }); }

  // Active customer without a logged interaction for 60 days, counted only inside the stored history.
  if (live && history && r.leads.length) {
    const last = r.interactions[0]?.occurred_at ?? null;
    const firstCase = r.leads.reduce((min, l) => l.created_at < min ? l.created_at : min, r.leads[0].created_at);
    const from = last ?? (firstCase > history ? firstCase : history);
    if (now - Date.parse(from) >= CONTACT_DAYS * DAY) {
      add({ key: `no-contact:${o.id}`, category: 'no_contact', statement: last ? `Viimeisin työtilaan kirjattu yhteydenpito on ${shortDate(last)} (${Math.floor((now - Date.parse(last)) / DAY)} päivää sitten)` : `Työtilaan ei ole kirjattu yhteydenpitoa (seurantajakso alkaa ${shortDate(from)})`,
        source: last ? `Yhteydenpitohistoria · ${label(r.interactions[0].lead_id)}` : 'Yhteydenpitohistoria', sourceDate: from, uncertainty: last ? 'Vain työtilaan kirjattu yhteydenpito näkyy; muualla hoidettu yhteydenpito voi puuttua.' : SEVERA_CONTACT_NOTE,
        reason: 'Asiakkaalla on avointa työtä. Tarkista, onko yhteyttä pidetty, ja kirjaa se tai sovi yhteydenotto.', proposal: taskProposal(r, 'Ota yhteyttä asiakkaaseen') }); }
  }

  // Essential basic data; register-wide gaps are raised row by row only where there is live work or an order.
  const base = { category: 'data' as const, source: 'Asiakkaan perustiedot', sourceDate: o.updated_at, uncertainty: null };
  if (individually(r)) {
    const bid = attention.find(i => i.key === 'business-id');
    if (bid) add({ ...base, key: `data-business-id:${o.id}`, statement: bid.why, reason: bid.fix, proposal: { kind: 'card', label: bid.action.label, fix: 'businessId' } });
    if (hasGap(r, 'contact')) add({ ...base, key: `data-contact:${o.id}`, statement: 'Asiakkaalla ei ole yhteyshenkilöä', reason: 'Lisää yhteyshenkilö, jotta tarjoukset ja tilaukset voidaan osoittaa oikealle henkilölle.', proposal: { kind: 'card', label: 'Lisää yhteyshenkilö', fix: 'contact' } });
    if (hasGap(r, 'size')) add({ ...base, key: `data-size:${o.id}`, statement: 'Asiakkaan kokoluokka puuttuu', reason: 'Valitse kokoluokka asiakaskortin yläosasta.', proposal: { kind: 'card', label: 'Valitse kokoluokka', fix: 'size' } });
  }
  for (const c of r.contacts) if (c.organization_id === o.id && !(c.email ?? '').includes('@'))
    add({ ...base, key: `data-contact-email:${c.id}`, source: `Yhteyshenkilö · ${c.name}`, sourceDate: c.updated_at, statement: `Yhteyshenkilöllä ${c.name} ei ole sähköpostiosoitetta`, reason: 'Lisää sähköposti henkilökortilla.', proposal: { kind: 'link', label: 'Avaa henkilökortti', href: `/admin/asiakkaat/henkilot/${encodeURIComponent(c.id)}` } });

  // Possible follow-up topics: stored facts only, never a claim of need or intent.
  const bought = boughtOrders(r); const hasOpenSales = r.leads.some(l => openLead(l.status)) || r.openOffers.length > 0;
  if (bought.length && !hasOpenSales) { const lastOrder = [...bought].sort((a, b) => b.confirmed_at.localeCompare(a.confirmed_at))[0];
    add({ key: `followup-bought:${o.id}`, category: 'followup', statement: `Mahdollinen jatkomyynnin aihe: asiakas on ostanut aiemmin (viimeisin vahvistettu tilaus ”${label(lastOrder.lead_id)}” ${shortDate(lastOrder.confirmed_at)}), eikä avointa myyntityötä ole`, source: `Tilaus · ${label(lastOrder.lead_id)}`, sourceDate: lastOrder.confirmed_at,
      uncertainty: 'Aiempi osto ei kerro uudesta tarpeesta.', reason: 'Aihe perustuu vain aiempaan tilaukseen.', proposal: { kind: 'card', label: 'Lisää myyntityö', fix: 'work' } }); }
  if (r.legacyProjects.length && !live && !r.deliveries.some(d => !d.archived_at && !closedDelivery(d.production_status))) {
    const numbers = r.legacyProjects.map(p => p.source_project_no).sort();
    add({ key: `followup-legacy:${o.id}`, category: 'followup', statement: `Mahdollinen jatkomyynnin aihe: Severa-historiassa on ${r.legacyProjects.length === 1 ? '1 projekti' : `${r.legacyProjects.length} projektia`}, eikä työtilassa ole nykyistä työtä`, source: `Severa-historia · projekti${numbers.length > 1 ? 't' : ''} ${numbers.slice(0, 3).join(', ')}${numbers.length > 3 ? ` + ${numbers.length - 3} muuta` : ''}`, sourceDate: null,
      uncertainty: LEGACY_NOTE, reason: 'Aihe perustuu vain siihen, että asiakkaalla on Severa-projekteja. Tarkista historia ennen yhteydenottoa.', proposal: { kind: 'link', label: 'Avaa Severa-historia', href: cardHref(o.id, 'osio=severa') } }); }
  return out;
}

const ORDER: Category[] = ['task_overdue', 'next_step', 'no_contact', 'agreement', 'owner', 'data', 'followup'];
/** `leadId` is null for a task directly on the customer; `project` then reads "Suoraan asiakkaalle" and `href` opens the task on the customer card. */
export type OpenTask = { id: string; title: string; orgId: string; orgName: string; accountOwnerId: string | null; leadId: string | null; project: string; ownerId: string; dueAt: string; overdue: boolean; href: string };
export type GapGroup = { gap: Gap; label: string; count: number; href: string };
export type Report = { findings: Finding[]; tasks: OpenTask[]; gaps: GapGroup[]; historyStart: string | null };

/** One read of the whole register: findings (once per stable key, customers with live work first), open customer tasks and counted register gaps. */
export function accountManagerReport(records: CustomerRecord[], data: Pick<CustomerData, 'interactions'> & { frameworks?: Framework[] }, now = Date.now()): Report {
  const history = historyStart(data); const seen = new Set<string>(); const findings: Finding[] = [];
  for (const r of records) for (const f of customerFindings(r, data.frameworks ?? [], history, now)) if (!seen.has(f.key)) { seen.add(f.key); findings.push(f); }
  findings.sort((a, b) => Number(b.live) - Number(a.live) || ORDER.indexOf(a.category) - ORDER.indexOf(b.category) || a.orgName.localeCompare(b.orgName, 'fi') || a.key.localeCompare(b.key));
  const tasks: OpenTask[] = records.flatMap(r => r.allTasks.filter(t => !t.completedAt).map(t => ({ id: t.id, title: t.title, orgId: r.organization.id, orgName: r.organization.name, accountOwnerId: r.organization.owner_id, leadId: t.leadId, project: t.leadId ? customerProjectLabel(r, t.leadId) : DIRECT_TARGET,
    ownerId: t.ownerId, dueAt: t.dueAt, overdue: Date.parse(t.dueAt) < now, href: t.leadId ? `${leadHref(t.leadId)}&paluuKortti=${encodeURIComponent(cardHref(r.organization.id))}` : customerTaskHref(r.organization.id, t.id) })))
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt) || a.id.localeCompare(b.id));
  const gaps = (Object.keys(GAPS) as Gap[]).map(gap => ({ gap, label: GAPS[gap], count: records.filter(r => inGapGroup(r, gap)).length, href: `/admin/asiakkaat?puute=${gap}` })).filter(g => g.count > 0);
  return { findings, tasks, gaps, historyStart: history };
}

export type OwnerSummary = { customers: number; active: number; openTasks: number; overdueTasks: number; openOffers: number; byCategory: Record<Category, number> };
/** A chosen account owner's portfolio ('all' = everyone, 'none' = customers without an owner). */
export const ownsCustomer = (owner: string, ownerId: string | null) => owner === 'all' || (owner === 'none' ? !ownerId : ownerId === owner);
export function ownerSummary(records: CustomerRecord[], report: Report, owner: string): OwnerSummary {
  const mine = records.filter(r => ownsCustomer(owner, r.organization.owner_id)); const tasks = report.tasks.filter(t => ownsCustomer(owner, t.accountOwnerId));
  const byCategory = Object.fromEntries(ORDER.map(c => [c, 0])) as Record<Category, number>;
  for (const f of report.findings) if (ownsCustomer(owner, f.ownerId)) byCategory[f.category] += 1;
  return { customers: mine.length, active: mine.filter(liveWork).length, openTasks: tasks.length, overdueTasks: tasks.filter(t => t.overdue).length, openOffers: mine.reduce((n, r) => n + r.openOffers.length, 0), byCategory };
}
/** What a later daily or weekly staff digest would carry for one owner; nothing schedules or sends it yet. */
export function digestFor(records: CustomerRecord[], report: Report, owner: string) {
  return { summary: ownerSummary(records, report, owner), findings: report.findings.filter(f => ownsCustomer(owner, f.ownerId) && f.category !== 'followup' && (f.live || f.category !== 'data')), tasks: report.tasks.filter(t => ownsCustomer(owner, t.accountOwnerId)) };
}

export type SituationLine = { label: string; text: string; source: string; date: string | null; uncertainty: string | null };
/** Rule-based situation picture of one customer for the card; works without AI. */
export function situationPicture(r: CustomerRecord, frameworks: Framework[], person: (id: string | null) => string, now = Date.now()): SituationLine[] {
  const lines: SituationLine[] = []; const label = (id: string) => customerProjectLabel(r, id);
  const bought = boughtOrders(r); const last = [...bought].sort((a, b) => b.confirmed_at.localeCompare(a.confirmed_at))[0];
  lines.push({ label: 'Asiakkuuden tilanne', text: CUSTOMER_STATES[r.state], source: 'Tilaukset ja koulutukset', date: last?.confirmed_at ?? null, uncertainty: r.state === 'unknown' ? 'Työtilassa ei ole myyntityötä, tarjousta eikä tilausta, joten tilannetta ei voi arvioida.' : null });
  lines.push({ label: 'Ostohistoria työtilassa', text: bought.length ? `${bought.length === 1 ? '1 vahvistettu tilaus' : `${bought.length} vahvistettua tilausta`}, viimeisin ”${label(last.lead_id)}” ${shortDate(last.confirmed_at)}` : 'Ei vahvistettuja tilauksia työtilassa', source: 'Tilaukset', date: last?.confirmed_at ?? null, uncertainty: null });
  if (r.legacyProjects.length) lines.push({ label: 'Severa-historia', text: `${r.legacyProjects.length === 1 ? '1 projekti' : `${r.legacyProjects.length} projektia`}: ${r.legacyProjects.slice(0, 3).map(p => `${p.source_project_no} ${p.contains_person_name ? '(nimi piilotettu)' : p.name}`).join('; ')}${r.legacyProjects.length > 3 ? ` + ${r.legacyProjects.length - 3} muuta` : ''}`, source: 'Severa-historia', date: null, uncertainty: LEGACY_NOTE });
  for (const f of frameworks.filter(f => f.organization_id === r.organization.id && f.status === 'voimassa')) lines.push({ label: 'Puitesopimus', text: `${f.name}, voimassa ${shortDate(f.valid_from)}–${shortDate(f.valid_to)}`, source: `Puitesopimus · ${f.name}`, date: f.valid_to, uncertainty: null });
  for (const o of r.openOffers) lines.push({ label: 'Avoin tarjous', text: `${label(o.lead_id)} (${OFFER_STATUS[o.status] ?? o.status})`, source: `Tarjous · ${label(o.lead_id)}`, date: o.created_at, uncertainty: null });
  for (const d of r.deliveries.filter(d => !d.archived_at && !closedDelivery(d.production_status))) lines.push({ label: 'Sovittu koulutus', text: `${[projectNo(customerOrderProjectNumber(r, d.order_id)), d.title].filter(Boolean).join(' · ')} (${d.production_status})`, source: `Koulutus · ${[projectNo(customerOrderProjectNumber(r, d.order_id)), d.title].filter(Boolean).join(' · ')}`, date: r.orders.find(o => o.id === d.order_id)?.starts_on ?? null, uncertainty: null });
  const pending = r.allTasks.filter(t => !t.completedAt);
  if (pending.length) for (const t of pending.slice(0, 3)) lines.push({ label: Date.parse(t.dueAt) < now ? 'Tehtävä myöhässä' : 'Seuraava tehtävä', text: `${t.title} · ${person(t.ownerId)}`, source: t.leadId ? `Tehtävä · ${label(t.leadId)}` : `Asiakkuustehtävä · ${DIRECT_TARGET.toLowerCase()}`, date: t.dueAt, uncertainty: null });
  else lines.push({ label: 'Seuraava tehtävä', text: 'Ei sovittuja avoimia tehtäviä', source: 'Tehtävät', date: null, uncertainty: null });
  const contact = r.interactions[0];
  lines.push(contact ? { label: 'Viimeisin kirjattu yhteydenpito', text: shortDate(contact.occurred_at), source: `Yhteydenpitohistoria · ${label(contact.lead_id)}`, date: contact.occurred_at, uncertainty: null }
    : { label: 'Yhteydenpito', text: 'Työtilaan ei ole kirjattu yhteydenpitoa', source: 'Yhteydenpitohistoria', date: null, uncertainty: SEVERA_CONTACT_NOTE });
  const missing = [...(Object.keys(GAPS) as Gap[]).filter(g => hasGap(r, g)).map(g => GAPS[g]), ...(r.organization.owner_id ? [] : ['Asiakkuusvastaava puuttuu']), ...r.contacts.filter(c => !(c.email ?? '').includes('@')).map(c => `Sähköposti puuttuu: ${c.name}`)];
  lines.push({ label: 'Puuttuvat tiedot', text: missing.length ? missing.join(' · ') : 'Perustiedot on täytetty', source: 'Asiakkaan perustiedot', date: r.organization.updated_at, uncertainty: null });
  return lines;
}

/** Rows for the shared "Vie listaus" tool. */
export const FINDING_EXPORT_HEADERS = ['Asiakas', 'Luokka', 'Havainto', 'Lähde', 'Lähteen ajankohta', 'Epävarmuus', 'Ehdotus', 'Asiakkuusvastaava'];
export const findingExportRows = (rows: Finding[], person: (id: string | null) => string) => rows.map(f => [f.orgName, CATEGORIES[f.category], f.statement, f.source, f.sourceDate ? shortDate(f.sourceDate) : '', f.uncertainty ?? '', f.proposal.label, person(f.ownerId)]);
export const TASK_EXPORT_HEADERS = ['Tehtävä', 'Asiakas', 'Kohde', 'Määräaika', 'Tehtävän vastuuhenkilö', 'Tila'];
export const taskExportRows = (rows: OpenTask[], person: (id: string | null) => string) => rows.map(t => [t.title, t.orgName, t.project, shortDate(t.dueAt), person(t.ownerId), t.overdue ? 'Myöhässä' : 'Avoin']);

/** Only rule-based proposal keys are remembered in the workspace; AI proposal keys carry AI text and stay in the browser session. */
export const isStoredRejection = (key: string) => !key.startsWith('ai:') && key.length >= 3 && key.length <= 120;
