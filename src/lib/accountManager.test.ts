import { describe, expect, it } from 'vitest';
import { EMPTY_CUSTOMERS, customerRecord, type CustomerData, type Organization } from './customerRegister';
import { AGREEMENT_DAYS, CONTACT_DAYS, SEVERA_CONTACT_NOTE, LEGACY_NOTE, accountManagerReport, customerFindings, isStoredRejection, digestFor, ownerSummary, proposalHref, situationPicture, taskDue, type Framework } from './accountManager';

const now = Date.parse('2026-12-22T08:00:00Z');
const org = (id: string, patch: Partial<Organization> = {}) => ({ id, name: `TESTI ${id}`, business_id: '1234567-1', owner_id: 'heikki', size_class: 'pieni', updated_at: '2026-12-01T08:00:00Z', ...patch }) as Organization;
const lead = (id: string, organization_id: string, patch: Record<string, unknown> = {}) => ({ id, name: 'TESTI Tilaaja', organization: 'TESTI', organization_id, contact_id: null, mt_personal: false, status: 'uusi', service_key: 'osaaminen', owner_id: 'myyja', created_at: '2026-09-01T08:00:00Z', project_number: null, ...patch }) as CustomerData['leads'][number];
const offer = (id: string, lead_id: string, status = 'sent') => ({ id, lead_id, title: `TESTI tarjous ${id}`, amount: 1000, status, created_at: '2026-12-10T08:00:00Z', expected_close: '2027-01-15' }) as CustomerData['offers'][number];
const task = (id: string, lead_id: string, due_at: string, completed_at: string | null = null) => ({ id, lead_id, title: 'TESTI soita', due_at, completed_at, owner_id: 'myyja' }) as CustomerData['tasks'][number];
const contact = (id: string, organization_id: string, email = 'testi@example.com') => ({ id, organization_id, name: `TESTI Henkilö ${id}`, email, updated_at: '2026-12-01T08:00:00Z' }) as CustomerData['contacts'][number];
const interaction = (id: string, lead_id: string, occurred_at: string) => ({ id, lead_id, kind: 'call', summary: 'TESTI puhelu', occurred_at }) as CustomerData['interactions'][number];
const order = (id: string, lead_id: string, organization_id: string) => ({ id, lead_id, organization_id, offer_version_id: `v-${id}`, confirmed_at: '2026-10-01T08:00:00Z', total_net: 1000, cancelled_at: null, starts_on: '2026-11-01' }) as CustomerData['orders'][number];
const delivery = (id: string, order_id: string, production_status = 'suunnittelu') => ({ id, order_id, title: 'TESTI koulutus', production_status, production_owner_id: 'satu', archived_at: null }) as CustomerData['deliveries'][number];
const fw = (id: string, organization_id: string, valid_to: string, status = 'voimassa') => ({ id, organization_id, name: `TESTI puite ${id}`, status, valid_from: '2026-01-01', valid_to }) as Framework;
const legacy = (id: string, organization_id: string) => ({ id, organization_id, source_project_no: id, name: 'TESTI vanha projekti', path: 'history', contains_person_name: false, source_raw: { Deadline: '2025-05-01', Kehitys: '100 %' }, status: null, verified: {} }) as unknown as NonNullable<CustomerData['legacyProjects']>[number];
const data = (patch: Partial<CustomerData>): CustomerData => ({ ...EMPTY_CUSTOMERS, ...patch });
const report = (d: CustomerData, at = now) => accountManagerReport(d.organizations.map(o => customerRecord(d, o, at)), d, at);
const keys = (d: CustomerData, at = now) => report(d, at).findings.map(f => f.key);
const HISTORY = [interaction('h0', 'elsewhere', '2026-09-01T08:00:00Z')];

