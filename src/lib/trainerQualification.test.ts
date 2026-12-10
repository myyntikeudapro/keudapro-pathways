import { describe, expect, it } from 'vitest';
import type { Approval, CardVersion, Evidence, Requirement, ServiceCard } from './expertRequirements';
import { expertFor, qualificationSummary, readScope, scopeParams, serviceLink, summaryShort, withScope, helsinkiDay, type SummaryInput } from './trainerQualification';

const card = (id: string, extra: Partial<ServiceCard> = {}): ServiceCard => ({ id, name: id, description: null, product_id: null, template_key: null, archived_at: null, ...extra });
const version = (id: string, cardId: string, state: CardVersion['state'] = 'voimassa', roles = ['valmentaja']): CardVersion => ({ id, card_id: cardId, version: 1, state, roles, valid_from: null, valid_to: null, source_note: null, published_at: null });
const req = (id: string, extra: Partial<Requirement> = {}): Requirement => ({ id, version_id: 'v1', contract_id: null, overrides_id: null, waived: false, template_id: `t-${id}`, name: `Vaatimus ${id}`, category: 'sertifikaatti', role: null, mandatory: true, rule: { check: 'näyttö' }, detail: null, open_interpretation: null, sort: 1, ...extra });
const customerReq = req('tilaaja', { category: 'asiakashyväksyntä', rule: { check: 'hyväksyntä' }, name: 'Tilaajan hyväksyntä' });
const ev = (id: string, template: string, state: Evidence['state'], expert = 'e1'): Evidence => ({ id, expert_id: expert, kind: 'sertifikaatti', title: id, issuer: null, detail: null, level: null, started_on: null, ended_on: null, issued_on: null, valid_until: null, template_ids: [template], file_path: null, file_name: null, source: 'staff', state, verified_at: null });
const dec = (party: Approval['party'], decision: Approval['decision'], extra: Partial<Approval> = {}): Approval => ({ id: `${party}-${decision}-${extra.decided_on ?? ''}`, expert_id: 'e1', card_id: 'c1', version_id: 'v1', contract_id: null, role: 'valmentaja', party, decision, conditions: null, approver_name: 'Testi Hyväksyjä', decided_on: '2026-09-01', valid_until: null, document_path: null, document_name: null, note: null, recorded_by: 'u', created_at: '2026-09-01T10:00:00Z', revoked_at: null, revoke_reason: null, ...extra });
const registry = [{ id: 'e1', user_id: null, name: 'TESTI A' }, { id: 'e2', user_id: 'u2', name: 'TESTI B', portal_user_id: 'portal-2' }];
const input = (extra: Partial<SummaryInput> = {}): SummaryInput => ({ ref: 'e1', registry, scope: { cardId: 'c1', contractId: null, role: 'valmentaja' }, versions: [version('v1', 'c1')], requirements: [req('a'), customerReq], evidence: [ev('n1', 't-a', 'varmennettu')], judgments: [], approvals: [], day: '2026-12-10', ...extra });
const ok = (extra: Partial<SummaryInput> = {}) => { const s = qualificationSummary(input(extra)); if (s.state !== 'ok') throw new Error(`ei arviota: ${s.state}`); return s; };

