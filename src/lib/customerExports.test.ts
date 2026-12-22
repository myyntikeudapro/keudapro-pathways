import { describe, expect, it } from 'vitest';
import { CONTACT_EXPORT_HEADERS, ORG_EXPORT_HEADERS, QUALITY_EXPORT_HEADERS, contactExportRows, orgExportRows, qualityExportRows } from './customerExports';
import { EMPTY_CUSTOMERS, customerRecord, type CustomerData } from './customerRegister';
import { contactRecord, MARKETING_STATUS } from './contactRegister';
import { dataQuality } from './dataQuality';

const org = (id: string, name: string, business_id: string | null) => ({ id, name, business_id, owner_id: 'u1' }) as CustomerData['organizations'][number];
const data: CustomerData = { ...EMPTY_CUSTOMERS, organizations: [org('o1', 'Testi Oy', '1234567-8'), org('o2', 'Toinen Oy', null)],
  contacts: [{ id: 'c1', organization_id: 'o1', name: 'Maija Testi', email: 'maija@example.test', phone: null, interests: [], created_at: '2026-01-01T00:00:00Z' } as unknown as CustomerData['contacts'][number]] };
const person = (id: string | null) => id === 'u1' ? 'Heikki Kallunki' : 'Ei määritelty';

describe('customer register exports', () => {
  const records = data.organizations.map(o => customerRecord(data, o));
  it('exports one row per listed organisation with the values the list shows', () => {
    const rows = orgExportRows(records, person);
    expect(rows).toHaveLength(2);
    expect(rows.every(r => r.length === ORG_EXPORT_HEADERS.length)).toBe(true);
    expect(rows[0].slice(0, 4)).toEqual(['Testi Oy', '1234567-8', 'Tilanne ei arvioitavissa', 'Heikki Kallunki']);
    expect(rows[1][1]).toBe('');
  });
  it('a contact export never claims marketing permission and leaves missing details empty', () => {
    const rows = contactExportRows(data.contacts.map(c => contactRecord(data, c)));
    expect(rows[0].length).toBe(CONTACT_EXPORT_HEADERS.length);
    expect(rows[0][CONTACT_EXPORT_HEADERS.indexOf('Markkinointikäyttö')]).toBe(MARKETING_STATUS);
    expect(rows[0][CONTACT_EXPORT_HEADERS.indexOf('Puhelin')]).toBe('');
  });
  it('the data quality export holds exactly the rows of the panel', () => {
    const issues = dataQuality(data); const rows = qualityExportRows(issues);
    expect(rows).toHaveLength(issues.length);
    expect(rows.every(r => r.length === QUALITY_EXPORT_HEADERS.length)).toBe(true);
    expect(rows.some(r => r[0] === 'Toinen Oy' && r[1] === 'Y-tunnus puuttuu')).toBe(true);
  });
});
