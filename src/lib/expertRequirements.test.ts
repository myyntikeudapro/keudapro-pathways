import { describe, expect, it } from 'vitest';
import { approvalWarnings, compare, customerApprovalNeeded, effectiveRequirements, evaluate, evidenceGaps, evidenceState, experienceMonths, fileGap, finalStatus, isFinal, readiness, ruleGap, safeFileName, type Approval, type Evidence, type Judgment, type Requirement } from './expertRequirements';

const V = 'v1'; const TODAY = '2026-12-09';
const req = (id: string, template: string, rule: Requirement['rule'], extra: Partial<Requirement> = {}): Requirement => ({ id, version_id: V, contract_id: null, overrides_id: null, waived: false, template_id: template, name: id, category: 'muu', role: null, mandatory: true, rule, detail: null, open_interpretation: null, sort: 0, ...extra });
const ev = (id: string, expert: string, templates: string[], state: Evidence['state'], extra: Partial<Evidence> = {}): Evidence => ({ id, expert_id: expert, kind: 'muu', title: id, issuer: null, detail: null, level: null, started_on: null, ended_on: null, issued_on: null, valid_until: null, template_ids: templates, file_path: null, file_name: null, source: 'asiantuntija', state, verified_at: state === 'varmennettu' ? '2026-10-01T08:00:00Z' : null, ...extra });
const appr = (expert: string, party: Approval['party'], decision: Approval['decision'], extra: Partial<Approval> = {}): Approval => ({ id: `${expert}-${party}-${decision}`, expert_id: expert, card_id: 'c', version_id: V, contract_id: null, role: 'valmentaja', party, decision, conditions: decision === 'ehdollinen' ? 'Perehdytys ennen aloitusta' : null, approver_name: 'TESTI Tilaaja', decided_on: '2026-09-29', valid_until: null, document_path: null, document_name: null, note: null, recorded_by: 'u', created_at: '2026-09-29T10:00:00Z', revoked_at: null, revoke_reason: null, ...extra });

// The pilot's shape with invented people: degree by human judgment, 24 months of coaching in 5 years, a valid certificate, B2 Finnish and the customer's approval.
const REQS: Requirement[] = [
  req('tutkinto', 't-deg', { check: 'arvio' }, { category: 'tutkinto' }),
  req('kokemus', 't-exp', { check: 'kesto', minMonths: 24, withinYears: 5 }, { category: 'työkokemus' }),
  req('kortti', 't-cert', { check: 'voimassa' }, { category: 'sertifikaatti' }),
  req('kieli', 't-lang', { check: 'taso', minLevel: 4 }, { category: 'kielitaito', mandatory: false }),
  req('tilaaja', 't-cust', { check: 'hyväksyntä' }, { category: 'asiakashyväksyntä' }),
];
const base = (expert: string, evidence: Evidence[], judgments: Judgment[] = [], approvals: Approval[] = []) => ({ requirements: REQS, evidence, judgments, approvals, expertId: expert, versionId: V, contractId: null, role: 'valmentaja', today: TODAY });
const judged = (expert: string, decision: Judgment['decision'] = 'täyttyy'): Judgment => ({ expert_id: expert, requirement_id: 'tutkinto', decision, reason: 'Sosionomi (AMK) soveltuu tehtävään', evidence_ids: [`${expert}-deg`], decided_by: 'u', decided_at: '2026-10-02T09:00:00Z' });
const full = (expert: string) => [ev(`${expert}-deg`, expert, ['t-deg'], 'varmennettu', { kind: 'tutkinto', level: 3 }), ev(`${expert}-exp`, expert, ['t-exp'], 'varmennettu', { kind: 'työkokemus', started_on: '2022-01-01', ended_on: '2025-12-31' }), ev(`${expert}-cert`, expert, ['t-cert'], 'varmennettu', { kind: 'sertifikaatti', valid_until: '2027-06-30' }), ev(`${expert}-lang`, expert, ['t-lang'], 'varmennettu', { kind: 'kielitaito', level: 6 })];
const outcome = (c: ReturnType<typeof compare>, id: string) => c.results.find(r => r.requirement.id === id)!;

