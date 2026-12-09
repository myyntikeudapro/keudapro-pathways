import { describe, expect, it } from 'vitest';
import { affiliationGap, affiliationRemoveBlock, assignmentOrgGap, availableThrough, organizationGap, organizationIdText, organizationRoles, partnerStanding, periodState, type Affiliation } from '@/lib/expertOrganizations';

const aff = (over: Partial<Affiliation>): Affiliation => ({ id: 'a', expert_id: 'e1', organization_id: 'o1', kind: 'työsuhde', title: null, valid_from: '2026-01-01', valid_to: null, invoices: false, authority: 'ei', confirmed_at: '2026-01-02T00:00:00Z', confirmed_by: 'u', confirm_note: 'Sopimus nähty', note: null, ...over });
const DAY = '2026-12-09';

describe('Organisaatiosuhteet ja kumppaniorganisaatiot', () => {
  it('sama yritys voi olla yhtä aikaa asiakas, kumppani ja alihankkija', () => {
    expect(organizationRoles({ relations: ['kumppani', 'alihankkija'], own_entity: false }, true)).toEqual(['Asiakas', 'Kumppani', 'Alihankkija']);
    expect(organizationRoles(null, true)).toEqual(['Asiakas']);
    expect(organizationRoles({ relations: [], own_entity: true }, false)).toEqual(['KeudaPROn oma toimija']);
  });
  it('ajallisesti rajattu suhde on voimassa vain päiviensä sisällä', () => {
    expect(periodState({ valid_from: '2026-01-01', valid_to: '2026-06-30' }, DAY)).toBe('päättynyt');
    expect(periodState({ valid_from: '2027-01-01', valid_to: null }, DAY)).toBe('tuleva');
    expect(periodState({ valid_from: null, valid_to: null }, DAY)).toBe('voimassa');
    expect(periodState({ valid_from: DAY, valid_to: DAY }, DAY)).toBe('voimassa');
  });
  it('yhteistyö ei ole voimassa, jos päivämäärä on umpeutunut, vaikka tila olisi aktiivinen', () => {
    expect(partnerStanding({ state: 'aktiivinen', valid_from: '2026-01-01', valid_to: '2026-11-30' }, DAY)).toEqual({ active: false, label: 'Voimassaolo päättynyt' });
    expect(partnerStanding({ state: 'aktiivinen', valid_from: '2026-01-01', valid_to: null }, DAY).active).toBe(true);
    expect(partnerStanding({ state: 'ehdolla', valid_from: null, valid_to: null }, DAY)).toEqual({ active: false, label: 'Ehdolla' });
  });
  it('henkilö on käytettävissä vain voimassa olevien suhteiden kautta, ja vahvistamaton erotetaan', () => {
    const rows = [aff({ id: 'vanha', organization_id: 'o0', valid_to: '2026-05-31' }), aff({ id: 'vahvistamaton', organization_id: 'o2', kind: 'yrittäjä', confirmed_at: null, confirmed_by: null, confirm_note: null }), aff({ id: 'nyt' }), aff({ id: 'toinen', expert_id: 'e2' })];
    expect(availableThrough(rows, 'e1', DAY).map(t => [t.affiliation.id, t.confirmed])).toEqual([['nyt', true], ['vahvistamaton', false]]);
    expect(availableThrough(rows, 'e3', DAY)).toEqual([]);
  });
  it('toimeksiannon toteuttavaksi organisaatioksi kelpaa vain vahvistettu, sinä päivänä voimassa oleva suhde', () => {
    const rows = [aff({}), aff({ id: 'b', organization_id: 'o2', kind: 'yrittäjä', invoices: true }), aff({ id: 'c', organization_id: 'o3', confirmed_at: null }), aff({ id: 'd', organization_id: 'o4', valid_to: '2026-06-30' })];
    expect(assignmentOrgGap(rows, 'e1', DAY, 'o1', null)).toBeNull();
    expect(assignmentOrgGap(rows, 'e1', DAY, 'o3', null)).toMatch(/vahvistettu/);
    expect(assignmentOrgGap(rows, 'e1', DAY, 'o4', null)).toMatch(/voimassa/);
    expect(assignmentOrgGap(rows, 'e1', DAY, 'o9', null)).not.toBeNull();
    expect(assignmentOrgGap(rows, 'e2', DAY, 'o1', null)).not.toBeNull();
  });
  it('laskuttava organisaatio on toteuttava tai sellainen, jonka kautta henkilö laskuttaa', () => {
    const rows = [aff({}), aff({ id: 'b', organization_id: 'o2', kind: 'yrittäjä', invoices: true })];
    expect(assignmentOrgGap(rows, 'e1', DAY, 'o1', 'o1')).toBeNull();
    expect(assignmentOrgGap(rows, 'e1', DAY, 'o1', 'o2')).toBeNull();
    expect(assignmentOrgGap(rows, 'e1', DAY, 'o2', 'o1')).toMatch(/laskuttaa/);
    expect(assignmentOrgGap(rows, 'e1', DAY, null, 'o2')).toMatch(/ensin/);
    expect(assignmentOrgGap(rows, 'e1', DAY, null, null)).toBeNull();
  });
  it('suomalainen organisaatio vaatii Y-tunnuksen, ulkomainen ei saa suomalaista Y-tunnusta', () => {
    const f = { name: 'TESTI Oy', country_code: 'FI', business_id: '', foreign_registration_id: '' };
    expect(organizationGap(f)).toMatch(/Y-tunnus/);
    expect(organizationGap({ ...f, business_id: '0000001-9' })).toBeNull();
    expect(organizationGap({ ...f, business_id: '0000001-8' })).toMatch(/Y-tunnus/);
    expect(organizationGap({ ...f, country_code: 'SE' })).toBeNull();
    expect(organizationGap({ ...f, country_code: 'SE', foreign_registration_id: '556000-0000' })).toBeNull();
    expect(organizationGap({ ...f, country_code: 'SE', business_id: '0000001-9' })).toMatch(/Ulkomaiselle/);
    expect(organizationGap({ ...f, country_code: 'Ruotsi' })).toMatch(/maakoodina/);
    expect(organizationGap({ ...f, name: ' ' })).toMatch(/nimi/);
    expect(organizationIdText({ business_id: null, country_code: 'SE', foreign_registration_id: '556000-0000' })).toBe('SE · rekisteritunnus 556000-0000');
    expect(organizationIdText({ business_id: '0000001-9', country_code: 'FI', foreign_registration_id: null })).toBe('Y-tunnus 0000001-9');
  });
  it('suhteen lomake vaatii organisaation ja lajin, eikä vahvistettua suhdetta poisteta', () => {
    expect(affiliationGap({ organization_id: '', kind: 'työsuhde', valid_from: '', valid_to: '' })).toMatch(/organisaatio/);
    expect(affiliationGap({ organization_id: 'o1', kind: 'omistaja', valid_from: '', valid_to: '' })).toMatch(/laji/);
    expect(affiliationGap({ organization_id: 'o1', kind: 'muu', valid_from: '2026-05-01', valid_to: '2026-04-01' })).toMatch(/Päättymispäivä/);
    expect(affiliationGap({ organization_id: 'o1', kind: 'muu', valid_from: '', valid_to: '' })).toBeNull();
    expect(affiliationRemoveBlock(aff({}))).toMatch(/päättymispäivä/);
    expect(affiliationRemoveBlock(aff({ confirmed_at: null }))).toBeNull();
  });
});
