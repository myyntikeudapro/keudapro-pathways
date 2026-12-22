import { supabase } from '@/integrations/supabase/client';
import { cleanText, parseCsv, sha256Hex } from './customerImport';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** Rules of the Severa contact import. Nothing here writes; every write goes through the admin-only crm_contact_import_stage / _apply commands.
 *  A person is linked to a customer only when the file's Severa customer number equals a unit's number — never by name or email domain.
 *  One person is one contact row, linked to every customer (affiliation) and unit (crm_contact_units). Importing is never a marketing consent. */
export const CONTACT_CHUNK = 25;
export type ContactRaw = {
  first_name: string; last_name: string; email: string; phones_all: string; customer_name: string; street: string; postal_code: string; city: string; country: string;
  customer_no: string; customer_status: string; industry: string; mobile: string; business_id: string; open_projects: string; updated: string; phone: string; job_title: string; source_contact_id: string;
};
export type ContactFileRow = { rowNo: number; raw: ContactRaw };
export type CtxUnit = { id: string; organization_id: string; name: string; source_system: string | null; source_customer_no: string | null };
export type CtxOrg = { id: string; name: string; business_id: string | null };
export type CtxContact = { id: string; organization_id: string; name: string; email: string | null; phone: string | null };
export type ContactContext = { units: CtxUnit[]; orgs: CtxOrg[]; contacts: CtxContact[]; affiliations: { contact_id: string; organization_id: string }[]; contactUnits: { contact_id: string; unit_id: string }[] };
export type StoredContactRow = { row_no: number; outcome: string | null; error: string | null; organization_id: string | null; contact_id?: string | null };

const key = (v: unknown) => cleanText(v).toLocaleLowerCase('fi');
const EMPTY_RAW: ContactRaw = { first_name: '', last_name: '', email: '', phones_all: '', customer_name: '', street: '', postal_code: '', city: '', country: '', customer_no: '', customer_status: '', industry: '', mobile: '', business_id: '', open_projects: '', updated: '', phone: '', job_title: '', source_contact_id: '' };
const HEADERS: Record<string, keyof ContactRaw> = {
  etunimi: 'first_name', sukunimi: 'last_name', sähköposti: 'email', 'kaikki puhelinnumerot': 'phones_all', 'asiakkaan nimi': 'customer_name', asiakas: 'customer_name',
  osoite: 'street', postinumero: 'postal_code', kaupunki: 'city', maa: 'country', asiakasnumero: 'customer_no', 'severa-asiakasnumero': 'customer_no',
  'asiakkaan tila': 'customer_status', 'asiakkaan toimiala': 'industry', matkapuhelin: 'mobile', 'y-tunnus': 'business_id', 'avoimet projektit': 'open_projects',
  'viimeisin päivitys': 'updated', puhelin: 'phone', tehtävänimike: 'job_title', nimike: 'job_title', titteli: 'job_title',
  yhteyshenkilötunniste: 'source_contact_id', 'yhteyshenkilön tunniste': 'source_contact_id', 'yhteyshenkilön numero': 'source_contact_id',
};
/** First row is the header. A job title or a Severa contact identifier is read only when the file has such a column; nothing is inferred. */
export function parseContactTable(table: unknown[][]): { rows: ContactFileRow[]; error: string | null } {
  const col: Partial<Record<keyof ContactRaw, number>> = {};
  (table[0] ?? []).map(key).forEach((h, i) => { const f = HEADERS[h]; if (f && col[f] === undefined) col[f] = i; });
  const missing = ([['last_name', 'Sukunimi'], ['customer_no', 'Asiakasnumero']] as const).filter(([f]) => col[f] === undefined).map(([, l]) => l);
  if (missing.length) return { rows: [], error: `Tiedostosta puuttuu sarake ${missing.join(' ja ')}. Ensimmäisellä rivillä pitää olla sarakeotsikot.` };
  const rows: ContactFileRow[] = [];
  table.slice(1).forEach((line, i) => {
    const raw = { ...EMPTY_RAW };
    (Object.keys(col) as (keyof ContactRaw)[]).forEach(f => { raw[f] = String(line?.[col[f] as number] ?? ''); });
    if (!cleanText(raw.first_name) && !cleanText(raw.last_name) && !cleanText(raw.email)) return;
    rows.push({ rowNo: i + 2, raw });
  });
  if (!rows.length) return { rows, error: 'Tiedostossa ei ole yhtään yhteyshenkilöriviä.' };
  if (rows.length > 5000) return { rows: [], error: 'Tiedostossa on yli 5 000 riviä. Jaa se pienempiin osiin.' };
  return { rows, error: null };
}
export async function readContactFile(file: File): Promise<{ fileName: string; hash: string; rows: ContactFileRow[]; error: string | null }> {
  const bytes = await file.arrayBuffer(); const hash = await sha256Hex(bytes);
  let table: unknown[][] = [];
  if (/\.xlsx$/i.test(file.name)) {
    const { default: ExcelJS } = await import('exceljs');
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(bytes); const ws = wb.worksheets[0];
    if (ws) for (let r = 1; r <= ws.rowCount; r++) { const row = ws.getRow(r); const line: string[] = []; for (let c = 1; c <= ws.columnCount; c++) { const cell = row.getCell(c); line.push(cell.value instanceof Date ? cell.value.toISOString().slice(0, 10) : cell.text ?? ''); } table.push(line); }
  } else if (/\.(csv|txt)$/i.test(file.name)) table = parseCsv(new TextDecoder('utf-8').decode(bytes));
  else return { fileName: file.name, hash, rows: [], error: 'Valitse Excel-tiedosto (.xlsx) tai CSV-tiedosto.' };
  return { fileName: file.name, hash, ...parseContactTable(table) };
}

