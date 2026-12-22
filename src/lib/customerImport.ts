import { DEFAULT_ACCOUNT_OWNER_ID, DEFAULT_ACCOUNT_OWNER_NAME } from './customerActions';
import { supabase } from '@/integrations/supabase/client';
import { normalizeBusinessId } from './customerLink';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** Rules of the Severa customer import: nothing here writes; every write goes through the admin-only crm_import_* commands. */
export const IMPORT_SOURCE = 'Severa';
export const IMPORT_CHUNK = 25;

export type RawRow = { name: string; customer_no: string; street: string; postal_code: string; city: string; business_id: string; owner: string; open_projects: string };
export type ImportRow = { rowNo: number; raw: RawRow };
export type Staff = { user_id: string; display_name: string | null; email: string };
export type ExistingOrg = { id: string; name: string; business_id: string | null; owner_id: string | null };
export type ExistingUnit = { id: string; organization_id: string; source_system: string | null; source_customer_no: string | null };
export type StoredRow = { row_no: number; outcome: string | null; error: string | null; organization_id: string | null; unit_id?: string | null };
/** The admin's change to one proposal. ownerId: undefined = keep the proposal, null = no owner. */
export type Edit = { businessId?: string; organizationId?: string; orgName?: string; unitName?: string; ownerId?: string | null; confirmNormalized?: boolean; reopened?: boolean };
export type ImportContext = { orgs: ExistingOrg[]; units: ExistingUnit[]; staff: Staff[] };

/** Severa names carry zero-width characters, non-breaking spaces and doubled spaces. */
export function cleanText(v: unknown): string {
  return String(v ?? '').replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, '').replace(/[\u00A0\s]+/g, ' ').trim();
}
const key = (v: string) => cleanText(v).toLocaleLowerCase('fi');

export type BidCheck = { status: 'ok' | 'normalisoitava' | 'virheellinen' | 'puuttuu'; value: string | null; note: string };
/** Only the exact form 1234567-8 with a valid check digit is accepted as such; any other form is a visible proposal, never a silent fix. */
export function checkBusinessId(raw: unknown): BidCheck {
  const t = cleanText(raw);
  if (!t) return { status: 'puuttuu', value: null, note: 'Y-tunnus puuttuu' };
  if (/^\d{7}-\d$/.test(t)) return normalizeBusinessId(t) ? { status: 'ok', value: t, note: '' } : { status: 'virheellinen', value: null, note: 'Y-tunnuksen tarkistusnumero ei täsmää' };
  let s = t.replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s/g, '').replace(/^FI/i, '');
  if (/^\d{8}$/.test(s)) s = `${s.slice(0, 7)}-${s[7]}`;
  else if (/^0\d{7}-?\d$/.test(s)) s = `${s.slice(1, 8)}-${s.slice(-1)}`;
  const fixed = /^\d{7}-\d$/.test(s) ? normalizeBusinessId(s) : null;
  if (fixed) return { status: 'normalisoitava', value: fixed, note: `Y-tunnus ”${t}” on eri muodossa. Ehdotus: ${fixed}` };
  // A missing check digit can always be computed, so it proves nothing: shown as a hint, never as a proposal.
  if (/^\d{7}$/.test(s)) { const hint = [...'0123456789'].map(d => normalizeBusinessId(`${s}-${d}`)).find(Boolean); return { status: 'virheellinen', value: null, note: hint ? `Y-tunnuksesta ”${t}” puuttuu tarkistusnumero. Jos numerot ovat oikein, tunnus olisi ${hint}. Varmista se ja kirjaa kohdasta Muuta.` : `Y-tunnus ”${t}” on liian lyhyt` }; }
  const digits = s.replace(/\D/g, '').length;
  return { status: 'virheellinen', value: null, note: digits < 8 ? `Y-tunnus ”${t}” on liian lyhyt` : digits > 8 ? `Y-tunnus ”${t}” on liian pitkä` : `Y-tunnuksen ”${t}” muoto tai tarkistusnumero ei kelpaa` };
}