describe('experience inside the review period', () => {
  it('counts whole months, overlapping periods once and nothing outside the period', () => {
    expect(experienceMonths([{ started_on: '2024-01-01', ended_on: '2024-12-31', state: 'varmennettu', verified_at: null }], TODAY)).toBe(12);
    expect(experienceMonths([{ started_on: '2024-01-01', ended_on: '2024-12-31', state: 'varmennettu', verified_at: null }, { started_on: '2024-07-01', ended_on: '2025-06-30', state: 'varmennettu', verified_at: null }], TODAY)).toBe(18);
    expect(experienceMonths([{ started_on: '2015-01-01', ended_on: '2019-12-31', state: 'varmennettu', verified_at: null }], TODAY, 5)).toBe(0);
    expect(experienceMonths([{ started_on: '2020-01-01', ended_on: '2022-12-08', state: 'varmennettu', verified_at: null }], TODAY, 5)).toBe(11);
  });
  it('lets verified ongoing experience count only to the day it was verified', () => {
    expect(experienceMonths([{ started_on: '2025-01-01', ended_on: null, state: 'varmennettu', verified_at: '2025-12-31T10:00:00Z' }], TODAY)).toBe(12);
    expect(experienceMonths([{ started_on: '2025-01-01', ended_on: null, state: 'ilmoitettu', verified_at: null }], TODAY)).toBe(23);
  });
});

describe('requirement comparison', () => {
  it('fulfils a requirement only with verified evidence and names the evidence used', () => {
    const c = compare(base('a', full('a'), [judged('a')]));
    expect(outcome(c, 'kokemus')).toMatchObject({ outcome: 'täyttyy', basis: 'Varmennettu näyttö riittää: 48 / 24 kk viimeisen 5 vuoden aikana.' });
    expect(outcome(c, 'kokemus').evidence.map(e => e.id)).toEqual(['a-exp']);
    expect(outcome(c, 'kortti').outcome).toBe('täyttyy'); expect(outcome(c, 'kieli').outcome).toBe('täyttyy');
  });
  it('keeps self-reported and unchecked evidence apart from verified: enough on paper is still open', () => {
    for (const state of ['ilmoitettu', 'tarkistamaton'] as const) {
      const c = compare(base('a', full('a').map(e => e.id === 'a-exp' ? { ...e, state, verified_at: null } : e), [judged('a')]));
      expect(outcome(c, 'kokemus').outcome).toBe('avoin'); expect(outcome(c, 'kokemus').basis).toContain('ei ole varmennettu');
    }
  });
  it('reports missing evidence as open and insufficient evidence as not met', () => {
    const c = compare(base('a', [ev('short', 'a', ['t-exp'], 'varmennettu', { started_on: '2025-01-01', ended_on: '2025-12-31' }), ev('old', 'a', ['t-cert'], 'varmennettu', { valid_until: '2025-01-31' }), ev('low', 'a', ['t-lang'], 'varmennettu', { level: 3 })]));
    expect(outcome(c, 'tutkinto')).toMatchObject({ outcome: 'arvio' });
    expect(outcome(c, 'kokemus')).toMatchObject({ outcome: 'ei täyty', basis: 'Ilmoitetutkaan tiedot eivät riitä: 12 / 24 kk viimeisen 5 vuoden aikana.' });
    expect(outcome(c, 'kortti')).toMatchObject({ outcome: 'ei täyty' }); expect(outcome(c, 'kieli').outcome).toBe('ei täyty');
    expect(compare(base('b', [])).results.filter(r => r.requirement.rule.check !== 'arvio').every(r => r.outcome === 'avoin')).toBe(true);
    expect(evaluate(REQS[2], base('a', [ev('rej', 'a', ['t-cert'], 'hylätty')]))).toMatchObject({ outcome: 'ei täyty', basis: 'Toimitettua näyttöä ei voitu varmentaa.' });
  });
  it('never matches by words: evidence that only sounds right is supporting competence, not a fulfilled requirement', () => {
    const c = compare(base('a', [ev('Nuorten valmennus 10 vuotta, tutkinto, kortti', 'a', [], 'varmennettu', { started_on: '2016-01-01', ended_on: '2025-12-31' }), ev('other-person', 'x', ['t-exp'], 'varmennettu', { started_on: '2016-01-01', ended_on: '2025-12-31' })]));
    expect(outcome(c, 'kokemus')).toMatchObject({ outcome: 'avoin', basis: 'Näyttöä ei ole kohdistettu tähän vaatimukseen.' });
    expect(c.supporting.map(e => e.id)).toEqual(['Nuorten valmennus 10 vuotta, tutkinto, kortti']);
  });
  it('leaves case-by-case requirements to a person and shows the reason of the recorded judgment', () => {
    const open = compare(base('a', full('a'))); expect(outcome(open, 'tutkinto').outcome).toBe('arvio'); expect(outcome(open, 'tutkinto').evidence.map(e => e.id)).toEqual(['a-deg']);
    expect(outcome(compare(base('a', full('a'), [judged('a')])), 'tutkinto')).toMatchObject({ outcome: 'täyttyy', basis: 'Ihmisen arvio 2.10.2026: Sosionomi (AMK) soveltuu tehtävään' });
    expect(outcome(compare(base('a', full('a'), [judged('a', 'ei täyty')])), 'tutkinto').outcome).toBe('ei täyty');
  });
  it('has no score: one missing mandatory requirement is always listed, however much else is met', () => {
    const c = compare(base('a', full('a').filter(e => e.id !== 'a-cert'), [judged('a')], [appr('a', 'tilaaja', 'hyväksytty')]));
    expect(c.counts).toEqual({ täyttyy: 4, avoin: 1, 'ei täyty': 0, arvio: 0 }); expect(c.mandatoryOpen.map(r => r.requirement.id)).toEqual(['kortti']);
    expect(readiness(c)).toEqual({ key: 'avoin', label: '1 pakollinen vaatimus avoinna' }); expect(readiness(compare(base('b', []))).label).toBe('4 pakollista vaatimusta avoinna'); expect(Object.keys(c)).not.toContain('score');
    const optional = compare(base('a', full('a').filter(e => e.id !== 'a-lang'), [judged('a')], [appr('a', 'tilaaja', 'hyväksytty')]));
    expect(optional.mandatoryOpen).toEqual([]); expect(readiness(optional).key).toBe('täyttyy');
  });
});

