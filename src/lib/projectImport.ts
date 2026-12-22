import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { cleanText, parseCsv, sha256Hex, type Staff } from './customerImport';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** Rules of the Severa project import. Nothing here writes; every write goes through the role-checked crm_project_import_* / crm_legacy_project_* commands.
 *  A Severa project is customer history: it never becomes a sales case, offer, order, delivery or invoice and never takes a workspace project number. */
export type ProjectPath = 'active_or_future' | 'history' | 'open_training' | 'internal';
export type ImportPath = ProjectPath | 'template';
export type BatchKind = 'projects' | 'project_enrichment';
export const PATH_LABELS: Record<ImportPath, string> = {
  active_or_future: 'Käynnissä oleva tai tuleva asiakasprojekti', history: 'Päättynyt asiakasprojekti (asiakkuushistoria)',
  open_training: 'Avoimen koulutuksen toteutus', internal: 'Sisäinen kehittämisprojekti', template: 'Tekninen projektipohja (ei tuoda)',
};
const PATH_ORDER: ImportPath[] = ['active_or_future', 'history', 'open_training', 'internal', 'template'];
export const CUSTOMER_PATHS: ImportPath[] = ['active_or_future', 'history'];
/** Severa's technical customer cards from the approved plan; they decide the path, never a customer link. */
export const TECHNICAL_CARDS: Record<string, ImportPath> = { '2000': 'open_training', '20000': 'template', '200001': 'internal' };
export const STATUS_LABELS: Record<string, string> = { active: 'Käynnissä', upcoming: 'Tuleva', completed: 'Päättynyt', cancelled: 'Peruttu' };
export const BILLING_LABELS: Record<string, string> = { not_billed: 'Laskuttamatta', partly_billed: 'Osittain laskutettu', billed: 'Laskutettu', not_billable: 'Ei laskuteta' };
export const UNVERIFIED_SOURCE = 'Severan lähdetieto, ei vahvistettu';
export const PROJECT_CHUNK = 25;

export type ProjectRaw = { project_no: string; name: string; customer_name: string; customer_no: string; project_manager: string; deadline: string; development: string; path: string; status: string; started_on: string; ended_on: string; contract_value: string; billing_state: string };
export type ProjectFileRow = { rowNo: number; raw: ProjectRaw };
export type LegacyProject = Tables<'crm_legacy_projects'>;
export type StoredProjectRow = { row_no: number; outcome: string | null; error: string | null; organization_id: string | null; legacy_project_id?: string | null };
export type ProjectUnit = { id: string; organization_id: string; name: string; source_system: string | null; source_customer_no: string | null };
export type ProjectOrg = { id: string; name: string; business_id: string | null };
export type WorkLead = { id: string; organization_id: string | null; project_number?: number | null; mt_personal?: boolean | null };
export type ProjectContext = { units: ProjectUnit[]; orgs: ProjectOrg[]; leads: WorkLead[]; projects: LegacyProject[]; staff: Staff[] };

const key = (v: unknown) => cleanText(v).toLocaleLowerCase('fi');
const HEADERS: Record<string, keyof ProjectRaw> = {
  projektinumero: 'project_no', 'severa-projektinumero': 'project_no', 'projektin numero': 'project_no', projektinro: 'project_no', numero: 'project_no',
  'projektin nimi': 'name', projekti: 'name', nimi: 'name', asiakas: 'customer_name', 'asiakkaan nimi': 'customer_name',
  asiakasnumero: 'customer_no', 'severa-asiakasnumero': 'customer_no', projektipäällikkö: 'project_manager', deadline: 'deadline', kehitys: 'development',
  tuontipolku: 'path', polku: 'path', tila: 'status', alkupäivä: 'started_on', aloituspäivä: 'started_on', päättymispäivä: 'ended_on', loppupäivä: 'ended_on',
  sopimusarvo: 'contract_value', arvo: 'contract_value', 'laskutuksen tila': 'billing_state', laskutus: 'billing_state',
};
export const ENRICH_FIELDS = ['status', 'started_on', 'ended_on', 'contract_value', 'billing_state'] as const;
export type EnrichField = typeof ENRICH_FIELDS[number];
export const FIELD_LABELS: Record<EnrichField, string> = { status: 'Tila', started_on: 'Alkoi', ended_on: 'Päättyi', contract_value: 'Sopimusarvo (alv 0 %)', billing_state: 'Laskutuksen tila' };
const EMPTY_RAW: ProjectRaw = { project_no: '', name: '', customer_name: '', customer_no: '', project_manager: '', deadline: '', development: '', path: '', status: '', started_on: '', ended_on: '', contract_value: '', billing_state: '' };