const HEADERS: Record<string, keyof RawRow> = { 'asiakkaan nimi': 'name', asiakasnumero: 'customer_no', osoite: 'street', postinumero: 'postal_code', kotipaikka: 'city', 'y-tunnus': 'business_id', asiakasvastaava: 'owner', 'avoimet projektit': 'open_projects' };
const REQUIRED: [keyof RawRow, string][] = [['name', 'Asiakkaan nimi'], ['customer_no', 'Asiakasnumero'], ['business_id', 'Y-tunnus']];
/** First row is the header. Original cell values are kept as they are; cleaning happens in the proposal. */
export function parseTable(table: unknown[][]): { rows: ImportRow[]; error: string | null } {
  const head = (table[0] ?? []).map(key);
  const col: Partial<Record<keyof RawRow, number>> = {};
  head.forEach((h, i) => { const f = HEADERS[h]; if (f && col[f] === undefined) col[f] = i; });
  const missing = REQUIRED.filter(([f]) => col[f] === undefined).map(([, label]) => label);
  if (missing.length) return { rows: [], error: `Tiedostosta puuttuu sarake: ${missing.join(', ')}. Ensimmäisellä rivillä pitää olla Severan viennin otsikot.` };
  const rows: ImportRow[] = [];
  table.slice(1).forEach((line, i) => {
    const get = (f: keyof RawRow) => col[f] === undefined ? '' : String(line?.[col[f] as number] ?? '');
    const raw: RawRow = { name: get('name'), customer_no: get('customer_no'), street: get('street'), postal_code: get('postal_code'), city: get('city'), business_id: get('business_id'), owner: get('owner'), open_projects: get('open_projects') };
    if (Object.values(raw).some(v => cleanText(v))) rows.push({ rowNo: i + 2, raw });
  });
  if (!rows.length) return { rows, error: 'Tiedostossa ei ole yhtään asiakasriviä.' };
  if (rows.length > 5000) return { rows: [], error: 'Tiedostossa on yli 5 000 riviä. Jaa se pienempiin osiin.' };
  return { rows, error: null };
}

export function parseCsv(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, '');
  const first = t.split(/\r?\n/, 1)[0] ?? '';
  const d = [';', '\t', ','].map(c => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const out: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === '') q = true;
    else if (c === d) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); out.push(row); }
  return out;
}

export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Excel (first sheet) or CSV; the file is read in the browser and sent nowhere at this point. */
export async function readImportFile(file: File): Promise<{ fileName: string; hash: string; rows: ImportRow[]; error: string | null }> {
  const bytes = await file.arrayBuffer();
  const hash = await sha256Hex(bytes);
  let table: unknown[][];
  if (/\.xlsx$/i.test(file.name)) {
    const { default: ExcelJS } = await import('exceljs');
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(bytes);
    const ws = wb.worksheets[0]; table = [];
    if (ws) for (let r = 1; r <= ws.rowCount; r++) { const row = ws.getRow(r); const line: string[] = []; for (let c = 1; c <= ws.columnCount; c++) line.push(row.getCell(c).text ?? ''); table.push(line); }
  } else if (/\.(csv|txt)$/i.test(file.name)) table = parseCsv(new TextDecoder('utf-8').decode(bytes));
  else return { fileName: file.name, hash, rows: [], error: 'Valitse Excel-tiedosto (.xlsx) tai CSV-tiedosto.' };
  return { fileName: file.name, hash, ...parseTable(table) };
}

/** The owner's decision: customers of these former Severa owners go to the named workspace user. Keys are lower-case names. */
export const OWNER_REPLACEMENTS: Record<string, string> = { 'heidi leskinen': 'Heikki Kallunki', 'teemu pohjonen': 'Heikki Kallunki' };
export type OwnerMatch = { id: string | null; status: 'tyhja' | 'loytyi' | 'ei_kayttajaa' | 'moniselitteinen'; replacedBy?: string };
/** An owner is set only when the name equals exactly one role-checked workspace user's name. */
export function matchOwner(name: unknown, staff: Staff[]): OwnerMatch {
  const n = key(String(name ?? ''));
  if (!n) return { id: null, status: 'tyhja' };
  const to = OWNER_REPLACEMENTS[n];
  const wanted = to ? key(to) : n;
  const hits = staff.filter(s => s.display_name && key(s.display_name) === wanted);
  if (hits.length !== 1) return { id: null, status: hits.length ? 'moniselitteinen' : 'ei_kayttajaa' };
  return to ? { id: hits[0].user_id, status: 'loytyi', replacedBy: to } : { id: hits[0].user_id, status: 'loytyi' };
}

