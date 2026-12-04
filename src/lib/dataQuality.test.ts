import { describe, expect, it } from 'vitest';
import { EMPTY_CUSTOMERS, type CustomerData } from './customerRegister';
import { dataQuality, normalizeOrgName } from './dataQuality';

const org = (id: string, name: string, business_id: string | null = '1234567-8', owner_id: string | null = 'u1') => ({ id, name, business_id, owner_id }) as CustomerData['organizations'][number];
const contact = (id: string, organization_id: string, name: string, email: string, phone: string | null = null) => ({ id, organization_id, name, email, phone }) as CustomerData['contacts'][number];
const lead = (id: string, organization_id: string | null, mt_personal = false) => ({ id, organization_id, mt_personal, created_at: '2026-12-01T00:00:00Z' }) as CustomerData['leads'][number];
const kinds = (d: Partial<CustomerData>) => dataQuality({ ...EMPTY_CUSTOMERS, ...d }).map(i => i.kind);

describe('dataQuality', () => {
  it('compares company names without legal form, case and punctuation', () => {
    expect(normalizeOrgName('Attendo Oy')).toBe(normalizeOrgName('ATTENDO oy.'));
    expect(normalizeOrgName('Attendo Oy')).not.toBe(normalizeOrgName('Attendo Hoiva Oy'));
  });
  it('proposes same-name organisations as one possible duplicate with a link to each', () => {
    const issues = dataQuality({ ...EMPTY_CUSTOMERS, organizations: [org('a', 'Attendo Oy'), org('b', 'attendo'), org('c', 'Mehiläinen Oy')], contacts: [contact('1', 'a', 'A', 'a@x.fi'), contact('2', 'b', 'B', 'b@x.fi'), contact('3', 'c', 'C', 'c@x.fi')] });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ kind: 'org_duplicate', title: 'Attendo Oy · attendo' });
    expect(issues[0].links.map(l => l.href)).toEqual(['/admin/asiakkaat/a', '/admin/asiakkaat/b']);
  });
  it('proposes contacts sharing an email address, ignoring case', () => {
    expect(kinds({ organizations: [org('a', 'A Oy')], contacts: [contact('1', 'a', 'Maija', 'Maija@x.fi'), contact('2', 'a', 'M. Meikäläinen', 'maija@x.fi ')] })).toEqual(['contact_duplicate']);
  });
  it('lists missing business ID, contact, owner and contact details', () => {
    expect(kinds({ organizations: [org('a', 'A Oy', null, null)] })).toEqual(['org_no_business_id', 'org_no_contact', 'org_no_owner']);
    expect(kinds({ organizations: [org('a', 'A Oy')], contacts: [contact('1', 'a', 'Maija', '', null), contact('2', 'a', 'Pekka', '', '040 123')] })).toEqual(['contact_no_reach']);
  });
  it('counts unlinked contact requests once and leaves personal cases out', () => {
    const issues = dataQuality({ ...EMPTY_CUSTOMERS, leads: [lead('1', null), lead('2', null), lead('3', null, true), lead('4', 'a')] });
    expect(issues).toHaveLength(1);
    expect(issues[0].title).toBe('2 yhteydenottoa ilman asiakasta');
  });
  it('reports nothing for a clean register', () => {
    expect(kinds({ organizations: [org('a', 'A Oy')], contacts: [contact('1', 'a', 'Maija', 'maija@x.fi')], leads: [lead('1', 'a')] })).toEqual([]);
  });
});