/** First row is the header. A file with status, date, value or billing columns can enrich; one with name and customer number can import projects. */
export function parseProjectTable(table: unknown[][]): { rows: ProjectFileRow[]; kinds: BatchKind[]; error: string | null } {
  const col: Partial<Record<keyof ProjectRaw, number>> = {};
  (table[0] ?? []).map(key).forEach((h, i) => { const f = HEADERS[h]; if (f && col[f] === undefined) col[f] = i; });
  if (col.project_no === undefined) return { rows: [], kinds: [], error: 'Tiedostosta puuttuu sarake Projektinumero. Ensimmäisellä rivillä pitää olla sarakeotsikot.' };
  const kinds: BatchKind[] = [];
  if (ENRICH_FIELDS.some(f => col[f] !== undefined)) kinds.push('project_enrichment');
  if (col.name !== undefined && col.customer_no !== undefined) kinds.push('projects');
  if (!kinds.length) return { rows: [], kinds, error: 'Projektien tuontiin tarvitaan sarakkeet Projektin nimi ja Asiakasnumero, täydennykseen vähintään yksi sarakkeista Tila, Alkupäivä, Päättymispäivä, Sopimusarvo tai Laskutuksen tila.' };
  const rows: ProjectFileRow[] = [];
  // Severa exports Kehitys as a formula over two helper columns; when the cell has no stored result, the same division is done here.
  const head = (table[0] ?? []).map(key); const dividend = head.indexOf('kehitys - dividend'); const divisor = head.indexOf('kehitys - divisor');
  const num = (v: unknown) => { const t = cleanText(v).replace(',', '.'); return t && Number.isFinite(Number(t)) ? Number(t) : null; };
  table.slice(1).forEach((line, i) => {
    const raw = { ...EMPTY_RAW };
    (Object.keys(col) as (keyof ProjectRaw)[]).forEach(f => { raw[f] = String(line?.[col[f] as number] ?? ''); });
    // A row without a project number and name is a totals or filler row, never a project.
    if (!cleanText(raw.project_no) && !cleanText(raw.name)) return;
    const dev = cleanText(raw.development);
    if (!dev || dev.startsWith('=')) { const a = num(line?.[dividend]), d = num(line?.[divisor]); raw.development = a != null && d ? String(Math.round((a / d) * 100) / 100) : ''; }
    rows.push({ rowNo: i + 2, raw });
  });
  if (!rows.length) return { rows, kinds, error: 'Tiedostossa ei ole yhtään projektiriviä.' };
  if (rows.length > 5000) return { rows: [], kinds, error: 'Tiedostossa on yli 5 000 riviä. Jaa se pienempiin osiin.' };
  return { rows, kinds, error: null };
}

/** Excel (first sheet) or CSV, read in the browser. Date cells become ISO days. */
export async function readProjectFile(file: File): Promise<{ fileName: string; hash: string; rows: ProjectFileRow[]; kinds: BatchKind[]; error: string | null }> {
  const bytes = await file.arrayBuffer(); const hash = await sha256Hex(bytes);
  let table: unknown[][] = [];
  if (/\.xlsx$/i.test(file.name)) {
    const { default: ExcelJS } = await import('exceljs');
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(bytes); const ws = wb.worksheets[0];
    if (ws) for (let r = 1; r <= ws.rowCount; r++) { const row = ws.getRow(r); const line: string[] = []; for (let c = 1; c <= ws.columnCount; c++) { const cell = row.getCell(c); line.push(cell.value instanceof Date ? cell.value.toISOString().slice(0, 10) : cell.text ?? ''); } table.push(line); }
  } else if (/\.(csv|txt)$/i.test(file.name)) table = parseCsv(new TextDecoder('utf-8').decode(bytes));
  else return { fileName: file.name, hash, rows: [], kinds: [], error: 'Valitse Excel-tiedosto (.xlsx) tai CSV-tiedosto.' };
  return { fileName: file.name, hash, ...parseProjectTable(table) };
}