/** Severa's own technical cards are never customers. */
export const isInternalCard = (name: unknown) => { const n = key(String(name ?? '')); return /^keuda\b/.test(n) && /(avoimet koulutukset|projektipohja)/.test(n); };

export type Flag = 'uusi_asiakas' | 'olemassa_oleva' | 'monta_korttia' | 'ytunnus' | 'paallekkaisyys' | 'sisainen' | 'vastaava_puuttuu' | 'epaselva' | 'ei_voi_tuoda' | 'jo_tuotu';
export const FLAG_LABELS: Record<Flag, string> = {
  uusi_asiakas: 'Uudet perustettavat asiakkaat', olemassa_oleva: 'Olemassa oleviin asiakkaisiin lisättävät', monta_korttia: 'Saman Y-tunnuksen useat kortit',
  ytunnus: 'Tarkistettavat Y-tunnukset', paallekkaisyys: 'Mahdolliset päällekkäisyydet', sisainen: 'Sisäiset ja tekniset kortit',
  vastaava_puuttuu: 'Vastaava ilman Työtilan käyttäjää', epaselva: 'Epäselvät', ei_voi_tuoda: 'Ei voi tuoda turvallisesti', jo_tuotu: 'Jo tuotu',
};
export type RowStatus = 'valmis' | 'tarkista' | 'estetty' | 'sisainen' | 'ohitettu' | 'tuotu';
export type PreviewRow = {
  rowNo: number; raw: RawRow; name: string; customerNo: string; bid: BidCheck; businessId: string | null;
  status: RowStatus; action: 'uusi_asiakas' | 'lisaa_yksikko' | null; flags: Flag[]; notes: string[];
  targetOrg: ExistingOrg | null; explicitTarget: boolean; orgName: string; orgOwnerId: string | null; unitName: string;
  owner: OwnerMatch; ownerId: string | null; edited: boolean; error: string | null; importedOrgId: string | null;
};

const DONE = ['luotu_asiakas', 'lisatty_yksikko', 'jo_tuotu'];
const EDIT_FIELDS: (keyof Edit)[] = ['businessId', 'organizationId', 'orgName', 'unitName', 'ownerId'];

