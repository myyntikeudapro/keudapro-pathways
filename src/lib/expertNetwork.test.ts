import { describe, expect, it } from 'vitest';
import { availabilityNow, collaboration, deleteBlock, EMPTY_FILTERS, matchesFilters, nextReviewState, profileGaps, profileStale, recheckFields, retentionDate, reviewActions, selectable, sortIndustries, groupIndustries, submitGaps, type Expert } from './expertNetwork';
import { registeredTrainerOptions } from './registeredTrainers';

const base: Expert = { id: 'e1', user_id: null, portal_user_id: null, name: 'Aino Asiantuntija', email: 'aino@example.com', phone: null, region: 'Uusimaa', kind: 'ulkoinen', remote_ok: true, status: 'aktiivinen', source: 'hakemus', review_state: 'hyväksytty', review_note: null,
  review_changed_at: '2026-01-10T10:00:00Z', submitted_at: null, organization: null, specialties: 'Lean', qualifications: null, experience: null, industries: null, audiences: null, industry_tags: ['Sote'], delivery_modes: ['etä'], languages: ['suomi'], capacity_note: null, open_to_work: true,
  verified_at: null, verified_by: null, verification_note: null, recheck_fields: [], recheck_since: null, profile_confirmed_at: '2026-01-10T10:00:00Z', created_at: '2026-01-01T10:00:00Z', updated_at: '2026-01-10T10:00:00Z' };

