import { describe, expect, it } from 'vitest';
import { EMPTY_CUSTOMERS, customerRecord, type CustomerData, type Organization } from './customerRegister';
import { needsAttention } from './customerActions';
import { attentionItems } from './customerAttention';
import { accountManagerReport, ownerSummary, proposalHref, situationPicture, taskExportRows, taskProposal } from './accountManager';
import { orgExportRows } from './customerExports';
import { DIRECT_TARGET, customerTaskError, customerTaskErrors, customerTaskGate, customerTaskHref, dailyCustomerTasks, proposedCustomerTask, taskRows, taskState, type CustomerTask } from './customerTasks';

const now = Date.parse('2026-12-22T08:00:00Z');
const org = (id: string, patch: Partial<Organization> = {}) => ({ id, name: `TESTI ${id}`, business_id: '1234567-1', owner_id: 'heikki', size_class: 'pieni', updated_at: '2026-12-01T08:00:00Z', ...patch }) as Organization;
const lead = (id: string, organization_id: string, patch: Record<string, unknown> = {}) => ({ id, name: 'TESTI Tilaaja', organization: 'TESTI', organization_id, contact_id: null, mt_personal: false, status: 'uusi', service_key: 'osaaminen', owner_id: 'myyja', created_at: '2026-09-01T08:00:00Z', project_number: null, ...patch }) as CustomerData['leads'][number];
const leadTask = (id: string, lead_id: string, due_at: string, completed_at: string | null = null) => ({ id, lead_id, title: 'TESTI soita', due_at, completed_at, owner_id: 'myyja' }) as CustomerData['tasks'][number];
const ctask = (id: string, organization_id: string, due_at: string, patch: Partial<CustomerTask> = {}) => ({ id, organization_id, title: `TESTI asiakkuustehtävä ${id}`, due_at, completed_at: null, owner_id: 'heikki', owner_seen_at: null, assigned_at: '2026-12-20T08:00:00Z', updated_at: '2026-12-20T08:00:00Z', ...patch }) as CustomerTask;
const contact = (id: string, organization_id: string) => ({ id, organization_id, name: 'TESTI Henkilö', email: 'testi@example.com', updated_at: '2026-12-01T08:00:00Z' }) as CustomerData['contacts'][number];
const data = (patch: Partial<CustomerData>): CustomerData => ({ ...EMPTY_CUSTOMERS, ...patch });
const records = (d: CustomerData) => d.organizations.map(o => customerRecord(d, o, now));
const report = (d: CustomerData) => accountManagerReport(records(d), d, now);

describe('task target', () => {
  it('a row has exactly one target: a sales case or the customer itself', () => {
    const rows = taskRows([leadTask('t1', 'l', '2026-12-25T08:00:00Z')], [ctask('c1', 'a', '2026-12-23T08:00:00Z')]);
    expect(rows.map(r => [r.id, r.kind, r.leadId])).toEqual([['c1', 'customer', null], ['t1', 'lead', 'l']]);
    expect(rows.every(r => (r.kind === 'lead') === (r.leadId !== null))).toBe(true);
  });
  it('a customer task belongs only to its own customer and never needs a sales case', () => {
    const d = data({ organizations: [org('a'), org('b')], customerTasks: [ctask('c1', 'a', '2027-01-10T08:00:00Z')] });
    const [a, b] = records(d);
    expect(a.customerTasks.map(t => t.id)).toEqual(['c1']); expect(a.leads).toEqual([]); expect(a.nextStep?.id).toBe('c1');
    expect(b.customerTasks).toEqual([]); expect(b.nextStep).toBeUndefined();
  });
  it('the next step is the earliest open task of either target, and sales-case tasks keep their own rules', () => {
    const d = data({ organizations: [org('a')], leads: [lead('l', 'a')], tasks: [leadTask('t1', 'l', '2027-01-05T08:00:00Z')], customerTasks: [ctask('c1', 'a', '2027-01-02T08:00:00Z'), ctask('c0', 'a', '2026-12-01T08:00:00Z', { completed_at: '2026-12-02T08:00:00Z' })] });
    const [r] = records(d);
    expect(r.nextStep?.id).toBe('c1'); expect(r.nextTask?.id).toBe('t1'); expect(r.noNext).toEqual([]); expect(r.overdue).toEqual([]); expect(r.customerOverdue).toEqual([]);
    // An open customer task is not the sales case's next step: a sales case without its own task is still raised.
    const [alone] = records(data({ organizations: [org('a')], leads: [lead('l', 'a')], customerTasks: [ctask('c1', 'a', '2027-01-02T08:00:00Z')] }));
    expect(alone.noNext.map(l => l.id)).toEqual(['l']);
  });
  it('state follows the due time and completion', () => {
    expect(taskState({ dueAt: '2026-12-21T08:00:00Z', completedAt: null }, now)).toBe('Myöhässä');
    expect(taskState({ dueAt: '2026-12-23T08:00:00Z', completedAt: null }, now)).toBe('Avoin');
    expect(taskState({ dueAt: '2026-12-21T08:00:00Z', completedAt: '2026-12-21T09:00:00Z' }, now)).toBe('Valmis');
  });
});