/** One proposal per row from the file, the current register and the admin's edits. Deterministic: the same input gives the same preview. */
export function buildPreview(rows: ImportRow[], ctx: ImportContext, edits: Record<number, Edit> = {}, stored: Record<number, StoredRow> = {}): PreviewRow[] {
  const orgByBid = new Map(ctx.orgs.filter(o => o.business_id).map(o => [o.business_id as string, o]));
  const orgById = new Map(ctx.orgs.map(o => [o.id, o]));
  const unitByNo = new Map(ctx.units.filter(u => u.source_system === IMPORT_SOURCE && u.source_customer_no).map(u => [u.source_customer_no as string, u]));
  const noCount = new Map<string, number>();
  rows.forEach(r => { const n = cleanText(r.raw.customer_no); if (n) noCount.set(n, (noCount.get(n) ?? 0) + 1); });
  const base = rows.map(r => {
    const e = edits[r.rowNo] ?? {};
    const bid = e.businessId !== undefined ? checkBusinessId(e.businessId) : checkBusinessId(r.raw.business_id);
    // An edited business ID is the admin's own entry, so its normalised form needs no second confirmation.
    const businessId = bid.status === 'ok' || (bid.status === 'normalisoitava' && (e.confirmNormalized || e.businessId !== undefined)) ? bid.value : null;
    const owner = matchOwner(r.raw.owner, ctx.staff);
    return { r, e, bid, businessId, groupBid: bid.value, owner, name: cleanText(r.raw.name), customerNo: cleanText(r.raw.customer_no), ownerId: e.ownerId !== undefined ? e.ownerId : owner.id };
  });
  const groups = new Map<string, typeof base>();
  base.forEach(b => { if (b.groupBid && !isInternalCard(b.name)) groups.set(b.groupBid, [...(groups.get(b.groupBid) ?? []), b]); });
  const bidsByName = new Map<string, Set<string>>();
  const addName = (name: string, bid: string | null) => { if (name && bid) bidsByName.set(key(name), new Set([...(bidsByName.get(key(name)) ?? []), bid])); };
  base.forEach(b => addName(b.name, b.groupBid)); ctx.orgs.forEach(o => addName(o.name, o.business_id));

  return base.map(b => {
    const { r, e } = b; const st = stored[r.rowNo];
    const group = b.groupBid ? groups.get(b.groupBid) ?? [b] : [b];
    const explicit = e.organizationId ? orgById.get(e.organizationId) ?? null : null;
    const targetOrg = explicit ?? (b.businessId ? orgByBid.get(b.businessId) ?? null : null);
    const existingUnit = b.customerNo ? unitByNo.get(b.customerNo) : undefined;
    const internal = isInternalCard(b.name);
    const dupNo = b.customerNo ? (noCount.get(b.customerNo) ?? 0) > 1 : false;
    const flags: Flag[] = []; const notes: string[] = [];
    const proposedOrg = explicit ?? (b.groupBid ? orgByBid.get(b.groupBid) ?? null : null);
    let status: RowStatus;
    if (existingUnit || (st && DONE.includes(st.outcome ?? ''))) status = 'tuotu';
    else if (st?.outcome === 'ohitettu' && !e.reopened) status = 'ohitettu';
    else if (internal) status = 'sisainen';
    else if (!b.name || !b.customerNo || !/^[0-9A-Za-z-]{1,40}$/.test(b.customerNo) || dupNo || (!explicit && !b.businessId && b.bid.status !== 'normalisoitava')) status = 'estetty';
    else if (!explicit && !b.businessId) status = 'tarkista';
    else status = 'valmis';

    if (status === 'tuotu') { flags.push('jo_tuotu'); notes.push('Tämä Severa-numero on jo tuotu. Riviä ei tuoda uudelleen.'); }
    if (internal) { flags.push('sisainen'); notes.push('Severan sisäinen tai tekninen kortti. Ei tuoda asiakkaaksi.'); }
    if (status !== 'tuotu' && !internal) {
      if (proposedOrg) flags.push('olemassa_oleva'); else if (b.groupBid) flags.push('uusi_asiakas');
      if (group.length > 1) { flags.push('monta_korttia'); notes.push(`Samalla Y-tunnuksella on ${group.length} korttia. Jokainen tallentuu saman asiakkaan omana yksikkönään.`); }
      if (!explicit && b.bid.status !== 'ok') { flags.push('ytunnus'); if (b.bid.note) notes.push(b.bid.note); }
      if (!explicit && (b.bid.status === 'virheellinen' || b.bid.status === 'puuttuu')) { flags.push('epaselva'); notes.push('Epäselvä: Y-tunnusta ei voitu varmistaa. Rivi odottaa tässä ryhmässä, kunnes kirjaat Y-tunnuksen tai valitset kohdeasiakkaan kohdasta Muuta.'); }
      if (b.owner.replacedBy && e.ownerId === undefined) notes.push(`Severan vastaava ”${cleanText(r.raw.owner)}” korvataan: ${b.owner.replacedBy}.`);
      if (!b.customerNo) notes.push('Severa-asiakasnumero puuttuu.');
      else if (!/^[0-9A-Za-z-]{1,40}$/.test(b.customerNo)) notes.push('Severa-asiakasnumerossa on merkkejä, joita ei voi tallentaa.');
      if (!b.name) notes.push('Asiakkaan nimi puuttuu.');
      if (dupNo) { flags.push('paallekkaisyys'); notes.push(`Severa-numero ${b.customerNo} on tiedostossa useammalla rivillä. Korjaa tiedosto tai ohita rivi.`); }
      if ((bidsByName.get(key(b.name))?.size ?? 0) > 1) { flags.push('paallekkaisyys'); notes.push('Sama nimi esiintyy eri Y-tunnuksella. Varmista, että kyse on eri yrityksistä.'); }
      if (b.owner.status === 'ei_kayttajaa' || b.owner.status === 'moniselitteinen') { flags.push('vastaava_puuttuu'); if (e.ownerId === undefined) notes.push(`Asiakasvastaavalle ”${cleanText(r.raw.owner)}” ${b.owner.status === 'moniselitteinen' ? 'löytyy useita Työtilan käyttäjiä' : 'ei löydy Työtilan käyttäjää'}. Yksikön vastaava jää tyhjäksi; asiakkaan puuttuvaksi asiakkuusvastaavaksi asetetaan Heikki Kallunki.`); }
      if (targetOrg) notes.push(targetOrg.owner_id && b.ownerId && targetOrg.owner_id !== b.ownerId ? 'Severan vastaava on eri kuin asiakkaan nykyinen vastaava. Asiakkaan vastaavaa ei muuteta; yksikkö saa oman vastaavansa.' : 'Asiakas on jo Työtilassa. Sen nimeä, Y-tunnusta tai vastaavaa ei muuteta.');
      if (status === 'estetty') flags.push('ei_voi_tuoda');
    }
    const owners = group.map(g => g.ownerId);
    const orgOwnerId = owners.every(o => o && o === owners[0]) ? owners[0] : DEFAULT_ACCOUNT_OWNER_ID;
    if (!targetOrg && orgOwnerId === DEFAULT_ACCOUNT_OWNER_ID && group.length === 1 && !b.ownerId) notes.push(`Asiakkaan oletusvastaavaksi asetetaan ${DEFAULT_ACCOUNT_OWNER_NAME}.`);
    const shortest = [...group].sort((a, c) => a.name.length - c.name.length || a.r.rowNo - c.r.rowNo)[0]?.name ?? b.name;
    const orgName = cleanText(e.orgName ?? group.find(g => g.e.orgName)?.e.orgName ?? shortest);
    if (!targetOrg && status !== 'tuotu' && !internal && group.length > 1) {
      notes.push(`Uuden asiakkaan nimeksi ehdotetaan ”${orgName}”. Tarkista nimi.`);
      if (orgOwnerId === DEFAULT_ACCOUNT_OWNER_ID && !owners.every(o => o && o === owners[0])) notes.push(`Asiakkaan oletusvastaavaksi asetetaan ${DEFAULT_ACCOUNT_OWNER_NAME}. Yksiköiden omat vastaavat säilyvät.`);
    }
    return {
      rowNo: r.rowNo, raw: r.raw, name: b.name, customerNo: b.customerNo, bid: b.bid, businessId: b.businessId,
      status, action: status === 'tuotu' || internal ? null : targetOrg || proposedOrg ? 'lisaa_yksikko' : 'uusi_asiakas', flags: [...new Set(flags)], notes,
      targetOrg: targetOrg ?? proposedOrg, explicitTarget: !!explicit, orgName, orgOwnerId, unitName: cleanText(e.unitName ?? b.name),
      owner: b.owner, ownerId: b.ownerId, edited: EDIT_FIELDS.some(f => e[f] !== undefined), error: st?.outcome === 'virhe' ? st.error : null,
      importedOrgId: existingUnit?.organization_id ?? (st && DONE.includes(st.outcome ?? '') ? st.organization_id : null),
    };
  });
}