describe('hakemuksen käsittely', () => {
  it('saapunut hakemus voidaan ottaa tarkistukseen, täydennyttää, hyväksyä tai hylätä', () => { expect(reviewActions('saapunut')).toEqual(['take', 'request', 'approve', 'reject']); });
  it('keskeneräistä hakemusta ei voi hyväksyä eikä hyväksyttyä hylätä', () => { expect(nextReviewState('keskeneräinen', 'approve')).toBeNull(); expect(reviewActions('hyväksytty')).toEqual([]); });
  it('täydennyspyyntö vie tilaan täydennettävä ja hylätyn voi palauttaa tarkistukseen', () => { expect(nextReviewState('tarkistuksessa', 'request')).toBe('täydennettävä'); expect(nextReviewState('hylätty', 'reopen')).toBe('tarkistuksessa'); });
});
describe('näkyvyys kouluttajavalinnoissa', () => {
  it('vain hyväksytty ja aktiivinen on valittavissa', () => {
    expect(selectable(base)).toBe(true); expect(selectable({ ...base, status: 'passiivinen' })).toBe(false); expect(selectable({ ...base, review_state: 'saapunut' })).toBe(false);
    const options = registeredTrainerOptions([base, { ...base, id: 'e2', name: 'Hakija', review_state: 'tarkistuksessa' }, { ...base, id: 'e3', name: 'Passiivinen', status: 'passiivinen' }], []);
    expect(options).toEqual([{ id: 'e1', label: 'Aino Asiantuntija' }]);
  });
  it('portaalitunnus ei muuta koulutuksen viittausta: tunnisteena pysyy rekisterin rivi', () => { expect(registeredTrainerOptions([{ ...base, portal_user_id: 'u9' }], [])[0].id).toBe('e1'); });
  it('yhteistyön tila erottaa hakemuksen, jäsenyyden ja hylkäyksen', () => { expect(collaboration(base)).toBe('aktiivinen'); expect(collaboration({ status: 'passiivinen', review_state: 'täydennettävä' })).toBe('hakemus'); expect(collaboration({ status: 'passiivinen', review_state: 'hylätty' })).toBe('hylätty'); });
});
describe('säilytysajat', () => {
  it('hylätty hakemus poistetaan 6 kuukauden kuluttua päätöksestä', () => { expect(retentionDate({ ...base, review_state: 'hylätty', review_changed_at: '2026-01-31T10:00:00Z' })?.toISOString()).toBe('2026-07-31T10:00:00.000Z'); });
  it('keskeneräinen hakemus poistetaan 12 kuukauden kuluttua viimeisestä päivityksestä', () => { expect(retentionDate({ ...base, review_state: 'keskeneräinen', profile_confirmed_at: '2026-03-05T08:00:00Z' })?.toISOString()).toBe('2027-03-05T08:00:00.000Z'); });
  it('hyväksytyllä profiililla ei ole poistopäivää eikä sitä voi poistaa', () => { expect(retentionDate(base)).toBeNull(); expect(deleteBlock(base)).toContain('passiiviseksi'); expect(deleteBlock({ review_state: 'hylätty' })).toBeNull(); });
  it('kuun viimeinen päivä ei vuoda seuraavaan kuuhun', () => { expect(retentionDate({ ...base, review_state: 'hylätty', review_changed_at: '2026-08-31T10:00:00Z' })?.toISOString()).toBe('2027-02-28T10:00:00.000Z'); });
});
describe('uudelleentarkistus ja seuranta', () => {
  const before = { skills: [{ skill_id: 's1', level: 2 }], specialties: 'Lean', qualifications: 'AmO' };
  it('osaamisalan, erityisosaamisen tai pätevyyden muutos merkitään tarkistettavaksi', () => {
    expect(recheckFields(before, { ...before, skills: [{ skill_id: 's1', level: 3 }] })).toEqual(['osaamisalat']);
    expect(recheckFields(before, { ...before, qualifications: 'AmO, KM' })).toEqual(['tutkinnot ja pätevyydet']);
  });
  it('muuttumaton osaaminen ei vaadi tarkistusta', () => { expect(recheckFields(before, { ...before, specialties: ' Lean ' })).toEqual([]); });
  it('profiili vanhenee 12 kuukaudessa ja puutteet nimetään', () => {
    expect(profileStale(base, new Date('2027-01-10T10:00:00Z'))).toBe(true); expect(profileStale(base, new Date('2026-12-01T10:00:00Z'))).toBe(false);
    expect(profileGaps({ ...base, email: null, languages: [], specialties: null }, 0)).toEqual(['yhteystieto', 'osaamisalat', 'kielet']);
  });
  it('hakemusta ei voi lähettää ilman toteutustapaa ja osaamista', () => { expect(submitGaps({ name: 'A', delivery_modes: [], specialties: '', skills: [] })).toHaveLength(2); expect(submitGaps({ name: 'A', delivery_modes: ['etä'], specialties: 'Lean', skills: [] })).toEqual([]); });
});
describe('haku ja saatavuus', () => {
  const now = new Date('2026-06-01T09:00:00Z'); const ctx = { skills: [{ expert_id: 'e1', skill_id: 's1', level: 2 }], skillNames: { s1: 'Tekoäly' }, availability: [{ id: 'a', expert_id: 'e1', kind: 'käytettävissä', starts_at: '2026-05-01T00:00:00Z', ends_at: '2026-07-01T00:00:00Z', note: null }], now };
  it('osaamishaku löytää osaamisalan nimellä ja suodattimet rajaavat', () => {
    expect(matchesFilters(base, { ...EMPTY_FILTERS, search: 'tekoäly uusimaa' }, ctx)).toBe(true); expect(matchesFilters(base, { ...EMPTY_FILTERS, mode: 'lähi' }, ctx)).toBe(false);
    expect(matchesFilters(base, { ...EMPTY_FILTERS, skill: 's1', availability: 'käytettävissä' }, ctx)).toBe(true); expect(matchesFilters({ ...base, review_state: 'saapunut', status: 'passiivinen' }, EMPTY_FILTERS, ctx)).toBe(false);
  });
  it('este voittaa samanaikaisen käytettävissä-jakson', () => { expect(availabilityNow([...ctx.availability, { kind: 'estynyt', starts_at: '2026-05-30T00:00:00Z', ends_at: '2026-06-02T00:00:00Z' }], now)).toBe('estynyt'); expect(availabilityNow([], now)).toBe('ei ilmoitettu'); });
});
import { portalMember, safeNext } from './expertPortal';
describe('portaalin oikeudet', () => {
  it('saatavuus ja toimeksiannot avautuvat vain hyväksytylle ja aktiiviselle', () => { expect(portalMember({ review_state: 'hyväksytty', status: 'aktiivinen' })).toBe(true); expect(portalMember({ review_state: 'saapunut', status: 'passiivinen' })).toBe(false); expect(portalMember({ review_state: 'hyväksytty', status: 'passiivinen' })).toBe(false); expect(portalMember(null)).toBe(false); });
  it('kirjautumisen jälkeen jatketaan vain portaalin sivuille, ei työtilaan', () => { expect(safeNext('/asiantuntijat/kutsu/abc123')).toBe('/asiantuntijat/kutsu/abc123'); expect(safeNext('/admin')).toBe('/asiantuntijat/profiili'); expect(safeNext('//evil.example')).toBe('/asiantuntijat/profiili'); expect(safeNext(null)).toBe('/asiantuntijat/profiili'); });
});