describe('customer task form', () => {
  it('names every gap', () => {
    expect(customerTaskErrors({ title: ' x ', due: '', ownerId: '' })).toEqual(['Kirjoita tehtävän nimi (2–200 merkkiä)', 'Valitse määräaika', 'Valitse vastuuhenkilö']);
    expect(customerTaskErrors({ title: 'TESTI soita', due: '2027-01-10T09:00', ownerId: 'satu' })).toEqual([]);
  });
  it('a clock time that does not exist in Helsinki (DST gap) is refused', () => {
    expect(customerTaskErrors({ title: 'TESTI soita', due: '2027-03-28T03:30', ownerId: 'satu' })).toEqual(['Tarkista määräaika']);
  });
  it('a done task is reopened before it is edited or deleted', () => {
    expect(customerTaskGate({ completed_at: '2026-12-01T08:00:00Z' })).toBe('Tehtävä on valmis. Avaa se ensin uudelleen.');
    expect(customerTaskGate({ completed_at: null })).toBeNull();
  });
  it('server refusals are shown in plain words', () => {
    expect(customerTaskError('CUSTOMER_TASK_OWNER')).toBe('Vastuuhenkilöllä pitää olla työtilan käyttöoikeus.');
    expect(customerTaskError('CUSTOMER_TASK_TARGET_BOTH')).toContain('vain yksi kohde');
    expect(customerTaskError('something else')).toBe('Tehtävän tallennus epäonnistui. Mitään ei tallennettu.');
  });
  it('a proposal only prefills: the account owner is the default person and a malformed time is dropped', () => {
    expect(proposedCustomerTask(new URLSearchParams({ ehdotus_tehtava: 'TESTI ota yhteyttä', ehdotus_maaraaika: '2026-12-25T09:00', ehdotus_vastuu: 'satu' }), 'heikki')).toEqual({ title: 'TESTI ota yhteyttä', due: '2026-12-25T09:00', ownerId: 'satu' });
    expect(proposedCustomerTask(new URLSearchParams({ ehdotus_tehtava: 'TESTI', ehdotus_maaraaika: 'huomenna' }), 'heikki')).toEqual({ title: 'TESTI', due: '', ownerId: 'heikki' });
  });
});