export type Decision = { row_no: number; decision: 'hyvaksy' | 'muuta' | 'ohita'; business_id?: string | null; organization_id?: string | null; org_name?: string; unit_name?: string; owner_id?: string | null; org_owner_id?: string | null; with_address?: boolean };
/** Only a row that is ready can be approved. An explicitly chosen customer is sent by id, otherwise the business ID decides. */
export function toDecision(p: PreviewRow, withAddress: boolean): Decision | null {
  if (p.status !== 'valmis') return null;
  return { row_no: p.rowNo, decision: p.edited ? 'muuta' : 'hyvaksy', business_id: p.explicitTarget ? null : p.businessId, organization_id: p.explicitTarget ? p.targetOrg?.id ?? null : null,
    org_name: p.orgName, unit_name: p.unitName, owner_id: p.ownerId, org_owner_id: p.orgOwnerId, with_address: withAddress };
}

/** What approving these rows creates: one customer per new business ID, one unit per row. */
export function importSummary(rows: PreviewRow[]) {
  const ready = rows.filter(r => r.status === 'valmis');
  const fresh = new Set(ready.filter(r => !r.targetOrg).map(r => r.businessId));
  const existing = new Set(ready.filter(r => r.targetOrg).map(r => r.targetOrg?.id));
  return { rows: ready.length, newCustomers: fresh.size, units: ready.length, existingCustomers: existing.size };
}