export function parsePath(v: unknown): ImportPath | null {
  const t = key(v); if (!t) return null;
  if (/^[1-5]$/.test(t)) return PATH_ORDER[Number(t) - 1];
  return PATH_ORDER.find(p => p === t || key(PATH_LABELS[p]) === t) ?? null;
}
const pick = (labels: Record<string, string>, extra: Record<string, string>, v: unknown) => { const t = key(v); if (!t) return null; return Object.keys(labels).find(k => k === t || key(labels[k]) === t) ?? extra[t] ?? undefined; };
/** null = empty, undefined = a value that cannot be read. Nothing is guessed. */
export const parseStatus = (v: unknown) => pick(STATUS_LABELS, { aktiivinen: 'active', 'ei alkanut': 'upcoming', valmis: 'completed', suljettu: 'completed', peruutettu: 'cancelled' }, v);
export const parseBilling = (v: unknown) => pick(BILLING_LABELS, { 'ei laskutettu': 'not_billed', 'osittain': 'partly_billed' }, v);
export function parseDay(v: unknown): string | null | undefined {
  const t = cleanText(v); if (!t) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t) ?? (() => { const f = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t); return f ? [t, f[3], f[2].padStart(2, '0'), f[1].padStart(2, '0')] : null; })();
  if (!m) return undefined;
  const iso = `${m[1]}-${m[2]}-${m[3]}`; const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? undefined : iso;
}
export function parseMoney(v: unknown): string | null | undefined {
  const t = cleanText(v).replace(/€|eur/gi, '').replace(/\s/g, ''); if (!t) return null;
  const s = /,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  return /^\d+(\.\d+)?$/.test(s) ? String(Math.round(Number(s) * 100) / 100) : undefined;
}

/** A proposal only: change-security and coaching projects are often named after a private person. The admin decides on the row. */
export const guessPersonName = (name: unknown) => /muutosturva|uravalmennus|yksilövalmennus|henkilökohtainen/i.test(cleanText(name));
/** A project manager becomes the owner only for an exact, unique name match to a role-checked workspace user. */
export function matchManager(name: unknown, staff: Staff[]): string | null {
  const n = key(name); if (!n) return null;
  const hits = staff.filter(s => s.display_name && key(s.display_name) === n);
  return hits.length === 1 ? hits[0].user_id : null;
}

export type Group = 'valmiit' | 'asiakas_puuttuu' | 'sama_tyo' | 'avoimet' | 'sisaiset' | 'pohjat' | 'jo_tuotu' | 'ei_voi_tuoda';
export const GROUP_LABELS: Record<Group, string> = { valmiit: 'Valmiit', asiakas_puuttuu: 'Asiakas puuttuu', sama_tyo: 'Mahdollinen sama työ Työtilassa', avoimet: 'Avoimet koulutukset', sisaiset: 'Sisäiset', pohjat: 'Projektipohjat (ei tuoda)', jo_tuotu: 'Jo tuotu', ei_voi_tuoda: 'Ei voi tuoda' };
export type ProjectRowStatus = 'valmis' | 'tarkista' | 'estetty' | 'pohja' | 'ei_tuoda' | 'ohitettu' | 'tuotu';
/** lead: a workspace project id = link to it, 'eri' = a different piece of work, undefined = not decided yet. */
export type ProjectEdit = { path?: ImportPath; containsPersonName?: boolean; lead?: string; reopened?: boolean };
export type ProjectPreviewRow = {
  rowNo: number; raw: ProjectRaw; projectNo: string; name: string; customerNo: string; path: ImportPath; unit: ProjectUnit | null; org: ProjectOrg | null;
  status: ProjectRowStatus; groups: Group[]; containsPersonName: boolean; sameWork: WorkLead[]; leadId: string | null; ownerId: string | null;
  notes: string[]; edited: boolean; error: string | null; importedOrgId: string | null;
};
const NO_OK = /^[0-9A-Za-z-]{1,40}$/;
const DONE = ['luotu_projekti', 'taydennetty', 'jo_tuotu'];