const EMAIL = /^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/;
export const validEmail = (v: string) => EMAIL.test(v) && v.length <= 254;
const digits = (v: unknown) => String(v ?? '').replace(/\D/g, '');
/** Mobile first, then the direct number, then the first of "all numbers". Mirrors crm_contact_import_apply. */
export function pickPhone(raw: Pick<ContactRaw, 'mobile' | 'phone' | 'phones_all'>): string {
  return (cleanText(raw.mobile) || cleanText(raw.phone) || cleanText(String(raw.phones_all ?? '').split(/[,;/\n]/)[0])).slice(0, 40);
}
export const fullName = (raw: Pick<ContactRaw, 'first_name' | 'last_name'>) => cleanText(`${raw.first_name} ${raw.last_name}`);

export type Group = 'uudet' | 'jo_tyotilassa' | 'taydennettavat' | 'toinen_yksikko' | 'usea_asiakas' | 'ilman_sahkopostia' | 'tarkistettavat' | 'asiakas_puuttuu' | 'jo_tuotu';
export const GROUP_LABELS: Record<Group, string> = {
  uudet: 'Uudet yhteyshenkilöt', jo_tyotilassa: 'Jo Työtilassa', taydennettavat: 'Täydennettävät', toinen_yksikko: 'Sama henkilö toisessa yksikössä', usea_asiakas: 'Sama henkilö usealla asiakkaalla',
  ilman_sahkopostia: 'Ilman sähköpostia', tarkistettavat: 'Tarkistettavat', asiakas_puuttuu: 'Asiakas puuttuu', jo_tuotu: 'Jo tuotu',
};
export type RowStatus = 'valmis' | 'tarkista' | 'estetty' | 'ohitettu' | 'tuotu';
export type Action = 'luo' | 'liita' | 'tayta' | 'ei_muutosta' | null;
/** email: a corrected address, or '' to import without one. samePerson: one address under two names is one person. distinct: a same-named person is someone else.
 *  contactId: an email-less row is the same person as this existing contact. confirmCustomer: the customer number is right although the business ID differs. */
export type ContactEdit = { email?: string; samePerson?: boolean; distinct?: boolean; contactId?: string; confirmCustomer?: boolean; reopened?: boolean };
export type ContactPreviewRow = {
  rowNo: number; raw: ContactRaw; name: string; email: string; phone: string; customerNo: string; unit: CtxUnit | null; org: CtxOrg | null;
  status: RowStatus; groups: Group[]; action: Action; existing: CtxContact | null; sameName: CtxContact[]; needs: ('email' | 'same_email' | 'same_name' | 'business_id')[];
  notes: string[]; edited: boolean; error: string | null; importedOrgId: string | null; importedContactId: string | null;
};
const DONE = ['luotu_yhteyshenkilo', 'liitetty_yhteyshenkilo', 'taydennetty', 'jo_tuotu'];