describe('contract and role specific requirements', () => {
  const rows = [...REQS, req('kokemus-tiukempi', 't-exp', { check: 'kesto', minMonths: 36, withinYears: 5 }, { contract_id: 'k1', overrides_id: 'kokemus' }), req('kieli-pois', 't-lang', { check: 'taso', minLevel: 4 }, { contract_id: 'k1', overrides_id: 'kieli', waived: true }), req('lisä', 't-extra', { check: 'näyttö' }, { contract_id: 'k1' }), req('vastuu', 't-lead', { check: 'näyttö' }, { role: 'vastuuvalmentaja' }), req('vanha', 't-old', { check: 'näyttö' }, { version_id: 'v0' })];
  it('applies a contract row instead of the base row it overrides, drops a waived one and adds its own', () => {
    expect(effectiveRequirements(rows, V, null, 'valmentaja').map(r => r.id).sort()).toEqual(['kieli', 'kokemus', 'kortti', 'tilaaja', 'tutkinto']);
    expect(effectiveRequirements(rows, V, 'k1', 'valmentaja').map(r => r.id).sort()).toEqual(['kokemus-tiukempi', 'kortti', 'lisä', 'tilaaja', 'tutkinto']);
    expect(effectiveRequirements(rows, V, 'k1', 'vastuuvalmentaja').map(r => r.id)).toContain('vastuu');
  });
  it('lets a contract waive the customer approval, which then is no longer mandatory', () => {
    expect(customerApprovalNeeded(rows, V, 'k1', 'valmentaja')).toBe(true);
    expect(customerApprovalNeeded([...rows, req('ei-tilaajaa', 't-cust', { check: 'hyväksyntä' }, { contract_id: 'k2', overrides_id: 'tilaaja', waived: true })], V, 'k2', 'valmentaja')).toBe(false);
  });
});