/** One proposal per row. The customer comes only from a unit's Severa customer number; Deadline and Kehitys are carried as text and decide nothing. */
export function buildProjectPreview(rows: ProjectFileRow[], ctx: ProjectContext, edits: Record<number, ProjectEdit> = {}, stored: Record<number, StoredProjectRow> = {}): ProjectPreviewRow[] {
  const unitByNo = new Map(ctx.units.filter(u => u.source_system === 'Severa' && u.source_customer_no).map(u => [u.source_customer_no as string, u]));
  const orgById = new Map(ctx.orgs.map(o => [o.id, o]));
  const projectByNo = new Map(ctx.projects.map(p => [p.source_project_no, p]));
  const count = new Map<string, number>();
  rows.forEach(r => { const n = cleanText(r.raw.project_no); if (n) count.set(n, (count.get(n) ?? 0) + 1); });
  return rows.map(r => {
    const e = edits[r.rowNo] ?? {}; const st = stored[r.rowNo];
    const projectNo = cleanText(r.raw.project_no), name = cleanText(r.raw.name), customerNo = cleanText(r.raw.customer_no);
    const path = e.path ?? parsePath(r.raw.path) ?? TECHNICAL_CARDS[customerNo] ?? 'history';
    const customer = CUSTOMER_PATHS.includes(path);
    const unit = customer ? unitByNo.get(customerNo) ?? null : null;
    const org = unit ? orgById.get(unit.organization_id) ?? null : null;
    const existing = projectByNo.get(projectNo);
    const sameWork = unit ? ctx.leads.filter(l => l.organization_id === unit.organization_id && l.project_number != null && !l.mt_personal) : [];
    const leadId = e.lead && e.lead !== 'eri' && sameWork.some(l => l.id === e.lead) ? e.lead : null;
    const dup = (count.get(projectNo) ?? 0) > 1; const notes: string[] = []; const groups: Group[] = [];
    let status: ProjectRowStatus;
    if (existing || (st && DONE.includes(st.outcome ?? ''))) status = 'tuotu';
    else if (st?.outcome === 'ohitettu' && !e.reopened) status = 'ohitettu';
    else if (st?.outcome === 'ei_tuoda' && !e.reopened) status = 'ei_tuoda';
    else if (!NO_OK.test(projectNo) || !name || dup) status = 'estetty';
    else if (path === 'template') status = 'pohja';
    else if (customer && !unit) status = 'estetty';
    else if (sameWork.length && e.lead === undefined) status = 'tarkista';
    else status = 'valmis';

    if (status === 'tuotu') { groups.push('jo_tuotu'); notes.push('Tämä Severa-projektinumero on jo tuotu. Riviä ei tuoda uudelleen.'); }
    else {
      if (!projectNo) notes.push('Severa-projektinumero puuttuu.'); else if (!NO_OK.test(projectNo)) notes.push('Severa-projektinumerossa on merkkejä, joita ei voi tallentaa.');
      if (!name) notes.push('Projektin nimi puuttuu.');
      if (dup) notes.push(`Severa-projektinumero ${projectNo} on tiedostossa useammalla rivillä. Korjaa tiedosto tai ohita rivi.`);
      if (!NO_OK.test(projectNo) || !name || dup) groups.push('ei_voi_tuoda');
      if (path === 'template') { groups.push('pohjat'); notes.push('Tekninen projektipohja. Ei tuoda projektiksi; päätös ”ei tuoda” jää talteen tuontierään.'); }
      if (path === 'open_training') { groups.push('avoimet'); notes.push('Tuodaan historiariviksi ilman asiakasta. Tuotteita tai toteutusajankohtia ei luoda.'); }
      if (path === 'internal') { groups.push('sisaiset'); notes.push('Sisäinen projekti. Ei näy asiakkuushistoriassa eikä myyntiluvuissa.'); }
      if (customer && !unit) { groups.push('asiakas_puuttuu'); notes.push(customerNo ? `Severa-asiakasnumerolla ${customerNo} ei ole yksikköä Työtilassa. Tuo asiakas ensin välilehdeltä Asiakkaat. Asiakasta ei yhdistetä nimen perusteella.` : 'Severa-asiakasnumero puuttuu. Asiakasta ei yhdistetä nimen perusteella.'); }
      if (customer && unit) notes.push('Tila jää vahvistamatta. Deadline ja Kehitys tallentuvat vain Severan lähdetietoina, eikä niistä päätellä tilaa, arvoa tai laskutusta.');
      if (sameWork.length) { groups.push('sama_tyo'); notes.push(e.lead === undefined ? 'Asiakkaalla on jo projekti Työtilassa. Valitse, onko tämä sama työ vai eri työ. Kaksoiskappaletta tai uutta myyntityötä ei synny kummassakaan tapauksessa.' : leadId ? 'Liitetään valittuun Työtilan projektiin. Työtilan projektia ei muuteta.' : 'Merkitty eri työksi; ei liitetä Työtilan projektiin.'); }
      if (status === 'valmis') groups.push('valmiit');
    }
    return { rowNo: r.rowNo, raw: r.raw, projectNo, name, customerNo, path, unit, org, status, groups, containsPersonName: e.containsPersonName ?? guessPersonName(name), sameWork, leadId,
      ownerId: matchManager(r.raw.project_manager, ctx.staff), notes, edited: e.path !== undefined || e.containsPersonName !== undefined || e.lead !== undefined,
      error: st?.outcome === 'virhe' ? st.error : null, importedOrgId: existing?.organization_id ?? (st && DONE.includes(st.outcome ?? '') ? st.organization_id : null) };
  });
}

