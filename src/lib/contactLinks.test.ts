import { describe, expect, it } from 'vitest';
import { EMPTY_CUSTOMERS, customerRecord, organizationContacts, organizationsWithContact, type CustomerData } from './customerRegister';
import { contactLinks, contactRecord, filterContacts } from './contactRegister';
import { customerFindings, hasGap, historyStart } from './accountManager';

const org = (id: string, name: string) => ({ id, name, business_id: '1234567-1', owner_id: 'u1', size_class: 'pieni', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' });
const person = (id: string, organization_id: string, email: string | null) => ({ id, organization_id, name: `TESTI ${id}`, email, phone: null, interests: [], created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', edited_at: null, edited_by: null, contact_verified_at: null, contact_verified_by: null });
const data = {
  ...EMPTY_CUSTOMERS, organizations: [org('o1', 'TESTI Yksi Oy'), org('o2', 'TESTI Kaksi Oy'), org('o3', 'TESTI Kolme Oy')],
  contacts: [person('c1', 'o1', 'c1@testi.example'), person('c2', 'o1', null)],
  affiliations: [{ id: 'a1', contact_id: 'c1', organization_id: 'o1' }, { id: 'a2', contact_id: 'c1', organization_id: 'o2' }],
  units: [{ id: 'u2', organization_id: 'o2', name: 'TESTI Kaksi / yksikkö', source_system: 'Severa', source_customer_no: '9002' }],
  contactUnits: [{ id: 'l1', contact_id: 'c1', organization_id: 'o2', unit_id: 'u2', source_system: 'Severa', source_customer_no: '9002', import_batch_id: 'b1', conflict: null, created_at: '2026-12-22T00:00:00Z' }],
} as unknown as CustomerData;

describe('yksi henkilö usealla asiakkaalla', () => {
  it('näkyy jokaisen liitetyn asiakkaan yhteyshenkilönä', () => {
    expect(organizationContacts(data, 'o2').map(c => c.id)).toEqual(['c1']);
    expect(customerRecord(data, data.organizations[1]).contacts.map(c => c.id)).toEqual(['c1']);
    expect([...organizationsWithContact(data)].sort()).toEqual(['o1', 'o2']);
  });
  it('henkilökortti kertoo muut asiakkaat, yksikön ja lähteen', () => {
    const l = contactLinks(data, data.contacts[0]);
    expect(l.organizations).toEqual([{ id: 'o1', name: 'TESTI Yksi Oy', primary: true }, { id: 'o2', name: 'TESTI Kaksi Oy', primary: false }]);
    expect(l.units[0]).toMatchObject({ name: 'TESTI Kaksi / yksikkö', source: 'Severa', customerNo: '9002' }); expect(l.source).toBe('Severa');
    expect(filterContacts(data.contacts.map(c => contactRecord(data, c)), { search: '', organization: 'o2' }).map(r => r.contact.id)).toEqual(['c1']);
  });
  it('liitetty henkilö poistaa "ei yhteyshenkilöä" -puutteen, ja vain asiakas ilman henkilöä jää puutteeksi', () => {
    expect(hasGap(customerRecord(data, data.organizations[1]), 'contact')).toBe(false);
    expect(hasGap(customerRecord(data, data.organizations[2]), 'contact')).toBe(true);
  });
  it('sähköpostiton henkilö tuottaa havainnon kerran, omalla asiakkaallaan', () => {
    const keys = (i: number) => customerFindings(customerRecord(data, data.organizations[i]), [], historyStart(data)).map(f => f.key);
    expect(keys(0)).toContain('data-contact-email:c2'); expect(keys(1).some(k => k.startsWith('data-contact-email'))).toBe(false);
    expect(contactRecord(data, data.contacts[1])).toMatchObject({ hasEmail: false, email: 'Ei tallennettu' });
  });
});