describe('industry selection list', () => {
  it('filters by a chosen industry and finds it with the free search', () => {
    const ctx = { skills: [], skillNames: {}, availability: [] };
    expect(matchesFilters(base, { ...EMPTY_FILTERS, industry: 'Sote' }, ctx)).toBe(true);
    expect(matchesFilters(base, { ...EMPTY_FILTERS, industry: 'Logistiikka' }, ctx)).toBe(false);
    expect(matchesFilters(base, { ...EMPTY_FILTERS, search: 'sote' }, ctx)).toBe(true);
    expect(matchesFilters({ ...base, industry_tags: undefined as unknown as string[] }, { ...EMPTY_FILTERS, industry: 'Sote' }, ctx)).toBe(false);
  });
});

describe('sortIndustries', () => {
  it('keeps the catch-all choice last and the rest alphabetical', () => {
    expect(sortIndustries(['Yrittäjyys', 'Muu koulutus- tai valmennusala', 'Autot ja logistiikka', 'Muu koulutus- tai valmennusala', 'Elintarvikeala']))
      .toEqual(['Autot ja logistiikka', 'Elintarvikeala', 'Yrittäjyys', 'Muu koulutus- tai valmennusala']);
  });
});

describe('industry groups', () => {
  const groups = { 'Elintarvikeala': 'Teollisuus', 'Sähkö- ja automaatioala': 'Teollisuus', 'Sosiaali- ja terveysala': 'Sote', 'Yrittäjyys': 'Muut toimialat', 'Muu koulutus- tai valmennusala': 'Muut toimialat' };
  it('lists fields under the six main industries in the fixed order, unknown names under Muut toimialat', () => {
    expect(groupIndustries(['Muu koulutus- tai valmennusala', 'Vanha ala', 'Sosiaali- ja terveysala', 'Sähkö- ja automaatioala', 'Elintarvikeala', 'Yrittäjyys'], groups)).toEqual([
      { group: 'Teollisuus', names: ['Elintarvikeala', 'Sähkö- ja automaatioala'] },
      { group: 'Sote', names: ['Sosiaali- ja terveysala'] },
      { group: 'Muut toimialat', names: ['Vanha ala', 'Yrittäjyys', 'Muu koulutus- tai valmennusala'] }]);
  });
  it('finds a person by main industry when one of their fields belongs to it', () => {
    const ctx = { skills: [], skillNames: {}, availability: [], industryGroups: groups };
    const person = { ...base, industry_tags: ['Elintarvikeala'] };
    expect(matchesFilters(person, { ...EMPTY_FILTERS, industryGroup: 'Teollisuus' }, ctx)).toBe(true);
    expect(matchesFilters(person, { ...EMPTY_FILTERS, industryGroup: 'Sote' }, ctx)).toBe(false);
  });
});