export type ProjectDecision = { row_no: number; decision: 'hyvaksy' | 'muuta' | 'ohita' | 'ei_tuoda'; path?: ProjectPath; contains_person_name?: boolean; lead_id?: string | null; owner_id?: string | null; fields?: EnrichField[]; overwrite?: EnrichField[] };
/** Only a ready row can be approved; a template can only be recorded as "not imported". */
export function toProjectDecision(p: ProjectPreviewRow): ProjectDecision | null {
  if (p.status === 'pohja') return { row_no: p.rowNo, decision: 'ei_tuoda' };
  if (p.status !== 'valmis' || p.path === 'template') return null;
  return { row_no: p.rowNo, decision: p.edited ? 'muuta' : 'hyvaksy', path: p.path, contains_person_name: p.containsPersonName, lead_id: p.leadId, owner_id: p.ownerId };
}
export function projectSummary(rows: ProjectPreviewRow[]) {
  const ready = rows.filter(r => r.status === 'valmis');
  return { rows: ready.length, customer: ready.filter(r => r.unit).length, open: ready.filter(r => r.path === 'open_training').length, internal: ready.filter(r => r.path === 'internal').length, linked: ready.filter(r => r.leadId).length, personNames: ready.filter(r => r.containsPersonName).length };
}
export const groupCounts = (rows: ProjectPreviewRow[]) => Object.fromEntries((Object.keys(GROUP_LABELS) as Group[]).map(g => [g, rows.filter(r => r.groups.includes(g)).length])) as Record<Group, number>;