describe('Asiakkuusjohtaja findings', () => {
  it('a complete customer with a scheduled next task and recent contact has no findings', () => {
    const d = data({ organizations: [org('a')], contacts: [contact('c', 'a')], leads: [lead('l', 'a')], tasks: [task('t', 'l', '2027-01-10T08:00:00Z')], interactions: [interaction('i', 'l', '2026-12-15T08:00:00Z')] });
    expect(keys(d)).toEqual([]);
  });
  it('a missing owner reuses the attention reason and opens the owner field', () => {
    const d = data({ organizations: [org('a', { owner_id: null })] });
    const f = report(d).findings.find(x => x.category === 'owner')!;
    expect(f.key).toBe('owner:a'); expect(f.statement).toBe('Asiakkuusvastaava puuttuu');
    expect(proposalHref(f.proposal, 'a', now)).toBe('/admin/asiakkaat/a?korjaa=owner');
  });
  it('an open offer whose sales case has no open task is raised with its project number; a scheduled task clears it', () => {
    const base = { organizations: [org('a')], contacts: [contact('c', 'a')], leads: [lead('l', 'a', { project_number: 2002 })], offers: [offer('o', 'l')], interactions: [interaction('i', 'l', '2026-12-15T08:00:00Z')] };
    const f = report(data(base)).findings.filter(x => x.category === 'next_step');
    expect(f.map(x => x.key)).toEqual(['offer-no-task:o']);
    expect(f[0].statement).toContain('#2002'); expect(f[0].source).toBe('Tarjous · #2002 · TESTI tarjous o'); expect(f[0].sourceDate).toBe('2026-12-10T08:00:00Z');
    expect(keys(data({ ...base, tasks: [task('t', 'l', '2027-01-05T08:00:00Z')] }))).toEqual([]);
    // A completed task is not a next task.
    expect(keys(data({ ...base, tasks: [task('t', 'l', '2026-12-01T08:00:00Z', '2026-12-02T08:00:00Z')] }))).toEqual(['offer-no-task:o']);
  });
  it('declined and withdrawn offers are not open offers', () => {
    const d = data({ organizations: [org('a')], contacts: [contact('c', 'a')], leads: [lead('l', 'a', { status: 'ei jatkoon' })], offers: [offer('o', 'l', 'declined'), offer('p', 'l', 'withdrawn')] });
    expect(keys(d)).toEqual([]);
  });
  it('a task past its due date is raised once; a task due later is not', () => {
    const base = { organizations: [org('a')], contacts: [contact('c', 'a')], leads: [lead('l', 'a', { project_number: 2003 })], interactions: [interaction('i', 'l', '2026-12-15T08:00:00Z')] };
    const f = report(data({ ...base, tasks: [task('t', 'l', '2026-12-20T08:00:00Z')] })).findings;
    expect(f.map(x => x.key)).toEqual(['task-overdue:t']); expect(f[0].statement).toContain('myöhässä'); expect(f[0].source).toContain('#2003'); expect(f[0].sourceDate).toBe('2026-12-20T08:00:00Z');
    expect(keys(data({ ...base, tasks: [task('t', 'l', '2026-12-23T08:00:00Z')] }))).toEqual([]);
  });
  it(`an agreement in force ending within ${AGREEMENT_DAYS} days is raised; later, draft and ended ones are not`, () => {
    const d = (frameworks: Framework[]) => data({ organizations: [org('a')], contacts: [contact('c', 'a')], frameworks });
    expect(keys(d([fw('f', 'a', '2027-03-22')]))).toEqual(['agreement-ending:f', 'followup-agreement:f']);
    expect(report(d([fw('f', 'a', '2027-03-22')])).findings[0].statement).toContain('90 päivän päästä');
    expect(keys(d([fw('f', 'a', '2027-03-23')]))).toEqual([]);
    expect(keys(d([fw('f', 'a', '2027-01-10', 'luonnos'), fw('g', 'a', '2027-01-10', 'paattynyt')]))).toEqual([]);
  });
  it('an agreement past its end date but still in force is raised as ended', () => {
    const f = report(data({ organizations: [org('a')], contacts: [contact('c', 'a')], frameworks: [fw('f', 'a', '2026-12-01')] })).findings[0];
    expect(f.key).toBe('agreement-ended:f'); expect(f.statement).toContain('päättyi'); expect(f.statement).toContain('yhä tilassa Voimassa');
  });
  it(`an active customer with no logged interaction for ${CONTACT_DAYS} days is raised from its last interaction`, () => {
    const base = { organizations: [org('a')], contacts: [contact('c', 'a')], leads: [lead('l', 'a')], tasks: [task('t', 'l', '2027-01-10T08:00:00Z')] };
    const old = report(data({ ...base, interactions: [interaction('i', 'l', '2026-10-23T07:00:00Z')] })).findings;
    expect(old.map(x => x.key)).toEqual(['no-contact:a']); expect(old[0].statement).toContain('Viimeisin työtilaan kirjattu yhteydenpito'); expect(old[0].sourceDate).toBe('2026-10-23T07:00:00Z');
    expect(keys(data({ ...base, interactions: [interaction('i', 'l', '2026-10-24T08:00:00Z')] }))).toEqual([]);
  });
  it('missing contact history is never reported as "not contacted": the statement names the workspace and the Severa gap', () => {
    const d = data({ organizations: [org('a')], contacts: [contact('c', 'a')], leads: [lead('l', 'a')], tasks: [task('t', 'l', '2027-01-10T08:00:00Z')], interactions: HISTORY });
    const f = report(d).findings.find(x => x.category === 'no_contact')!;
    expect(f.statement).toContain('Työtilaan ei ole kirjattu yhteydenpitoa'); expect(f.uncertainty).toBe(SEVERA_CONTACT_NOTE);
    for (const x of report(d).findings) expect(`${x.statement} ${x.reason}`).not.toMatch(/ei ole otettu yhteyttä|ei ole oltu yhteydessä|yhteyttä ei ole pidetty/i);
  });
  it('the contact window never starts before the stored history or the first sales case', () => {
    const base = { organizations: [org('a')], contacts: [contact('c', 'a')], tasks: [task('t', 'l', '2027-01-10T08:00:00Z')] };
    // No interaction anywhere in the workspace: nothing can be concluded.
    expect(keys(data({ ...base, leads: [lead('l', 'a')] }))).toEqual([]);
    // History starts 27 Nov 2026 (under 60 days ago): an old sales case is not yet raised.
    expect(keys(data({ ...base, leads: [lead('l', 'a', { created_at: '2026-01-01T08:00:00Z' })], interactions: [interaction('h', 'elsewhere', '2026-11-27T08:00:00Z')] }))).toEqual([]);
    // A sales case younger than the window is not raised even with long stored history.
    expect(keys(data({ ...base, leads: [lead('l', 'a', { created_at: '2026-12-01T08:00:00Z' })], interactions: HISTORY }))).toEqual([]);
  });
  it('a customer without open work is not checked for contact', () => {
    const d = data({ organizations: [org('a')], contacts: [contact('c', 'a')], leads: [lead('l', 'a', { status: 'ei jatkoon' })], interactions: HISTORY });
    expect(keys(d).filter(k => k.startsWith('no-contact'))).toEqual([]);
  });
  it('basic data: business ID, contact person and size class are listed for a customer with live work; a contact without email always', () => {
    const d = data({ organizations: [org('a', { business_id: null, size_class: 'ei_maaritelty' })], leads: [lead('l', 'a')], tasks: [task('t', 'l', '2027-01-10T08:00:00Z')] });
    expect(keys(d)).toEqual(['data-business-id:a', 'data-contact:a', 'data-size:a']);
    const e = data({ organizations: [org('b')], contacts: [contact('c', 'b', '')] });
    expect(keys(e)).toEqual(['data-contact-email:c']);
  });
  it('register gaps of customers without work are one counted group with a filtered list, not hundreds of rows', () => {
    const many = Array.from({ length: 699 }, (_, i) => org(`o${i}`, { size_class: 'ei_maaritelty' }));
    const d = data({ organizations: [...many, org('live', { size_class: 'ei_maaritelty' })], leads: [lead('l', 'live')], tasks: [task('t', 'l', '2027-01-10T08:00:00Z')] });
    const r = report(d);
    expect(r.findings.map(f => f.key)).toEqual(['data-contact:live', 'data-size:live']);
    expect(r.gaps).toEqual([{ gap: 'contact', label: 'Yhteyshenkilö puuttuu', count: 699, href: '/admin/asiakkaat?puute=contact' }, { gap: 'size', label: 'Kokoluokka puuttuu', count: 699, href: '/admin/asiakkaat?puute=size' }]);
  });
  it('follow-up topics are labelled possible and never claim a need: bought without open sales work', () => {
    const d = data({ organizations: [org('a')], contacts: [contact('c', 'a')], leads: [lead('l', 'a', { status: 'koulutukseen', project_number: 2004 })], orders: [order('ord', 'l', 'a')], deliveries: [delivery('d', 'ord', 'päättynyt')] });
    const f = report(d).findings.filter(x => x.category === 'followup');
    expect(f.map(x => x.key)).toEqual(['followup-bought:a']); expect(f[0].statement).toMatch(/^Mahdollinen jatkomyynnin aihe/); expect(f[0].source).toContain('#2004'); expect(f[0].uncertainty).toBeTruthy();
    expect(f[0].statement).not.toMatch(/tarvitsee|haluaa|aikoo|kiinnostunut/);
    // Open sales work removes the topic.
    expect(keys(data({ ...d, leads: [...d.leads, lead('m', 'a')], tasks: [task('t', 'm', '2027-01-10T08:00:00Z')] })).filter(k => k.startsWith('followup'))).toEqual([]);
  });
  it('Severa history without current work is a possible topic whose status stays unverified and never comes from Deadline or Kehitys', () => {
    const d = data({ organizations: [org('a')], contacts: [contact('c', 'a')], legacyProjects: [legacy('1501', 'a'), legacy('1502', 'a')] });
    const f = report(d).findings.find(x => x.key === 'followup-legacy:a')!;
    expect(f.statement).toContain('2 projektia'); expect(f.uncertainty).toBe(LEGACY_NOTE); expect(f.sourceDate).toBeNull();
    expect(JSON.stringify(f)).not.toMatch(/2025-05-01|100 %|päättynyt|käynnissä/);
    expect(keys(data({ ...d, leads: [lead('l', 'a')], tasks: [task('t', 'l', '2027-01-10T08:00:00Z')] })).filter(k => k.startsWith('followup'))).toEqual([]);
  });
  it('personal cases never appear in findings, tasks or the situation picture', () => {
    const personal = lead('p', 'a', { mt_personal: true, name: 'SALAINEN Henkilö' });
    const d = data({ organizations: [org('a')], contacts: [contact('c', 'a')], leads: [personal], offers: [{ ...offer('po', 'p'), title: 'SALAINEN tarjous' }], tasks: [{ ...task('pt', 'p', '2026-12-01T08:00:00Z'), title: 'SALAINEN tehtävä' }], interactions: [{ ...interaction('pi', 'p', '2026-09-01T08:00:00Z'), summary: 'SALAINEN' }] });
    const r = report(d); const rec = customerRecord(d, d.organizations[0], now);
    expect(JSON.stringify([r.findings, r.tasks, situationPicture(rec, [], id => id ?? '', now)])).not.toContain('SALAINEN');
    expect(r.findings).toEqual([]); expect(r.tasks).toEqual([]);
  });
  it('a finding has one stable key and appears once across repeated reads', () => {
    const d = data({ organizations: [org('a', { owner_id: null }), org('b')], contacts: [contact('c', 'a'), contact('e', 'b')], leads: [lead('l', 'a', { project_number: 2002 }), lead('m', 'b')], offers: [offer('o', 'l'), offer('o2', 'l')], tasks: [task('t', 'm', '2026-12-01T08:00:00Z')], interactions: HISTORY, frameworks: [fw('f', 'b', '2027-01-15')] });
    const first = keys(d); const second = keys(d); const later = keys(d, now + 3_600_000);
    expect(new Set(first).size).toBe(first.length); expect(second).toEqual(first); expect(later).toEqual(first);
  });
  it('customers with live work are ranked before register-only customers', () => {
    const d = data({ organizations: [org('a-register', { owner_id: null }), org('z-live')], contacts: [contact('c', 'z-live')], leads: [lead('l', 'z-live')], offers: [offer('o', 'l')], interactions: [interaction('i', 'l', '2026-12-15T08:00:00Z')] });
    expect(report(d).findings.map(f => f.orgId)).toEqual(['z-live', 'a-register']);
  });
});