/** One proposal per row. Sama sähköposti = sama henkilö only when the name is the same; people are never merged by name alone. */
export function buildContactPreview(rows: ContactFileRow[], ctx: ContactContext, edits: Record<number, ContactEdit> = {}, stored: Record<number, StoredContactRow> = {}): ContactPreviewRow[] {
  const unitByNo = new Map(ctx.units.filter(u => u.source_system === 'Severa' && u.source_customer_no).map(u => [u.source_customer_no as string, u]));
  const orgById = new Map(ctx.orgs.map(o => [o.id, o]));
  const inOrg = (c: CtxContact, orgId: string) => c.organization_id === orgId || ctx.affiliations.some(a => a.contact_id === c.id && a.organization_id === orgId);
  const byEmail = new Map<string, CtxContact[]>();
  ctx.contacts.forEach(c => { const e = key(c.email); if (e) byEmail.set(e, [...(byEmail.get(e) ?? []), c]); });
  const unitLinks = new Set(ctx.contactUnits.map(l => `${l.contact_id}:${l.unit_id}`));

  const base = rows.map(r => {
    const e = edits[r.rowNo] ?? {};
    const customerNo = cleanText(r.raw.customer_no); const unit = unitByNo.get(customerNo) ?? null; const org = unit ? orgById.get(unit.organization_id) ?? null : null;
    const email = (e.email !== undefined ? e.email : cleanText(r.raw.email)).trim().toLowerCase();
    return { r, e, customerNo, unit, org, email, name: fullName(r.raw), phone: pickPhone(r.raw) };
  });
  // File-level groups among rows that have a customer: one address is one person; a name is only a warning.
  const fileEmail = new Map<string, typeof base>(); const fileName = new Map<string, typeof base>();
  base.forEach(b => {
    if (!b.org || !b.name) return;
    if (b.email && validEmail(b.email)) fileEmail.set(b.email, [...(fileEmail.get(b.email) ?? []), b]);
    const k = `${b.org.id}:${key(b.name)}`; fileName.set(k, [...(fileName.get(k) ?? []), b]);
  });

  return base.map(b => {
    const { r, e, unit, org, email, name, phone, customerNo } = b; const st = stored[r.rowNo];
    const notes: string[] = []; const groups: Group[] = []; const needs: ContactPreviewRow['needs'] = [];
    const hits = email && validEmail(email) ? byEmail.get(email) ?? [] : [];
    const here = org ? hits.filter(c => inOrg(c, org.id)) : [];
    const linked = e.contactId && org && !email ? ctx.contacts.find(c => c.id === e.contactId && inOrg(c, org.id) && key(c.name) === key(name)) ?? null : null;
    const existing = here[0] ?? (hits.length === 1 ? hits[0] : null) ?? linked;
    const ambiguous = !here.length && hits.length > 1;
    const sameName = org && name ? ctx.contacts.filter(c => inOrg(c, org.id) && key(c.name) === key(name) && c.id !== existing?.id) : [];
    const done = !!st && DONE.includes(st.outcome ?? '');
    const already = !!existing && !!unit && unitLinks.has(`${existing.id}:${unit.id}`);
    let status: RowStatus; let action: Action = null;
    const out = (s: RowStatus) => ({ rowNo: r.rowNo, raw: r.raw, name, email, phone, customerNo, unit, org, status: s, groups, action, existing, sameName, needs, notes,
      edited: e.email !== undefined || !!e.samePerson || !!e.distinct || !!e.contactId || !!e.confirmCustomer, error: st?.outcome === 'virhe' ? st.error : null,
      importedOrgId: done ? st?.organization_id ?? org?.id ?? null : already ? org?.id ?? null : null, importedContactId: done ? st?.contact_id ?? null : already ? existing?.id ?? null : null });

    if (done || already) { groups.push('jo_tuotu'); notes.push('Tämä henkilö on jo tuotu tälle yksikölle. Riviä ei tuoda uudelleen.'); return out('tuotu'); }
    if (st?.outcome === 'ohitettu' && !e.reopened) return out('ohitettu');
    if (!unit || !org) {
      groups.push('asiakas_puuttuu');
      notes.push(customerNo ? `Severa-asiakasnumerolla ${customerNo} ei ole yksikköä Työtilassa. Tuo asiakaskortti ensin välilehdeltä Asiakkaat. Henkilöä ei liitetä asiakkaaseen nimen tai sähköpostin verkkotunnuksen perusteella.` : 'Severa-asiakasnumero puuttuu. Henkilöä ei liitetä asiakkaaseen nimen tai sähköpostin verkkotunnuksen perusteella.');
      return out('estetty');
    }
    if (!name) { groups.push('tarkistettavat'); notes.push('Henkilön nimi puuttuu.'); return out('estetty'); }
    if (name.length > 160) { groups.push('tarkistettavat'); notes.push('Nimi on liian pitkä tallennettavaksi.'); return out('estetty'); }

    const fb = digits(r.raw.business_id), ob = digits(org.business_id);
    if (fb && ob && fb.padStart(8, '0') !== ob.padStart(8, '0')) {
      if (!e.confirmCustomer) { needs.push('business_id'); notes.push(`Tiedoston Y-tunnus ${cleanText(r.raw.business_id)} poikkeaa asiakkaan ${org.name} Y-tunnuksesta ${org.business_id}. Vahvista, että asiakasnumero ${customerNo} on oikea, tai ohita rivi.`); }
      else notes.push('Y-tunnusero hyväksytty: henkilö liitetään asiakasnumeron mukaiseen asiakkaaseen, ja ero kirjataan lähdetietoihin.');
    }
    if (email && !validEmail(email)) { needs.push('email'); notes.push(`Sähköpostiosoite ”${email}” ei kelpaa. Korjaa osoite tai tuo henkilö ilman sähköpostia.`); }
    else if (!email) { groups.push('ilman_sahkopostia'); notes.push('Tuodaan ilman sähköpostia. Henkilö ei kelpaa tarjouksen tai tilauksen yhteyshenkilöksi ennen kuin osoite lisätään.'); }
    if (ambiguous) { groups.push('tarkistettavat'); notes.push('Sama sähköposti on Työtilassa usealla henkilöllä muilla asiakkailla. Yhdistä tai korjaa heidät ensin; riviä ei voi tuoda.'); return out('estetty'); }

    const sameEmailRows = email && validEmail(email) ? fileEmail.get(email) ?? [] : [];
    const names = new Set([...sameEmailRows.map(x => key(x.name)), ...(existing && !linked ? [key(existing.name)] : [])]);
    if (names.size > 1) {
      if (!e.samePerson) { needs.push('same_email'); notes.push('Sama sähköposti esiintyy eri nimillä. Vahvista, että kyse on samasta henkilöstä, korjaa osoite tai ohita rivi.'); }
      else notes.push('Vahvistettu samaksi henkilöksi; Severan nimi kirjataan lähdetietoihin, Työtilan nimeä ei muuteta.');
    }
    const fileSameName = (fileName.get(`${org.id}:${key(name)}`) ?? []).filter(x => x.r.rowNo !== r.rowNo && x.email !== email);
    if (!existing && (sameName.length || fileSameName.length)) {
      if (!e.distinct) { needs.push('same_name'); notes.push(sameName.length ? 'Asiakkaalla on jo samanniminen yhteyshenkilö eri sähköpostilla. Henkilöitä ei yhdistetä nimen perusteella: valitse, onko kyse eri henkilöstä, tai ohita rivi.' : 'Sama nimi on tiedostossa samalla asiakkaalla eri sähköposteilla. Valitse, tuodaanko erillisenä henkilönä, tai ohita rivi.'); }
      else notes.push('Tuodaan erillisenä henkilönä.');
    }
    status = needs.length ? 'tarkista' : 'valmis';
    if (needs.length) groups.push('tarkistettavat');

    const earlier = sameEmailRows.filter(x => x.r.rowNo < r.rowNo && !DONE.includes(stored[x.r.rowNo]?.outcome ?? '') && stored[x.r.rowNo]?.outcome !== 'ohitettu');
    const otherOrgs = new Set(sameEmailRows.filter(x => x.org && x.org.id !== org.id).map(x => x.org!.id));
    if (existing) {
      if (inOrg(existing, org.id)) {
        if (!existing.phone?.trim() && phone) { action = 'tayta'; groups.push('taydennettavat'); notes.push(`Työtilan tyhjä puhelinnumero täyttyy Severasta (${phone}). Olemassa olevaa arvoa ei koskaan korvata.`); }
        else { action = 'ei_muutosta'; groups.push('jo_tyotilassa'); notes.push('Henkilö on jo tällä asiakkaalla. Tietoja ei muuteta; yksikkö ja Severa-lähde lisätään hänen yhteyksiinsä.'); }
      } else { action = 'liita'; groups.push('usea_asiakas'); notes.push(`Sama henkilö on jo Työtilassa asiakkaalla ${orgById.get(existing.organization_id)?.name ?? 'toinen asiakas'}. Hänet liitetään myös tähän asiakkaaseen yhtenä henkilönä; uutta henkilöä ei luoda.`); }
    } else if (earlier.length) {
      action = 'liita';
      if (earlier.some(x => x.org?.id === org.id)) { groups.push('toinen_yksikko'); notes.push('Sama henkilö on tiedostossa saman asiakkaan toisella yksiköllä. Tallennetaan kerran; tämä yksikkö kirjataan hänen yhteyksiinsä.'); }
      else { groups.push('usea_asiakas'); notes.push('Sama henkilö on tiedostossa usealla asiakkaalla. Tallennetaan yhtenä henkilönä, joka liitetään jokaiseen asiakkaaseensa.'); }
    } else {
      action = 'luo'; groups.push('uudet');
      if (otherOrgs.size) { groups.push('usea_asiakas'); notes.push('Sama henkilö on tiedostossa myös muilla asiakkailla. Ensimmäisenä tuotu asiakas jää hänen ensisijaiseksi organisaatiokseen.'); }
    }
    if (cleanText(r.raw.open_projects) || cleanText(r.raw.updated)) notes.push('Avoimet projektit ja Viimeisin päivitys säilyvät vain Severan lähdetietoina; niistä ei luoda mitään.');
    return out(status);
  });
}