// --- Enrichment: a later Severa export fills status, dates, value and billing. Matching is by Severa project number only. ---
export type DiffState = 'tayttyy' | 'muuttuu' | 'sama' | 'suojattu' | 'tyhja' | 'virhe';
export type Diff = { field: EnrichField; current: string | null; next: string | null; state: DiffState };
export type EnrichEdit = { overwrite?: EnrichField[]; reopened?: boolean };
export type EnrichRowStatus = 'valmis' | 'estetty' | 'ei_muutoksia' | 'ohitettu' | 'tuotu';
export type EnrichPreviewRow = { rowNo: number; raw: ProjectRaw; projectNo: string; project: LegacyProject | null; status: EnrichRowStatus; diffs: Diff[]; fields: EnrichField[]; overwrite: EnrichField[]; values: Partial<Record<EnrichField, string>>; notes: string[]; error: string | null };
const PARSERS: Record<EnrichField, (v: unknown) => string | null | undefined> = { status: parseStatus, started_on: parseDay, ended_on: parseDay, contract_value: parseMoney, billing_state: parseBilling };
export const fieldText = (f: EnrichField, v: string | null) => v == null ? '–' : f === 'status' ? STATUS_LABELS[v] ?? v : f === 'billing_state' ? BILLING_LABELS[v] ?? v : f === 'contract_value' ? `${Number(v).toLocaleString('fi-FI', { minimumFractionDigits: 2 })} €` : v.split('-').reverse().map(Number).join('.');
const current = (p: LegacyProject, f: EnrichField) => p[f] == null ? null : f === 'contract_value' ? String(Number(p[f])) : String(p[f]);
export const manuallyVerified = (p: Pick<LegacyProject, 'verified'>, f: string) => (p.verified as Record<string, { source?: string }> | null)?.[f]?.source === 'manual';

/** Row by row: current value → file value. An empty file cell never clears anything; a hand-confirmed value is replaced only by the admin's explicit choice. */
export function buildEnrichPreview(rows: ProjectFileRow[], ctx: Pick<ProjectContext, 'projects'>, edits: Record<number, EnrichEdit> = {}, stored: Record<number, StoredProjectRow> = {}): EnrichPreviewRow[] {
  const byNo = new Map(ctx.projects.map(p => [p.source_project_no, p]));
  const count = new Map<string, number>();
  rows.forEach(r => { const n = cleanText(r.raw.project_no); if (n) count.set(n, (count.get(n) ?? 0) + 1); });
  return rows.map(r => {
    const e = edits[r.rowNo] ?? {}; const st = stored[r.rowNo];
    const projectNo = cleanText(r.raw.project_no); const project = byNo.get(projectNo) ?? null; const notes: string[] = [];
    const values: Partial<Record<EnrichField, string>> = {};
    const done = !!st && DONE.includes(st.outcome ?? '');
    const diffs: Diff[] = ENRICH_FIELDS.map(field => {
      const next = PARSERS[field](r.raw[field]);
      if (next === undefined) { notes.push(`${FIELD_LABELS[field]}: arvoa ”${cleanText(r.raw[field])}” ei voitu tulkita.`); return { field, current: project ? current(project, field) : null, next: cleanText(r.raw[field]), state: 'virhe' as const }; }
      if (next !== null) values[field] = next;
      const cur = project ? current(project, field) : null;
      const state: DiffState = next === null ? 'tyhja' : cur === null ? 'tayttyy' : cur === next ? 'sama' : project && manuallyVerified(project, field) ? 'suojattu' : 'muuttuu';
      return { field, current: cur, next, state };
    });
    const overwrite = (e.overwrite ?? []).filter(f => diffs.some(d => d.field === f && d.state === 'suojattu'));
    const fields = diffs.filter(d => d.state === 'tayttyy' || d.state === 'muuttuu' || (d.state === 'suojattu' && overwrite.includes(d.field))).map(d => d.field);
    const fileCustomer = cleanText(r.raw.customer_no); const knownCustomer = cleanText((project?.source_raw as Record<string, unknown> | null)?.customer_no);
    let status: EnrichRowStatus;
    if (done) status = 'tuotu';
    else if (st?.outcome === 'ohitettu' && !e.reopened) status = 'ohitettu';
    else if (!project) { status = 'estetty'; notes.push(`Severa-projektinumeroa ${projectNo || '(tyhjä)'} ei ole tuotu Työtilaan. Riviä ei täydennetä eikä uutta projektia luoda. Projektia ei haeta nimellä.`); }
    else if ((count.get(projectNo) ?? 0) > 1) { status = 'estetty'; notes.push(`Severa-projektinumero ${projectNo} on tiedostossa useammalla rivillä.`); }
    else if (fileCustomer && fileCustomer !== knownCustomer) { status = 'estetty'; notes.push(`Severa-asiakasnumero on muuttunut (${knownCustomer || 'tyhjä'} → ${fileCustomer}). Rivi pysäytetään, kunnes asiakasyhteys on tarkistettu.`); }
    else if (diffs.some(d => d.state === 'virhe')) status = 'estetty';
    else if (!fields.length) status = 'ei_muutoksia';
    else status = 'valmis';
    if (project && status !== 'tuotu' && diffs.some(d => d.state === 'suojattu' && !overwrite.includes(d.field))) notes.push('Käsin vahvistettua arvoa ei korvata, ellet valitse sitä erikseen tällä rivillä.');
    return { rowNo: r.rowNo, raw: r.raw, projectNo, project, status, diffs, fields, overwrite, values, notes, error: st?.outcome === 'virhe' ? st.error : null };
  });
}
export const toEnrichDecision = (p: EnrichPreviewRow): ProjectDecision | null => p.status === 'valmis' ? { row_no: p.rowNo, decision: p.overwrite.length ? 'muuta' : 'hyvaksy', fields: p.fields, overwrite: p.overwrite } : null;

