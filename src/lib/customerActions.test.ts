import { describe, it, expect } from 'vitest';
import { organizationFormErrors, contactFormErrors, organizationHistoryLocked, customerKpis, issueField, registerErrorText, existingId, EMPTY_CONTACT } from './customerActions';

describe('new customer form', () => {
  it('accepts a name with a valid business ID', () => expect(organizationFormErrors({ name: 'Attendo Oy', businessId: '1755463-2' })).toEqual([]));
  it('requires the business ID', () => expect(organizationFormErrors({ name: 'Attendo Oy', businessId: '' })).toContain('kelvollinen Y-tunnus'));
  it('rejects a business ID with a wrong check digit', () => expect(organizationFormErrors({ name: 'Attendo Oy', businessId: '1755463-3' })).toContain('kelvollinen Y-tunnus'));
  it('requires the name', () => expect(organizationFormErrors({ name: '  ', businessId: '1755463-2' })).toContain('nimi'));
});

describe('contact form', () => {
  const ok = { ...EMPTY_CONTACT, name: 'Emilia Pesonen', email: 'emilia@attendo.fi' };
  it('a complete contact is valid', () => expect(contactFormErrors(ok)).toEqual([]));
  it('requires a valid email', () => expect(contactFormErrors({ ...ok, email: 'emilia' })).toContain('yhteyshenkilön sähköposti'));
  it('requires a name', () => expect(contactFormErrors({ ...ok, name: '' })).toContain('yhteyshenkilön nimi'));
  it('an untouched optional first contact is skipped', () => expect(contactFormErrors(EMPTY_CONTACT, true)).toEqual([]));
  it('a contact may be saved with a name only', () => expect(contactFormErrors({ ...EMPTY_CONTACT, name: 'Emilia' }, true)).toEqual([]));
  it('an offer contact still needs an email', () => expect(contactFormErrors({ ...EMPTY_CONTACT, name: 'Emilia' }, false, true)).toContain('yhteyshenkilön sähköposti'));
});

describe('history lock on customer name and business ID', () => {
  const v = (approved_at: string | null) => ({ organization_id: 'o1', approved_at }) as any;
  it('an unapproved offer version does not lock', () => expect(organizationHistoryLocked({ orders: [], versions: [v(null)] }, 'o1')).toBe(false));
  it('an approved offer version locks', () => expect(organizationHistoryLocked({ orders: [], versions: [v('2026-12-02')] }, 'o1')).toBe(true));
  it('a confirmed order locks', () => expect(organizationHistoryLocked({ orders: [{ organization_id: 'o1' } as any], versions: [] }, 'o1')).toBe(true));
  it('another customer history does not lock', () => expect(organizationHistoryLocked({ orders: [{ organization_id: 'o2' } as any], versions: [] }, 'o1')).toBe(false));
});

describe('customer KPIs', () => {
  const r = (state: string, needsContact = false, issues: string[] = []) => ({ state, needsContact, issues }) as any;
  it('counts active, prospects and attention from the same records as the list', () => expect(customerKpis([r('active'), r('prospect', true), r('prospect', false, ['Asiakkuusvastaava puuttuu']), r('previous')])).toEqual({ total: 4, active: 1, prospect: 2, attention: 2 }));
});

describe('issue fix targets', () => {
  it('missing owner opens the owner field', () => expect(issueField('Asiakkuusvastaava puuttuu')).toBe('owner'));
  it('missing business ID opens the business ID field', () => expect(issueField('Y-tunnus puuttuu')).toBe('businessId'));
  it('link conflicts are not fixed from the customer form', () => expect(issueField('Sopimuksen ja yhteydenoton organisaatiot eroavat')).toBeNull());
});

describe('error texts', () => {
  it('maps a duplicate business ID', () => expect(registerErrorText({ message: 'ORGANIZATION_EXISTS' })).toMatch(/jo asiakas/));
  it('maps the history lock', () => expect(registerErrorText({ message: 'ORGANIZATION_HISTORY_LOCKED' })).toMatch(/Asiakkuusvastaavan voi vaihtaa/));
  it('reads the existing id from details', () => expect(existingId({ details: '9d52bb29-5c1d-41f7-ad97-a406deb9efdc' })).toBe('9d52bb29-5c1d-41f7-ad97-a406deb9efdc'));
});


describe('customer card e-invoicing validation', () => {
  const f = { name: 'TESTI Oy', businessId: '1755463-2' };
  it('accepts empty optional details or a complete address and operator', () => {
    expect(organizationFormErrors(f)).toEqual([]);
    expect(organizationFormErrors({ ...f, einvoiceAddress: '003717554632', einvoiceOperator: 'NDEAFIHH' })).toEqual([]);
  });
  it('requires both fields and rejects overlong or malformed details', () => {
    expect(organizationFormErrors({ ...f, einvoiceAddress: '003717554632' })).toContain('verkkolaskuosoite ja välittäjätunnus yhdessä');
    expect(organizationFormErrors({ ...f, einvoiceOperator: 'NDEAFIHH' })).toContain('verkkolaskuosoite ja välittäjätunnus yhdessä');
    expect(organizationFormErrors({ ...f, einvoiceAddress: 'A'.repeat(51), einvoiceOperator: 'NDEAFIHH' })).not.toEqual([]);
    expect(organizationFormErrors({ ...f, einvoiceAddress: '0037 123', einvoiceOperator: 'NDEAFIHH' })).not.toEqual([]);
  });
});