describe('Asiakkuusjohtaja summaries and proposals', () => {
  const d = data({ organizations: [org('a'), org('b', { owner_id: 'satu' }), org('c', { owner_id: null })], contacts: [contact('c1', 'a'), contact('c2', 'b'), contact('c3', 'c')], leads: [lead('l', 'a', { project_number: 2002 }), lead('m', 'b')], offers: [offer('o', 'l')], tasks: [task('t1', 'l', '2026-12-20T08:00:00Z'), task('t2', 'm', '2027-01-05T08:00:00Z'), task('t3', 'm', '2026-12-01T08:00:00Z', '2026-12-02T08:00:00Z')], interactions: [interaction('i', 'l', '2026-12-15T08:00:00Z'), interaction('j', 'm', '2026-12-15T08:00:00Z')] });
  const records = d.organizations.map(o => customerRecord(d, o, now)); const r = accountManagerReport(records, d, now);
  it('lists open customer tasks with owner and due date, oldest first, without completed ones', () => {
    expect(r.tasks.map(t => [t.id, t.orgName, t.project, t.ownerId, t.overdue])).toEqual([['t1', 'TESTI a', '#2002 · TESTI tarjous o', 'myyja', true], ['t2', 'TESTI b', 'TESTI Tilaaja', 'myyja', false]]);
  });
  it('summarises one owner: customers, active, findings by category, open tasks and open offers', () => {
    const s = ownerSummary(records, r, 'heikki');
    expect(s).toMatchObject({ customers: 1, active: 1, openTasks: 1, overdueTasks: 1, openOffers: 1 }); expect(s.byCategory.task_overdue).toBe(1); expect(s.byCategory.owner).toBe(0);
    expect(ownerSummary(records, r, 'none')).toMatchObject({ customers: 1, active: 0, openTasks: 0 }); expect(ownerSummary(records, r, 'none').byCategory.owner).toBe(1);
    expect(ownerSummary(records, r, 'all').customers).toBe(3);
  });
  it('a later digest reuses the same findings and tasks for one owner', () => {
    const digest = digestFor(records, r, 'heikki');
    expect(digest.findings.map(f => f.key)).toEqual(['task-overdue:t1']); expect(digest.tasks.map(t => t.id)).toEqual(['t1']);
  });
  it('accepting a task proposal only opens the existing task form prefilled on the right sales case', () => {
    const e = data({ organizations: [org('a')], contacts: [contact('c', 'a')], leads: [lead('l', 'a')], offers: [offer('o', 'l')], interactions: [interaction('i', 'l', '2026-12-15T08:00:00Z')] });
    const f = report(e).findings[0]; const p = new URL(proposalHref(f.proposal, 'a', now), 'https://x.invalid').searchParams;
    expect(p.get('asiakas')).toBe('l'); expect(p.get('korjaa')).toBe('task-title'); expect(p.get('ehdotus_tehtava')).toBe('Ota yhteyttä tarjouksesta: TESTI tarjous o'); expect(p.get('ehdotus_vastuu')).toBe('myyja'); expect(p.get('ehdotus_maaraaika')).toBe('2026-12-25T09:00');
  });
  it('a proposed due date never lands on a weekend', () => { expect(taskDue(Date.parse('2026-12-24T08:00:00Z'), 2)).toBe('2026-12-28T09:00'); });
  it('the situation picture states missing contact history as missing data and marks Severa history unverified', () => {
    const e = data({ organizations: [org('a')], contacts: [contact('c', 'a')], legacyProjects: [legacy('1501', 'a')] });
    const lines = situationPicture(customerRecord(e, e.organizations[0], now), [], id => id ?? '', now);
    expect(lines.find(l => l.label === 'Yhteydenpito')).toMatchObject({ text: 'Työtilaan ei ole kirjattu yhteydenpitoa', uncertainty: SEVERA_CONTACT_NOTE });
    expect(lines.find(l => l.label === 'Severa-historia')).toMatchObject({ uncertainty: LEGACY_NOTE });
    expect(JSON.stringify(lines)).not.toMatch(/2025-05-01|100 %/);
  });
});

describe('hylätyn ehdotuksen muistaminen', () => {
  it('muistaa sääntöpohjaisen ehdotuksen pysyvästi mutta ei tekoälyn ehdotusta', () => {
    expect(isStoredRejection('owner:3f0c2a1e-0000-4000-8000-000000000001')).toBe(true);
    expect(isStoredRejection('ai:3f0c2a1e-0000-4000-8000-000000000001:aihe:Esihenkilötyö')).toBe(false);
  });
});