const MESSAGES: Record<string, string> = {
  IMPORT_PROJECT_NO_REQUIRED: 'Severa-projektinumero puuttuu tai siinä on merkkejä, joita ei voi tallentaa.', IMPORT_PROJECT_PATH_INVALID: 'Tuontipolku puuttuu.',
  IMPORT_PROJECT_NAME_REQUIRED: 'Projektin nimi puuttuu tai on liian pitkä.', IMPORT_PROJECT_CUSTOMER_MISSING: 'Severa-asiakasnumerolla ei ole yksikköä Työtilassa. Tuo asiakas ensin.',
  IMPORT_PROJECT_UNKNOWN: 'Severa-projektinumeroa ei ole tuotu Työtilaan.', IMPORT_PROJECT_CUSTOMER_CHANGED: 'Severa-asiakasnumero on muuttunut. Rivi pysäytettiin.',
  IMPORT_VERIFIED_PROTECTED: 'Käsin vahvistettua arvoa ei korvattu. Valitse korvaus rivillä.', IMPORT_NO_FIELDS: 'Rivillä ei ole täydennettäviä tietoja.', IMPORT_FIELD_EMPTY: 'Täydennettävä arvo puuttuu.',
  IMPORT_FILE_KIND_MISMATCH: 'Tämä tiedosto on jo käytetty toisenlaiseen tuontiin. Samaa tiedostoa ei voi käyttää kahteen tarkoitukseen.', IMPORT_BATCH_KIND: 'Tuontierän laji ei vastaa toimintoa.',
  IMPORT_BATCH_SIZE: 'Hyväksy enintään 100 riviä kerralla.', IMPORT_FILE_INVALID: 'Tiedostoa ei voitu tunnistaa.', IMPORT_ROWS_INVALID: 'Tiedoston rivejä ei voitu tallentaa tuontierään.',
  LEGACY_LEAD_MISMATCH: 'Työtilan projekti ei kuulu samalle asiakkaalle.', LEGACY_PROJECT_CUSTOMER_REQUIRED: 'Asiakasprojektilla on oltava asiakkaan yksikkö.', LEGACY_PROJECT_SOURCE_LOCKED: 'Severa-projektinumeroa ei voi muuttaa.',
  LEGACY_PROJECT_DATES: 'Päättymispäivä ei voi olla ennen alkamispäivää.', LEGACY_PROJECT_FIELD_INVALID: 'Jokin arvo ei kelpaa.', LEGACY_PROJECT_NOT_FOUND: 'Severa-projektia ei löytynyt.',
  INVALID_ACCOUNT_OWNER: 'Projektipäälliköllä on oltava Työtilan käyttöoikeus.', 'Ei käyttöoikeutta': 'Sinulla ei ole oikeutta tähän toimintoon.',
};
export function projectErrorText(e: unknown): string {
  const m = typeof e === 'string' ? e : (e as { message?: string })?.message ?? '';
  const hit = Object.keys(MESSAGES).find(k => m.includes(k));
  return hit ? MESSAGES[hit] : 'Tallennus ei onnistunut. Yritä uudelleen.';
}