describe('palveluyhteys', () => {
  it('esitäyttää palvelun vain, kun toteutuspohjan tunniste osuu täsmälleen yhteen korttiin', () => {
    expect(serviceLink([card('c1', { template_key: 'nuoret' }), card('c2', { template_key: 'muu' })], { templateKey: 'nuoret' })).toEqual({ cardId: 'c1', matches: 1 });
  });
  it('ei valitse ensimmäistä, kun vaihtoehtoja on useita, eikä mitään ilman tunnistetta tai arkistoidusta kortista', () => {
    expect(serviceLink([card('c1', { template_key: 'k' }), card('c2', { template_key: 'k' })], { templateKey: 'k' })).toEqual({ cardId: null, matches: 2 });
    expect(serviceLink([card('c1'), card('c2')], {}).cardId).toBeNull();
    expect(serviceLink([card('c1', { product_id: 'p', archived_at: '2026-01-01' })], { productId: 'p' }).cardId).toBeNull();
  });
  it('lukee rajauksen osoitteesta vain samalle koulutukselle eikä hyväksy toisen palvelun sopimusta tai tuntematonta roolia', () => {
    const data = { cards: [card('c1'), card('c2')], versions: [version('v1', 'c1', 'voimassa', ['valmentaja', 'ohjaaja']), version('v2', 'c2')], contracts: [{ id: 'k2', card_id: 'c2', name: 'S', customer_name: 'A', contract_ref: null, valid_from: null, valid_to: null, note: null, archived_at: null }] };
    const p = scopeParams(new URLSearchParams('valilehti=aikataulu'), 'koulutus-1', { cardId: 'c1', contractId: 'k2', role: 'ohjaaja' });
    expect(p.get('valilehti')).toBe('aikataulu');
    expect(readScope(p, 'koulutus-1', data)).toMatchObject({ cardId: 'c1', contractId: null, role: 'ohjaaja', prefilled: false });
    expect(readScope(p, 'koulutus-2', data)).toMatchObject({ cardId: null, contractId: null, role: null });
    expect(readScope(new URLSearchParams(), 'koulutus-1', data).role).toBeNull();
    expect(withScope('/admin/tuotanto?toteutus=x', p)).toBe('/admin/tuotanto?toteutus=x&arvio_koulutus=koulutus-1&arvio_palvelu=c1&arvio_sopimus=k2&arvio_rooli=ohjaaja');
    expect(withScope('/admin/tuotanto', new URLSearchParams())).toBe('/admin/tuotanto');
  });
});

describe('henkilön ratkaisu', () => {
  it('löytää henkilön rekisterin tunnisteella ja työtilan käyttäjätunnisteella, ei portaalitunnuksella', () => {
    expect(expertFor(registry, 'e1')?.id).toBe('e1'); expect(expertFor(registry, 'u2')?.id).toBe('e2'); expect(expertFor(registry, 'portal-2')).toBeNull();
  });
  it('rekisteriin liittämätön työtilakäyttäjä ei saa arviota', () => { expect(qualificationSummary(input({ ref: 'vieras-kayttaja' })).state).toBe('ei rekisteriyhteyttä'); });
});

describe('kolme erillistä tietoa', () => {
  it('varmennettu näyttö täyttää vaatimuksen, tarkistamaton ei', () => {
    expect(ok().requirements).toBe('täyttyy');
    const open = ok({ evidence: [ev('n1', 't-a', 'tarkistamaton')] });
    expect(open.requirements).toBe('avoin'); expect(open.open).toEqual(['Vaatimus a: puuttuu tai todentamaton']);
  });
  it('täyttyvät vaatimukset eivät tarkoita päätöstä: päätökset puuttuvat erikseen', () => {
    const s = ok(); expect([s.own, s.customer]).toEqual(['ei kirjattu', 'puuttuu']);
    expect(summaryShort(s)).toBe('vaatimukset täyttyvät todennetusti · KeudaPRO ei kirjattu · tilaaja puuttuu');
  });
  it('näyttää ehdollisen, hylätyn ja hyväksytyn päätöksen omina tietoinaan ehtoineen', () => {
    const s = ok({ approvals: [dec('keudapro', 'ehdollinen', { conditions: 'Perehdytys ennen aloitusta', valid_until: '2027-06-30' }), dec('tilaaja', 'hylätty')] });
    expect([s.own, s.customer]).toEqual(['ehdollinen', 'hylätty']); expect(s.conditions).toEqual(['KeudaPRO: Perehdytys ennen aloitusta']); expect(s.validity).toEqual(['KeudaPROn päätös: voimassa 30.6.2027 asti']);
    expect(ok({ approvals: [dec('keudapro', 'hyväksytty'), dec('tilaaja', 'hyväksytty')] })).toMatchObject({ own: 'hyväksytty', customer: 'hyväksytty' });
  });
  it('kumottu ja vanhentunut päätös eivät ole voimassa, ja vanhentuminen kerrotaan', () => {
    expect(ok({ approvals: [dec('keudapro', 'hyväksytty', { revoked_at: '2026-10-01T00:00:00Z' })] }).own).toBe('ei kirjattu');
    const s = ok({ approvals: [dec('tilaaja', 'hyväksytty', { valid_until: '2026-11-30' })] });
    expect(s.customer).toBe('puuttuu'); expect(s.validity).toEqual(['Tilaajan päätös: aiempi päätös päättyi 30.11.2026']);
  });
  it('väärän sopimuksen, roolin tai vaatimusversion päätös ei kelpaa', () => {
    expect(ok({ approvals: [dec('keudapro', 'hyväksytty', { contract_id: 'toinen-sopimus' })] }).own).toBe('ei kirjattu');
    expect(ok({ approvals: [dec('keudapro', 'hyväksytty', { role: 'ohjaaja' })] }).own).toBe('ei kirjattu');
    expect(ok({ approvals: [dec('keudapro', 'hyväksytty', { version_id: 'vanha-versio' })] }).own).toBe('ei kirjattu');
    expect(ok({ scope: { cardId: 'c1', contractId: 'toinen-sopimus', role: 'valmentaja' }, approvals: [dec('keudapro', 'hyväksytty', { contract_id: 'toinen-sopimus' })] }).own).toBe('hyväksytty');
  });
  it('sopimuksen tarkennus lisää vaatimuksen vain, kun sopimus on valittu; ilman sitä arvio on yleisarvio', () => {
    const requirements = [req('a'), req('lisä', { contract_id: 'k1', name: 'Sopimuksen lisävaatimus' })];
    expect(ok({ requirements })).toMatchObject({ requirements: 'täyttyy', general: true });
    expect(ok({ requirements, scope: { cardId: 'c1', contractId: 'k1', role: 'valmentaja' } })).toMatchObject({ requirements: 'avoin', general: false, open: ['Sopimuksen lisävaatimus: puuttuu tai todentamaton'] });
  });
  it('palvelu, joka ei vaadi tilaajan hyväksyntää, näyttää tilaajan päätöksen tilana ei vaadita', () => { expect(ok({ requirements: [req('a')] }).customer).toBe('ei vaadita'); });
});

