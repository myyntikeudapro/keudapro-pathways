import { describe, expect, it } from 'vitest';
import { EMPTY_CUSTOMERS, customerRecord, type CustomerData, type Organization } from './customerRegister';
import { needsAttention } from './customerActions';
import { attentionItems } from './customerAttention';

const org = { id: 'org', name: 'Testiakatemia Oy', business_id: '1234567-1', owner_id: 'heikki' } as Organization;
const lead = (id: string, organization_id: string | null = 'org', status = 'uusi') => ({ id, name: 'Testitapaus', organization: 'Testiakatemia Oy', organization_id, contact_id: null, mt_personal: false, status, service_key: 'aly', owner_id: 'myyja', created_at: '2026-11-26' });
const data = (patch: Partial<CustomerData>): CustomerData => ({ ...EMPTY_CUSTOMERS, organizations: [org], ...patch });
const task = (id: string, due_at: string) => ({ id, lead_id: 'a', title: 'Soita asiakkaalle', due_at, completed_at: null, owner_id: 'myyja' }) as CustomerData['tasks'][number];
const now = Date.parse('2026-12-22T08:00:00Z');

describe('customer attention reasons', () => {
  it('a complete customer without open work has no reasons', () => {
    const r = customerRecord(data({}), org, now);
    expect(attentionItems(r)).toEqual([]); expect(needsAttention(r)).toBe(false);
  });
  it('a missing owner and business ID each open their own edit field', () => {
    const r = customerRecord(data({}), { ...org, owner_id: null, business_id: null }, now);
    expect(attentionItems(r).map(i => i.action)).toEqual([{ kind: 'edit', field: 'businessId', label: 'Lisää Y-tunnus' }, { kind: 'edit', field: 'owner', label: 'Valitse asiakkuusvastaava' }]);
  });
  it('an open sales case without a next task points to the task form of that case', () => {
    const [i] = attentionItems(customerRecord(data({ leads: [lead('a')] }), org, now));
    expect(i.why).toContain('ei ole sovittua jatkotoimea');
    expect(i.action).toEqual({ kind: 'link', href: '/admin/myynti?tab=leads&asiakas=a&kortti=yhteenveto&korjaa=task-title', label: 'Sovi jatkotoimi' });
  });
  it('an overdue task is named with its due date; a future task raises nothing', () => {
    const late = attentionItems(customerRecord(data({ leads: [lead('a')], tasks: [task('t', '2026-12-01T10:00:00Z')] }), org, now));
    expect(late).toHaveLength(1); expect(late[0].why).toBe('Tehtävä ”Soita asiakkaalle” on myöhässä (määräaika 1.12.2026)');
    expect(attentionItems(customerRecord(data({ leads: [lead('a')], tasks: [task('t', '2027-01-10T10:00:00Z')] }), org, now))).toEqual([]);
  });
  it('an order-linked contact without a customer link points to the customer choice', () => {
    const order = { id: 'order', lead_id: 'a', organization_id: 'org', offer_version_id: 'v', total_net: 1, service_key: 'aly', confirmed_at: '2026-11-26' } as CustomerData['orders'][number];
    const items = attentionItems(customerRecord(data({ leads: [lead('a', null, 'koulutukseen')], orders: [order] }), org, now));
    expect(items.map(i => i.action.label)).toEqual(['Liitä asiakkaaseen']);
  });
  it('lists a reason exactly when the customer is counted as needing attention', () => {
    for (const d of [data({}), data({ leads: [lead('a')] }), data({ leads: [lead('a', 'org', 'ei jatkoon')] })]) for (const o of [org, { ...org, owner_id: null }]) {
      const r = customerRecord(d, o, now);
      expect(attentionItems(r).length > 0).toBe(needsAttention(r));
    }
  });
});


it('identifies the project in its missing-next-step and overdue-task reasons', () => {
  const l = { ...lead('a'), project_number: 2005 };
  const o = { id: 'offer', lead_id: 'a', title: 'Edustusruokakurssi', created_at: '2026-12-21' } as CustomerData['offers'][number];
  const r = customerRecord(data({ leads: [l], offers: [o] }), org, now);
  expect(attentionItems(r)[0].why).toContain('#2005 · Edustusruokakurssi');
  const overdue = customerRecord(data({ leads: [l], offers: [o], tasks: [task('t', '2026-12-01T10:00:00Z')] }), org, now);
  expect(attentionItems(overdue)[0].why).toContain('#2005 · Edustusruokakurssi');
});