// --- Customer card: Severa history ---
export const projectStateLabel = (p: Pick<LegacyProject, 'status'>) => p.status ? STATUS_LABELS[p.status] ?? p.status : 'Tila vahvistamatta';
export const sourceText = (p: Pick<LegacyProject, 'source_raw'>, k: string) => cleanText((p.source_raw as Record<string, unknown> | null)?.[k]) || '–';
export function sortProjects<T extends Pick<LegacyProject, 'source_project_no'>>(list: T[]): T[] { return [...list].sort((a, b) => b.source_project_no.localeCompare(a.source_project_no, 'fi', { numeric: true })); }
export type VerifyForm = { status: string; startedOn: string; endedOn: string; contractValue: string; billingState: string; path: string };
/** Client-side gaps of the confirmation form; the server repeats every check. */
export function verifyGaps(f: VerifyForm): string[] {
  const out: string[] = [];
  if (f.contractValue.trim() && parseMoney(f.contractValue) === undefined) out.push('Sopimusarvo ei ole luku.');
  if (f.startedOn && f.endedOn && f.endedOn < f.startedOn) out.push('Päättymispäivä ei voi olla ennen alkamispäivää.');
  return out;
}
export async function verifyProject(id: string, f: VerifyForm) {
  const { error } = await db.rpc('crm_legacy_project_verify', { p_project_id: id, p_status: f.status || null, p_started_on: f.startedOn || null, p_ended_on: f.endedOn || null, p_contract_value: f.contractValue.trim() ? Number(parseMoney(f.contractValue)) : null, p_billing_state: f.billingState || null, p_path: f.path || null });
  if (error) throw error;
}
export async function linkProjectLead(id: string, leadId: string | null) { const { error } = await db.rpc('crm_legacy_project_link_lead', { p_project_id: id, p_lead_id: leadId }); if (error) throw error; }

// --- Import commands (admin only on the server) ---
export async function findProjectBatch(hash: string): Promise<{ id: string; batch_kind: string } | null> {
  const { data, error } = await db.from('crm_import_batches').select('id,batch_kind').eq('source_system', 'Severa').eq('file_hash', hash).maybeSingle();
  if (error) throw error; return data ?? null;
}
export async function loadProjectBatchRows(batchId: string): Promise<Record<number, StoredProjectRow>> {
  const out: Record<number, StoredProjectRow> = {};
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('crm_import_rows').select('row_no,outcome,error,organization_id,legacy_project_id').eq('batch_id', batchId).order('row_no').range(from, from + 999);
    if (error) throw error;
    (data ?? []).forEach((r: StoredProjectRow) => { out[r.row_no] = r; });
    if (!data?.length) break;
  }
  return out;
}
/** Stores every original row and proposal on the first decision; the same file returns the same batch. */
export async function stageProjectBatch(fileName: string, hash: string, kind: BatchKind, rows: { row_no: number; raw: ProjectRaw; proposal: Record<string, unknown> }[]): Promise<string> {
  const { data, error } = await db.rpc('crm_project_import_stage', { p_file_name: fileName.slice(0, 200), p_file_hash: hash, p_batch_kind: kind, p_rows: rows });
  if (error) throw error; return data.batch_id as string;
}
export type ProjectApplyResult = { results: StoredProjectRow[]; created_projects: number; updated_projects: number };
export async function applyProjectDecisions(batchId: string, decisions: ProjectDecision[]): Promise<ProjectApplyResult> {
  const total: ProjectApplyResult = { results: [], created_projects: 0, updated_projects: 0 };
  for (let i = 0; i < decisions.length; i += 100) {
    const { data, error } = await db.rpc('crm_project_import_apply', { p_batch_id: batchId, p_decisions: decisions.slice(i, i + 100) });
    if (error) throw error;
    total.results.push(...data.results); total.created_projects += data.created_projects; total.updated_projects += data.updated_projects;
  }
  return total;
}