describe('mikään puuttuva tieto ei näy hyväksyntänä', () => {
  it('tyhjä vaatimusjoukko ei täytä vaatimuksia', () => { expect(ok({ requirements: [] })).toMatchObject({ requirements: 'ei vaatimuksia', own: 'ei kirjattu', customer: 'ei vaadita' }); });
  it('latausvirhe, puuttuva palvelu, julkaisematon versio ja puuttuva rooli erotellaan', () => {
    const full = { approvals: [dec('keudapro', 'hyväksytty'), dec('tilaaja', 'hyväksytty')] };
    expect(qualificationSummary(input({ ...full, failed: true })).state).toBe('latausvirhe');
    expect(qualificationSummary(input({ ...full, loading: true })).state).toBe('ladataan');
    expect(qualificationSummary(input({ ...full, scope: { cardId: null, contractId: null, role: null } })).state).toBe('ei palvelua');
    expect(qualificationSummary(input({ ...full, versions: [version('v1', 'c1', 'luonnos')] })).state).toBe('ei julkaistua versiota');
    expect(qualificationSummary(input({ ...full, scope: { cardId: 'c1', contractId: null, role: null } })).state).toBe('ei roolia');
    expect(summaryShort({ state: 'ei palvelua' })).toBe('');
  });
});

describe('päivärajat', () => {
  const approvals = [dec('keudapro', 'hyväksytty', { valid_until: '2027-01-31' }), dec('tilaaja', 'hyväksytty', { valid_until: '2027-01-31' })];
  it('myöhemmin päättyvä hyväksyntä kattaa viimeisen voimassaolopäivän koulutuskerran, ei sen jälkeistä', () => {
    expect(ok({ approvals, day: '2027-01-31' })).toMatchObject({ own: 'hyväksytty', customer: 'hyväksytty' });
    expect(ok({ approvals, day: '2027-02-01' })).toMatchObject({ own: 'ei kirjattu', customer: 'puuttuu' });
  });
  it('tulevaisuuteen päivätty päätös ei ole voimassa tänään, mutta on päätöspäivästä alkaen', () => {
    const future = [dec('keudapro', 'hyväksytty', { decided_on: '2026-12-20' })];
    expect(ok({ approvals: future, day: '2026-12-10' }).own).toBe('ei kirjattu'); expect(ok({ approvals: future, day: '2026-12-20' }).own).toBe('hyväksytty');
  });
  it('koulutuskerran päivä on Helsingin kalenteripäivä', () => { expect(helsinkiDay('2027-01-31T22:30:00Z')).toBe('2027-02-01'); });
});
