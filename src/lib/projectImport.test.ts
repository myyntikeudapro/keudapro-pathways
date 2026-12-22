// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildEnrichPreview, buildProjectPreview, guessPersonName, matchManager, parseDay, parseMoney, parsePath, parseProjectTable, parseStatus, projectStateLabel, projectSummary, toEnrichDecision, toProjectDecision, verifyGaps,
  type LegacyProject, type ProjectContext, type ProjectFileRow, type ProjectRaw } from './projectImport';

// Invented data only: TESTI names, invented Severa customer and project numbers.
const EMPTY: ProjectRaw = { project_no: '', name: '', customer_name: '', customer_no: '', project_manager: '', deadline: '', development: '', path: '', status: '', started_on: '', ended_on: '', contract_value: '', billing_state: '' };
const row = (rowNo: number, patch: Partial<ProjectRaw>): ProjectFileRow => ({ rowNo, raw: { ...EMPTY, project_no: String(990100 + rowNo), name: `TESTI projekti ${rowNo}`, customer_name: 'TESTI Kaupunki', customer_no: '990002', project_manager: 'TESTI Satu Tuottaja', deadline: '31.12.2030', development: '80 %', ...patch } });
const project = (patch: Partial<LegacyProject>): LegacyProject => ({ id: 'p-1', source_system: 'Severa', source_project_no: '990150', name: 'TESTI tuotu', unit_id: 'unit-2', organization_id: 'org-2', path: 'history', owner_id: null, source_raw: { customer_no: '990002' }, status: null, started_on: null, ended_on: null, contract_value: null, billing_state: null, verified: {}, lead_id: null, contains_person_name: false, import_batch_id: null, created_by: null, created_at: '2026-12-22T00:00:00Z', updated_at: '2026-12-22T00:00:00Z', ...patch });
const ctx: ProjectContext = {
  orgs: [{ id: 'org-1', name: 'TESTI Projektiasiakas Oy', business_id: '9900011-4' }, { id: 'org-2', name: 'TESTI Kaupunki', business_id: '9900012-2' }],
  units: [{ id: 'unit-1', organization_id: 'org-1', name: 'TESTI Projektiasiakas Oy', source_system: 'Severa', source_customer_no: '990001' }, { id: 'unit-2', organization_id: 'org-2', name: 'TESTI Kaupunki / työllisyys', source_system: 'Severa', source_customer_no: '990002' }, { id: 'unit-x', organization_id: 'org-2', name: 'TESTI Nimetty Oy', source_system: null, source_customer_no: null }],
  leads: [{ id: 'lead-1', organization_id: 'org-1', project_number: 2000, mt_personal: false }, { id: 'lead-2', organization_id: 'org-2', project_number: null, mt_personal: false }],
  projects: [], staff: [{ user_id: 'u-satu', display_name: 'TESTI Satu Tuottaja', email: 's@example.com' }],
};
const one = (patch: Partial<ProjectRaw>, c = ctx, edit = {}) => buildProjectPreview([row(1, patch)], c, { 1: edit })[0];

describe('Tiedoston jäsennys', () => {
  it('reads project columns by header and recognises what the file can be used for', () => {
    const t = parseProjectTable([['Projektinumero', 'Projektin nimi', 'Asiakas', 'Asiakasnumero', 'Projektipäällikkö', 'Deadline', 'Kehitys'], ['990101', 'TESTI A', 'TESTI Kaupunki', '990002', 'TESTI Satu Tuottaja', '1.2.2030', '50 %'], ['', '', '', '', '', '', '']]);
    expect(t.error).toBeNull(); expect(t.kinds).toEqual(['projects']);
    expect(t.rows).toEqual([{ rowNo: 2, raw: { ...EMPTY, project_no: '990101', name: 'TESTI A', customer_name: 'TESTI Kaupunki', customer_no: '990002', project_manager: 'TESTI Satu Tuottaja', deadline: '1.2.2030', development: '50 %' } }]);
    expect(parseProjectTable([['Projektinumero', 'Tila', 'Sopimusarvo'], ['990101', 'Päättynyt', '100']]).kinds).toEqual(['project_enrichment']);
    expect(parseProjectTable([['Nimi', 'Asiakasnumero'], ['x', '1']]).error).toContain('Projektinumero');
    expect(parseProjectTable([['Projektinumero', 'Deadline'], ['1', 'x']]).error).toContain('Asiakasnumero');
  });
  it('reads values without guessing', () => {
    expect(parseStatus('Päättynyt')).toBe('completed'); expect(parseStatus('')).toBeNull(); expect(parseStatus('ehkä')).toBeUndefined();
    expect(parseDay('5.3.2026')).toBe('2026-03-05'); expect(parseDay('2026-03-05')).toBe('2026-03-05'); expect(parseDay('31.2.2026')).toBeUndefined(); expect(parseDay('')).toBeNull();
    expect(parseMoney('1 255,50 €')).toBe('1255.5'); expect(parseMoney('4000')).toBe('4000'); expect(parseMoney('noin 4000')).toBeUndefined();
    expect(parsePath('5')).toBe('template'); expect(parsePath('history')).toBe('history'); expect(parsePath('jotain')).toBeNull();
  });
});