describe('customer attention and Asiakkuusjohtaja', () => {
  const base = { organizations: [org('a')], contacts: [contact('c', 'a')] };
  it('an overdue customer task makes the customer need attention, with a link to the task on the customer card', () => {
    const [r] = records(data({ ...base, customerTasks: [ctask('c1', 'a', '2026-12-18T08:00:00Z')] }));
    const items = attentionItems(r);
    expect(needsAttention(r)).toBe(true); expect(items.map(i => i.key)).toEqual(['ctask-c1']);
    expect(items[0].why).toContain('Asiakkuustehtävä ”TESTI asiakkuustehtävä c1” on myöhässä');
    expect(items[0].action).toEqual({ kind: 'link', href: '/admin/asiakkaat/a?osio=yhteenveto&tehtava=c1', label: 'Avaa tehtävä' });
    expect(customerTaskHref('a', 'c1')).toBe('/admin/asiakkaat/a?osio=yhteenveto&tehtava=c1');
  });
  it('a future or completed customer task raises nothing', () => {
    const [r] = records(data({ ...base, customerTasks: [ctask('c1', 'a', '2027-01-10T08:00:00Z'), ctask('c2', 'a', '2026-12-01T08:00:00Z', { completed_at: '2026-12-02T08:00:00Z' })] }));
    expect(needsAttention(r)).toBe(false); expect(attentionItems(r)).toEqual([]); expect(report(data({ ...base, customerTasks: r.customerTasks })).findings).toEqual([]);
  });
  it('an overdue customer task is one finding with a stable key, also on a second read', () => {
    const d = data({ ...base, customerTasks: [ctask('c1', 'a', '2026-12-18T08:00:00Z')] });
    const f = report(d).findings;
    expect(f.map(x => x.key)).toEqual(['customer-task-overdue:c1']); expect(report(d).findings.map(x => x.key)).toEqual(['customer-task-overdue:c1']);
    expect(f[0].category).toBe('task_overdue'); expect(f[0].source).toBe('Asiakkuustehtävä · suoraan asiakkaalle'); expect(f[0].sourceDate).toBe('2026-12-18T08:00:00Z');
    expect(proposalHref(f[0].proposal, 'a', now)).toBe('/admin/asiakkaat/a?osio=yhteenveto&tehtava=c1');
  });
  it('the open-task list holds both targets in due order; the summary counts them', () => {
    const d = data({ ...base, leads: [lead('l', 'a', { project_number: 2002 })], tasks: [leadTask('t1', 'l', '2027-01-05T08:00:00Z')], customerTasks: [ctask('c1', 'a', '2026-12-18T08:00:00Z'), ctask('c2', 'a', '2027-01-20T08:00:00Z'), ctask('c3', 'a', '2026-12-01T08:00:00Z', { completed_at: '2026-12-02T08:00:00Z' })] });
    const rep = report(d);
    expect(rep.tasks.map(t => [t.id, t.leadId, t.project, t.overdue])).toEqual([['c1', null, DIRECT_TARGET, true], ['t1', 'l', '#2002 · TESTI Tilaaja', false], ['c2', null, DIRECT_TARGET, false]]);
    expect(rep.tasks[0].href).toBe('/admin/asiakkaat/a?osio=yhteenveto&tehtava=c1'); expect(rep.tasks[1].href).toContain('asiakas=l');
    const s = ownerSummary(records(d), rep, 'heikki');
    expect(s.openTasks).toBe(3); expect(s.overdueTasks).toBe(1); expect(s.byCategory.task_overdue).toBe(1);
    expect(ownerSummary(records(d), rep, 'none').openTasks).toBe(0);
    expect(taskExportRows(rep.tasks, id => id ?? '')[0].slice(0, 3)).toEqual(['TESTI asiakkuustehtävä c1', 'TESTI a', DIRECT_TARGET]);
  });
  it('the situation picture and the organisation export show a customer task as the next step', () => {
    const d = data({ ...base, customerTasks: [ctask('c1', 'a', '2026-12-18T08:00:00Z')] }); const [r] = records(d);
    const line = situationPicture(r, [], id => id ?? '', now).find(l => l.label === 'Tehtävä myöhässä');
    expect(line?.text).toBe('TESTI asiakkuustehtävä c1 · heikki'); expect(line?.source).toBe('Asiakkuustehtävä · suoraan asiakkaalle');
    const exported = orgExportRows([r], id => id ?? '')[0];
    expect(exported[9]).toBe('TESTI asiakkuustehtävä c1'); expect(exported[11]).toBe(1);
  });
});