export type ContactDecision = { row_no: number; decision: 'hyvaksy' | 'muuta' | 'ohita'; email?: string; same_person?: boolean; distinct?: boolean; contact_id?: string; confirm_customer?: boolean };
/** Only a ready row can be approved. An address is sent only when the admin changed it. */
export function toContactDecision(p: ContactPreviewRow, e: ContactEdit = {}): ContactDecision | null {
  if (p.status !== 'valmis') return null;
  return { row_no: p.rowNo, decision: p.edited ? 'muuta' : 'hyvaksy', ...(e.email !== undefined ? { email: e.email.trim().toLowerCase() } : {}), ...(e.samePerson ? { same_person: true } : {}), ...(e.distinct ? { distinct: true } : {}),
    ...(e.contactId ? { contact_id: e.contactId } : {}), ...(e.confirmCustomer ? { confirm_customer: true } : {}) };
}
export const groupCounts = (rows: ContactPreviewRow[]) => Object.fromEntries((Object.keys(GROUP_LABELS) as Group[]).map(g => [g, rows.filter(r => r.groups.includes(g)).length])) as Record<Group, number>;

/** Figures of the preview. gapFixed counts customers that have no contact person today and get one from a row that can be imported. */
export function contactSummary(rows: ContactPreviewRow[], ctx: Pick<ContactContext, 'contacts' | 'affiliations'>) {
  const open = rows.filter(r => r.status === 'valmis' || r.status === 'tarkista');
  const have = new Set([...ctx.contacts.map(c => c.organization_id), ...ctx.affiliations.map(a => a.organization_id)]);
  const receiving = new Map<string, { id: string; name: string; rows: number; hadContact: boolean }>();
  open.forEach(r => { if (!r.org) return; const x = receiving.get(r.org.id) ?? { id: r.org.id, name: r.org.name, rows: 0, hadContact: have.has(r.org.id) }; x.rows += 1; receiving.set(r.org.id, x); });
  const customers = [...receiving.values()].sort((a, b) => a.name.localeCompare(b.name, 'fi'));
  return { total: rows.length, created: open.filter(r => r.action === 'luo').length, linked: open.filter(r => r.action === 'liita' || r.action === 'ei_muutosta').length, filled: open.filter(r => r.action === 'tayta').length,
    noCustomer: rows.filter(r => r.groups.includes('asiakas_puuttuu')).length, review: rows.filter(r => r.status === 'tarkista' || (r.status === 'estetty' && !r.groups.includes('asiakas_puuttuu'))).length,
    noEmail: open.filter(r => r.groups.includes('ilman_sahkopostia')).length, done: rows.filter(r => r.status === 'tuotu').length, skipped: rows.filter(r => r.status === 'ohitettu').length,
    customers, gapFixed: customers.filter(c => !c.hadContact).length };
}