describe('Asiakaskytkentä ja tuontipolut', () => {
  it('links the customer only by the unit Severa customer number, never by name', () => {
    expect(one({})).toMatchObject({ status: 'valmis', unit: { id: 'unit-2' }, org: { id: 'org-2' } });
    const byName = one({ customer_no: '990999', customer_name: 'TESTI Kaupunki' });
    expect(byName).toMatchObject({ status: 'estetty', unit: null }); expect(byName.groups).toContain('asiakas_puuttuu');
    expect(one({ customer_no: '', customer_name: 'TESTI Nimetty Oy' }).unit).toBeNull();
    expect(toProjectDecision(byName)).toBeNull();
  });
  it('never derives status or path from Deadline or Kehitys', () => {
    const past = one({ deadline: '1.1.2020', development: '100 %' }), future = one({ deadline: '1.1.2035', development: '0 %' });
    expect(past.path).toBe('history'); expect(future.path).toBe('history');
    expect(toProjectDecision(past)).toEqual({ ...toProjectDecision(future) });
    expect(projectStateLabel({ status: null })).toBe('Tila vahvistamatta');
  });
  it('routes technical cards to their own paths and never imports a template', () => {
    expect(one({ customer_no: '2000' })).toMatchObject({ path: 'open_training', status: 'valmis', unit: null, groups: ['avoimet', 'valmiit'] });
    expect(one({ customer_no: '200001' })).toMatchObject({ path: 'internal', status: 'valmis', unit: null });
    const t = one({ customer_no: '20000' });
    expect(t).toMatchObject({ path: 'template', status: 'pohja' }); expect(toProjectDecision(t)).toEqual({ row_no: 1, decision: 'ei_tuoda' });
    expect(one({ customer_no: '20000' }, ctx, { path: 'template' }).status).toBe('pohja');
    expect(buildProjectPreview([row(1, { customer_no: '20000' })], ctx, {}, { 1: { row_no: 1, outcome: 'ei_tuoda', error: null, organization_id: null } })[0].status).toBe('ei_tuoda');
  });
  it('lets the admin change the path; a customer path still needs the unit', () => {
    expect(one({ customer_no: '2000' }, ctx, { path: 'history' })).toMatchObject({ status: 'estetty', path: 'history' });
    expect(toProjectDecision(one({}, ctx, { path: 'active_or_future' }))).toMatchObject({ decision: 'muuta', path: 'active_or_future' });
  });
  it('stops a row whose customer already has a workspace project until a person decides', () => {
    const open = one({ customer_no: '990001' });
    expect(open).toMatchObject({ status: 'tarkista', leadId: null }); expect(open.groups).toContain('sama_tyo'); expect(toProjectDecision(open)).toBeNull();
    expect(toProjectDecision(one({ customer_no: '990001' }, ctx, { lead: 'lead-1' }))).toMatchObject({ lead_id: 'lead-1', decision: 'muuta' });
    expect(toProjectDecision(one({ customer_no: '990001' }, ctx, { lead: 'eri' }))).toMatchObject({ lead_id: null });
    expect(one({ customer_no: '990001' }, ctx, { lead: 'lead-2' }).leadId).toBeNull();
  });
  it('proposes the person-name flag and lets the admin change it', () => {
    expect(guessPersonName('TESTI Muutosturva Sukunimi')).toBe(true); expect(guessPersonName('TESTI Hygieniakoulutus')).toBe(false);
    expect(one({ name: 'TESTI Muutosturva Sukunimi' }).containsPersonName).toBe(true);
    expect(toProjectDecision(one({ name: 'TESTI Muutosturva Sukunimi' }, ctx, { containsPersonName: false }))).toMatchObject({ contains_person_name: false });
  });
  it('blocks duplicates and marks an imported number as already imported', () => {
    const dup = buildProjectPreview([row(1, { project_no: '990150' }), row(2, { project_no: '990150' })], ctx);
    expect(dup.map(r => r.status)).toEqual(['estetty', 'estetty']);
    const again = buildProjectPreview([row(1, { project_no: '990150' })], { ...ctx, projects: [project({})] })[0];
    expect(again).toMatchObject({ status: 'tuotu', groups: ['jo_tuotu'], importedOrgId: 'org-2' }); expect(toProjectDecision(again)).toBeNull();
    expect(one({ project_no: 'A B' }).status).toBe('estetty');
  });
  it('sets the project manager only for an exact unique staff name and summarises the batch', () => {
    expect(matchManager('testi satu tuottaja', ctx.staff)).toBe('u-satu'); expect(matchManager('Satu', ctx.staff)).toBeNull();
    const rows = buildProjectPreview([row(1, {}), row(2, { customer_no: '2000' }), row(3, { customer_no: '20000' }), row(4, { customer_no: '990999' })], ctx);
    expect(projectSummary(rows)).toEqual({ rows: 2, customer: 1, open: 1, internal: 0, linked: 0, personNames: 0 });
  });
});