export const flagCounts = (rows: PreviewRow[]) => Object.fromEntries((Object.keys(FLAG_LABELS) as Flag[]).map(f => [f, rows.filter(r => r.flags.includes(f)).length])) as Record<Flag, number>;

const MESSAGES: Record<string, string> = {
  IMPORT_CUSTOMER_NO_REQUIRED: 'Severa-asiakasnumero puuttuu tai siinä on merkkejä, joita ei voi tallentaa.',
  IMPORT_UNIT_NAME_REQUIRED: 'Yksikön nimi puuttuu tai on liian pitkä.',
  INVALID_BUSINESS_ID: 'Y-tunnus ei ole kelvollinen.', ORGANIZATION_NAME_REQUIRED: 'Asiakkaan nimi puuttuu tai on liian pitkä.',
  ORGANIZATION_NOT_FOUND: 'Kohdeasiakasta ei löytynyt.', INVALID_ACCOUNT_OWNER: 'Vastaavalla on oltava Työtilan myynnin käyttöoikeus.',
  IMPORT_BATCH_SIZE: 'Hyväksy enintään 100 riviä kerralla.', IMPORT_FILE_INVALID: 'Tiedostoa ei voitu tunnistaa.', IMPORT_ROWS_INVALID: 'Tiedoston rivejä ei voitu tallentaa tuontierään.',
  UNIT_NAME_REQUIRED: 'Yksikön nimi puuttuu tai on liian pitkä.', UNIT_SOURCE_INVALID: 'Severa-numerossa saa olla vain numeroita, kirjaimia ja väliviivoja.',
  UNIT_SOURCE_TAKEN: 'Tämä Severa-numero on jo toisella yksiköllä.', UNIT_SOURCE_LOCKED: 'Tuodun yksikön Severa-numeroa ei voi muuttaa.',
  UNIT_ARCHIVE_ONLY: 'Yksikköä, jolla on Severa-numero, ei poisteta. Arkistoi se.', UNIT_CHANGED: 'Yksikköä muutettiin toisaalla. Avaa lomake uudelleen.',
  UNIT_NOT_FOUND: 'Yksikköä ei löytynyt.', FIELD_TOO_LONG: 'Jokin kenttä on liian pitkä.', 'Ei käyttöoikeutta': 'Sinulla ei ole oikeutta tähän toimintoon.',
};
export function importErrorText(e: unknown): string {
  const m = typeof e === 'string' ? e : (e as { message?: string })?.message ?? '';
  const hit = Object.keys(MESSAGES).find(k => m.includes(k));
  return hit ? MESSAGES[hit] : 'Tallennus ei onnistunut. Yritä uudelleen.';
}