describe('where an accepted task proposal lands', () => {
  it('without an open sales case it opens the customer-task form on the customer card, prefilled, never "add sales work"', () => {
    const [r] = records(data({ organizations: [org('a')], leads: [lead('l', 'a', { status: 'koulutukseen' })] }));
    const p = taskProposal(r, 'TESTI ota yhteyttä asiakkaaseen');
    expect(p).toEqual({ kind: 'customerTask', label: 'Luo asiakkuustehtävä', title: 'TESTI ota yhteyttä asiakkaaseen', ownerId: 'heikki', dueInDays: 3 });
    const href = proposalHref(p, 'a', now); const q = new URLSearchParams(href.split('?')[1]);
    expect(href.startsWith('/admin/asiakkaat/a?')).toBe(true);
    expect(Object.fromEntries(q)).toEqual({ osio: 'yhteenveto', korjaa: 'customer-task', ehdotus_tehtava: 'TESTI ota yhteyttä asiakkaaseen', ehdotus_maaraaika: '2026-12-25T09:00', ehdotus_vastuu: 'heikki' });
    expect(q.get('korjaa')).not.toBe('work');
  });
  it('with an open sales case the task still goes on that sales case', () => {
    const [r] = records(data({ organizations: [org('a')], leads: [lead('l', 'a')] }));
    const p = taskProposal(r, 'TESTI ota yhteyttä'); expect(p.kind).toBe('task');
    expect(proposalHref(p, 'a', now)).toContain('asiakas=l');
  });
  it('an ending agreement of a customer without an open sales case proposes a customer task; the follow-up topic still opens add sales work', () => {
    const d = data({ organizations: [org('a')], contacts: [contact('c', 'a')], frameworks: [{ id: 'f', organization_id: 'a', name: 'TESTI puite', status: 'voimassa', valid_from: '2026-01-01', valid_to: '2027-01-15' }] });
    const f = report(d).findings;
    const agreement = f.find(x => x.category === 'agreement')!; const followup = f.find(x => x.category === 'followup')!;
    expect(agreement.proposal).toMatchObject({ kind: 'customerTask', dueInDays: 5, ownerId: 'heikki' });
    expect(followup.proposal).toMatchObject({ kind: 'card', fix: 'work' });
  });
});

describe('Päivän työt', () => {
  const tasks = [ctask('late-me', 'a', '2026-12-20T08:00:00Z', { owner_seen_at: '2026-12-20T09:00:00Z' }), ctask('soon-me', 'a', '2026-12-22T20:00:00Z'), ctask('later-me', 'a', '2026-12-30T08:00:00Z', { owner_seen_at: '2026-12-20T09:00:00Z' }),
    ctask('late-satu', 'b', '2026-12-19T08:00:00Z', { owner_id: 'satu' }), ctask('done-me', 'a', '2026-12-10T08:00:00Z', { completed_at: '2026-12-11T08:00:00Z' })];
  it('own view: my overdue and next-day tasks; my unseen assignments are the notices', () => {
    const d = dailyCustomerTasks(tasks, 'heikki', 'mine', now);
    expect(d.overdue.map(t => t.id)).toEqual(['late-me']); expect(d.upcoming.map(t => t.id)).toEqual(['soon-me']); expect(d.notices.map(t => t.id)).toEqual(['soon-me']);
  });
  it('team view shows everyone’s overdue tasks, but notices stay personal and done tasks never show', () => {
    const d = dailyCustomerTasks(tasks, 'heikki', 'all', now);
    expect(d.overdue.map(t => t.id)).toEqual(['late-satu', 'late-me']); expect(d.notices.map(t => t.id)).toEqual(['soon-me']);
    expect([...d.overdue, ...d.upcoming, ...d.notices].some(t => t.id === 'done-me')).toBe(false);
  });
});