const MESSAGES: Record<string, string> = {
  IMPORT_CONTACT_CUSTOMER_MISSING: 'Severa-asiakasnumerolla ei ole yksikköä Työtilassa. Tuo asiakaskortti ensin.', IMPORT_CONTACT_BUSINESS_ID_MISMATCH: 'Tiedoston Y-tunnus poikkeaa asiakkaan Y-tunnuksesta. Vahvista asiakas rivillä.',
  IMPORT_CONTACT_NAME_REQUIRED: 'Henkilön nimi puuttuu tai on liian pitkä.', IMPORT_CONTACT_EMAIL_INVALID: 'Sähköpostiosoite ei kelpaa.', IMPORT_CONTACT_AMBIGUOUS: 'Sama sähköposti on Työtilassa usealla henkilöllä. Riviä ei tuotu.',
  IMPORT_CONTACT_NAME_CONFLICT: 'Sama sähköposti on eri nimellä. Vahvista rivillä, että kyse on samasta henkilöstä.', IMPORT_CONTACT_NAME_EXISTS: 'Asiakkaalla on jo samanniminen yhteyshenkilö. Valitse rivillä, onko kyse eri henkilöstä.',
  IMPORT_CONTACT_LINK_INVALID: 'Valittu henkilö ei kuulu tälle asiakkaalle tai nimi ei täsmää.', IMPORT_FILE_KIND_MISMATCH: 'Tämä tiedosto on jo käytetty toisenlaiseen tuontiin. Samaa tiedostoa ei voi käyttää kahteen tarkoitukseen.',
  IMPORT_BATCH_KIND: 'Tuontierän laji ei vastaa toimintoa.', IMPORT_BATCH_SIZE: 'Hyväksy enintään 100 riviä kerralla.', IMPORT_FILE_INVALID: 'Tiedostoa ei voitu tunnistaa.', IMPORT_ROWS_INVALID: 'Tiedoston rivejä ei voitu tallentaa tuontierään.',
  crm_contacts_org_email: 'Asiakkaalla on jo yhteyshenkilö tällä sähköpostiosoitteella.', 'Ei käyttöoikeutta': 'Sinulla ei ole oikeutta tähän toimintoon.',
};
export function contactImportErrorText(e: unknown): string {
  const m = typeof e === 'string' ? e : (e as { message?: string })?.message ?? '';
  const hit = Object.keys(MESSAGES).find(k => m.includes(k));
  return hit ? MESSAGES[hit] : 'Tallennus ei onnistunut. Yritä uudelleen.';
}