describe('approval register: two separate decisions', () => {
  const q = (approvals: Approval[], extra = {}) => finalStatus({ approvals, requirements: REQS, expertId: 'a', versionId: V, versionState: 'voimassa', contractId: null, role: 'valmentaja', today: TODAY, ...extra });
  it('cannot reach a final approved state without the mandatory customer approval', () => {
    expect(q([])).toBe('ei sisäistä hyväksyntää'); expect(q([appr('a', 'tilaaja', 'hyväksytty')])).toBe('ei sisäistä hyväksyntää');
    expect(q([appr('a', 'keudapro', 'hyväksytty')])).toBe('odottaa tilaajan hyväksyntää'); expect(isFinal(q([appr('a', 'keudapro', 'hyväksytty')]))).toBe(false);
    expect(q([appr('a', 'keudapro', 'hyväksytty'), appr('a', 'tilaaja', 'hylätty')])).toBe('tilaaja hylännyt');
    expect(q([appr('a', 'keudapro', 'hyväksytty'), appr('a', 'tilaaja', 'hyväksytty')])).toBe('hyväksytty');
    expect(q([appr('a', 'keudapro', 'hyväksytty'), appr('a', 'tilaaja', 'ehdollinen')])).toBe('hyväksytty ehdoin');
    expect(q([appr('a', 'keudapro', 'hylätty'), appr('a', 'tilaaja', 'hyväksytty')])).toBe('sisäisesti hylätty');
  });
  it('ignores revoked, expired, other-version, other-role and other-person decisions', () => {
    const own = appr('a', 'keudapro', 'hyväksytty');
    for (const bad of [{ revoked_at: '2026-10-01T00:00:00Z' }, { valid_until: '2026-12-08' }, { version_id: 'v0' }, { role: 'vastuuvalmentaja' }, { expert_id: 'b' }, { contract_id: 'k9' }]) expect(q([own, appr('a', 'tilaaja', 'hyväksytty', bad)])).toBe('odottaa tilaajan hyväksyntää');
    expect(q([own, appr('a', 'tilaaja', 'hyväksytty')], { versionState: 'korvattu' })).toBe('vaatimusversio ei voimassa');
    expect(q([own, appr('a', 'tilaaja', 'hyväksytty', { contract_id: 'k1' })], { contractId: 'k1' })).toBe('hyväksytty');
  });
  it('pilot shape with invented people: two approved by the customer on 29.9.2026, one without any decision', () => {
    const approvals = [...['a', 'b', 'c'].map(e => appr(e, 'keudapro', 'hyväksytty')), appr('a', 'tilaaja', 'hyväksytty'), appr('b', 'tilaaja', 'hyväksytty')];
    const status = (e: string) => finalStatus({ approvals, requirements: REQS, expertId: e, versionId: V, versionState: 'voimassa', contractId: null, role: 'valmentaja', today: TODAY });
    expect(['a', 'b', 'c'].map(status)).toEqual(['hyväksytty', 'hyväksytty', 'odottaa tilaajan hyväksyntää']);
    const c = compare({ ...base('c', full('c'), [{ ...judged('c'), evidence_ids: ['c-deg'] }], approvals) });
    expect(outcome(c, 'tilaaja')).toMatchObject({ outcome: 'avoin', basis: 'Tilaajan päätöstä ei ole kirjattu hyväksyntärekisteriin.' }); expect(readiness(c).key).toBe('tilaaja');
    expect(outcome(compare(base('a', full('a'), [judged('a')], approvals)), 'tilaaja').basis).toBe('Tilaajan päätös: hyväksytty, TESTI Tilaaja 29.9.2026. Päätösasiakirjaa ei ole tallennettu.');
    expect(approvalWarnings(c)).toEqual([]);
  });
});

describe('forms', () => {
  it('derives the evidence state from the proof and validates entries', () => {
    expect([evidenceState(false), evidenceState(true)]).toEqual(['ilmoitettu', 'tarkistamaton']);
    expect(evidenceGaps({ kind: 'työkokemus', title: ' ' })).toEqual(['nimi', 'alkamispäivä']); expect(evidenceGaps({ kind: 'tutkinto', title: 'KM', level: null })).toEqual(['taso']);
    expect(evidenceGaps({ kind: 'työkokemus', title: 'Valmentaja', started_on: '2024-02-01', ended_on: '2024-01-01' })).toEqual(['päättymispäivä ei voi olla ennen alkamispäivää']);
    expect(ruleGap({ check: 'kesto' }, 'työkokemus')).toBe('Anna vähimmäiskesto kuukausina (1–600).'); expect(ruleGap({ check: 'kesto', minMonths: 24, withinYears: 5 }, 'työkokemus')).toBeNull();
    expect(ruleGap({ check: 'hyväksyntä' }, 'tutkinto')).toBe('Tarkistustapa ei sovi vaatimusluokkaan.'); expect(ruleGap({ check: 'taso', minLevel: 7 }, 'kielitaito')).toBe('Valitse vähimmäistaso.');
  });
  it('keeps upload names within what the storage rule accepts', () => {
    expect(safeFileName('Tutkintotodistus Äijälä (2020).pdf')).toBe('Tutkintotodistus_Aijala_2020_.pdf'); expect(safeFileName('  ')).toBe('liite');
    expect(fileGap({ type: 'application/zip', size: 10 })).toContain('Sallitut liitteet'); expect(fileGap({ type: 'application/pdf', size: 26 * 1024 * 1024 })).toBe('Tiedosto on yli 25 Mt.'); expect(fileGap({ type: 'image/jpeg', size: 10 })).toBeNull();
  });
});