describe('Täydennystuonti', () => {
  const c = { projects: [project({})] };
  const en = (patch: Partial<ProjectRaw>, p = c, edit = {}) => buildEnrichPreview([{ rowNo: 2, raw: { ...EMPTY, project_no: '990150', ...patch } }], p, { 2: edit })[0];
  it('fills empty fields and shows current → file value', () => {
    const r = en({ status: 'Päättynyt', started_on: '1.2.2026', contract_value: '4 000,00' });
    expect(r.status).toBe('valmis'); expect(r.fields).toEqual(['status', 'started_on', 'contract_value']);
    expect(r.diffs.find(d => d.field === 'status')).toEqual({ field: 'status', current: null, next: 'completed', state: 'tayttyy' });
    expect(r.diffs.find(d => d.field === 'ended_on')?.state).toBe('tyhja');
    expect(toEnrichDecision(r)).toEqual({ row_no: 2, decision: 'hyvaksy', fields: ['status', 'started_on', 'contract_value'], overwrite: [] });
  });
  it('protects a hand-confirmed value unless the admin chooses to replace it', () => {
    const p = { projects: [project({ status: 'active', contract_value: 5000, verified: { status: { source: 'manual' }, contract_value: { source: 'severa_export' } } })] };
    const r = en({ status: 'Päättynyt', contract_value: '4000' }, p);
    expect(r.diffs.find(d => d.field === 'status')?.state).toBe('suojattu'); expect(r.diffs.find(d => d.field === 'contract_value')?.state).toBe('muuttuu');
    expect(r.fields).toEqual(['contract_value']);
    expect(en({ status: 'Päättynyt' }, p).status).toBe('ei_muutoksia');
    expect(toEnrichDecision(en({ status: 'Päättynyt' }, p, { overwrite: ['status'] }))).toEqual({ row_no: 2, decision: 'muuta', fields: ['status'], overwrite: ['status'] });
    expect(en({ status: 'Käynnissä' }, p).diffs.find(d => d.field === 'status')?.state).toBe('sama');
  });
  it('stops an unknown number, a changed customer number and unreadable values', () => {
    expect(en({ project_no: '990777', status: 'Päättynyt' })).toMatchObject({ status: 'estetty', project: null });
    expect(en({ customer_no: '990003', status: 'Päättynyt' }).status).toBe('estetty');
    expect(en({ customer_no: '990002', status: 'Päättynyt' }).status).toBe('valmis');
    expect(en({ status: 'ehkä' }).status).toBe('estetty');
    expect(toEnrichDecision(en({ status: 'ehkä' }))).toBeNull();
  });
});

describe('Vahvistuslomake', () => {
  it('names unreadable values before saving', () => {
    expect(verifyGaps({ status: '', startedOn: '2026-02-01', endedOn: '2026-01-01', contractValue: 'paljon', billingState: '', path: '' })).toHaveLength(2);
    expect(verifyGaps({ status: 'completed', startedOn: '2026-01-01', endedOn: '2026-02-01', contractValue: '4 000,00', billingState: 'billed', path: '' })).toEqual([]);
  });
  it('skips the totals row and computes Kehitys from the helper columns when the formula has no result', () => {
    const r = parseProjectTable([
      ['Projektinumero', 'Projektin nimi', 'Asiakas', 'Asiakasnumero', 'Kehitys - Dividend', 'Kehitys - Divisor', 'Kehitys', 'Deadline'],
      ['1539', 'TESTI projekti', 'TESTI asiakas', '2100', '81.3333333', '1', '=IF(F2=0,"",E2/F2)', '2027-01-04'],
      ['1540', 'TESTI toinen', 'TESTI asiakas', '2100', '10', '0', '', ''],
      ['', '', '', '', '500', '2', '250', ''],
    ]);
    expect(r.error).toBeNull();
    expect(r.rows.map(x => x.raw.project_no)).toEqual(['1539', '1540']);
    expect(r.rows[0].raw.development).toBe('81.33');
    expect(r.rows[1].raw.development).toBe('');
  });
});