// --- Units on the customer card ---
export type OrgUnit = { id: string; organization_id: string; name: string; source_system: string | null; source_customer_no: string | null; owner_id: string | null; street: string | null; postal_code: string | null; city: string | null; import_batch_id: string | null; archived_at: string | null; updated_at: string };
export const unitSource = (u: Pick<OrgUnit, 'source_system' | 'import_batch_id'>) => u.import_batch_id ? `${u.source_system}-tuonti` : u.source_system ? `${u.source_system} (kirjattu käsin)` : 'Lisätty Työtilassa';
/** Mirror of crm_unit_delete: a unit carrying a Severa number is archived, never removed. */
export const unitDeleteBlock = (u: Pick<OrgUnit, 'source_customer_no' | 'import_batch_id'>) => u.source_customer_no || u.import_batch_id ? 'Yksiköllä on Severa-numero, johon myöhemmin tuotavat projektit viittaavat. Arkistoi yksikkö.' : null;
export function sortUnits<T extends Pick<OrgUnit, 'name' | 'archived_at'>>(units: T[]): T[] {
  return [...units].sort((a, b) => Number(!!a.archived_at) - Number(!!b.archived_at) || a.name.localeCompare(b.name, 'fi'));
}
export type UnitForm = { name: string; customerNo: string; ownerId: string; street: string; postalCode: string; city: string };
export async function saveUnit(id: string | null, organizationId: string, expected: string | null, f: UnitForm): Promise<string> {
  const { data, error } = await db.rpc('crm_unit_save', { p_id: id, p_organization_id: organizationId, p_expected_updated_at: expected, p: { name: f.name, customer_no: f.customerNo, owner_id: f.ownerId, street: f.street, postal_code: f.postalCode, city: f.city } });
  if (error) throw error; return data as string;
}
export async function archiveUnit(id: string, archive: boolean) { const { error } = await db.rpc('crm_unit_archive', { p_id: id, p_archive: archive }); if (error) throw error; }
export async function deleteUnit(id: string) { const { error } = await db.rpc('crm_unit_delete', { p_id: id }); if (error) throw error; }

// --- Import commands (admin only on the server) ---
export async function loadImportStaff(): Promise<Staff[]> { const { data, error } = await db.rpc('crm_import_staff'); if (error) throw error; return data ?? []; }
export async function findBatch(hash: string): Promise<string | null> {
  const { data, error } = await db.from('crm_import_batches').select('id').eq('source_system', IMPORT_SOURCE).eq('file_hash', hash).maybeSingle();
  if (error) throw error; return data?.id ?? null;
}
export async function loadBatchRows(batchId: string): Promise<Record<number, StoredRow>> {
  const out: Record<number, StoredRow> = {};
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('crm_import_rows').select('row_no,outcome,error,organization_id,unit_id').eq('batch_id', batchId).order('row_no').range(from, from + 999);
    if (error) throw error;
    (data ?? []).forEach((r: StoredRow) => { out[r.row_no] = r; });
    if (!data?.length) break;
  }
  return out;
}
/** Creates the batch with every original row and proposal on the first decision; the same file returns the same batch. */
export async function startBatch(fileName: string, hash: string, preview: PreviewRow[]): Promise<string> {
  const rows = preview.map(p => ({ row_no: p.rowNo, raw: p.raw, proposal: { status: p.status, action: p.action, business_id: p.bid.value, business_id_check: p.bid.status, customer: p.targetOrg?.id ?? null, customer_name: p.targetOrg?.name ?? p.orgName, unit_name: p.unitName, owner_id: p.owner.id, flags: p.flags } }));
  const { data, error } = await db.rpc('crm_import_batch_start', { p_file_name: fileName.slice(0, 200), p_file_hash: hash, p_rows: rows });
  if (error) throw error; return data.batch_id as string;
}
export type ApplyResult = { results: StoredRow[]; created_organizations: number; created_units: number };
export async function applyDecisions(batchId: string, decisions: Decision[]): Promise<ApplyResult> {
  const total: ApplyResult = { results: [], created_organizations: 0, created_units: 0 };
  for (let i = 0; i < decisions.length; i += 100) {
    const { data, error } = await db.rpc('crm_import_apply', { p_batch_id: batchId, p_decisions: decisions.slice(i, i + 100) });
    if (error) throw error;
    total.results.push(...data.results); total.created_organizations += data.created_organizations; total.created_units += data.created_units;
  }
  return total;
}