// --- Import commands (admin only on the server) ---
export async function findContactBatch(hash: string): Promise<{ id: string; batch_kind: string } | null> {
  const { data, error } = await db.from('crm_import_batches').select('id,batch_kind').eq('source_system', 'Severa').eq('file_hash', hash).maybeSingle();
  if (error) throw error; return data ?? null;
}
export async function loadContactBatchRows(batchId: string): Promise<Record<number, StoredContactRow>> {
  const out: Record<number, StoredContactRow> = {};
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('crm_import_rows').select('row_no,outcome,error,organization_id,contact_id').eq('batch_id', batchId).order('row_no').range(from, from + 999);
    if (error) throw error;
    (data ?? []).forEach((r: StoredContactRow) => { out[r.row_no] = r; });
    if ((data?.length ?? 0) < 1000) break;
  }
  return out;
}
/** Stores every original row and proposal on the first decision; the same file returns the same batch. */
export async function stageContactBatch(fileName: string, hash: string, preview: ContactPreviewRow[]): Promise<string> {
  const rows = preview.map(p => ({ row_no: p.rowNo, raw: p.raw, proposal: { kind: 'contacts', status: p.status, groups: p.groups, action: p.action, unit_id: p.unit?.id ?? null, organization_id: p.org?.id ?? null, existing_contact_id: p.existing?.id ?? null } }));
  const { data, error } = await db.rpc('crm_contact_import_stage', { p_file_name: fileName.slice(0, 200), p_file_hash: hash, p_rows: rows });
  if (error) throw error; return data.batch_id as string;
}
export type ContactApplyResult = { results: StoredContactRow[]; created: number; linked: number; filled: number };
export async function applyContactDecisions(batchId: string, decisions: ContactDecision[]): Promise<ContactApplyResult> {
  const total: ContactApplyResult = { results: [], created: 0, linked: 0, filled: 0 };
  for (let i = 0; i < decisions.length; i += 100) {
    const { data, error } = await db.rpc('crm_contact_import_apply', { p_batch_id: batchId, p_decisions: decisions.slice(i, i + 100) });
    if (error) throw error;
    total.results.push(...data.results); total.created += data.created_contacts; total.linked += data.linked_contacts; total.filled += data.filled_contacts;
  }
  return total;
}
