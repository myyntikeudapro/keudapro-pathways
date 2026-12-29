// Product classification (Tuoteluettelo): maintained lists, fixed choices, the publication rule,
// which sales count as KeudaPRO Oy's open sales, and the CSV import mapping.
// The database (cat_product_apply, cat_product_class_guard, cat_list_save) stays the authority.

export type ListRow = { id: string; name: string; sort_order: number; active: boolean };
export type Category = ListRow;
export type FocusArea = ListRow & { year: number | null };
export type LineType = ListRow & { netvisor_product_code: string | null };
export type ProductLists = { categories: Category[]; focusAreas: FocusArea[]; lineTypes: LineType[] };
export const EMPTY_LISTS: ProductLists = { categories: [], focusAreas: [], lineTypes: [] };

export const DELIVERY_TYPES: [string, string][] = [['koulutus', 'Koulutus'], ['valmennus', 'Valmennus'], ['kehitysprojekti', 'Kehitysprojekti'], ['sopimustuotanto', 'Sopimustuotanto']];
export const PRODUCTION_MODELS: [string, string][] = [['oma', 'Oma tuotanto'], ['kumppani_tuotonjako', 'Kumppani tuotonjaolla'], ['kuntayhtyma_asiantuntija', 'Kuntayhtymän asiantuntija'], ['alihankinta', 'Alihankinta']];
export const INVOICERS: [string, string][] = [['keudapro', 'KeudaPRO Oy'], ['kuntayhtyma', 'Keuda kuntayhtymä']];
export const SIZE_CLASSES: [string, string][] = [['ei_maaritelty', 'Ei määritelty'], ['kaynnistys', 'Käynnistys'], ['skaalaus', 'Skaalaus'], ['teollistuminen', 'Teollistuminen']];
/** Select value for "nothing chosen" (a select item cannot have an empty value). */
export const NONE = 'none';
export const choiceLabel = (list: [string, string][], key?: string | null) => list.find(([k]) => k === key)?.[1] ?? '';
export const focusLabel = (f: Pick<FocusArea, 'name' | 'year'>) => (f.year ? `${f.name} (${f.year})` : f.name);
export const sortList = <T extends ListRow>(rows: T[]): T[] => [...rows].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'fi'));
/** Select options: the rows in use, plus the stored row even after it was retired. */
export function listOptions<T extends ListRow>(rows: T[], current?: string | null, label: (r: T) => string = r => r.name, empty = 'Ei valittu'): [string, string][] {
  return [[NONE, empty], ...sortList(rows).filter(r => r.active || r.id === current).map(r => [r.id, r.active ? label(r) : `${label(r)} (poistettu käytöstä)`] as [string, string])];
}

/** Severa and Netvisor already use product codes 1–601; the workspace numbers new products from here. */
export const FIRST_NEW_PRODUCT_CODE = 602;
/**
 * Why a typed product code is refused, or null. Mirrors cat_product_class_guard: staff may type only a code
 * the product already has in Severa (1–601); an empty value means no code yet — an admin approves a new number
 * (602 or above) after the Netvisor check, never typed here.
 */
export const productCodeError = (value: string | null | undefined) => {
  const v = (value ?? '').trim();
  if (!v) return null;
  return /^\d{1,3}$/.test(v) && Number(v) >= 1 && Number(v) < FIRST_NEW_PRODUCT_CODE ? null
    : `Tuotekoodiksi voi kirjata vain Severassa jo olevan koodin 1–${FIRST_NEW_PRODUCT_CODE - 1}.`;
};

// ---- open sales: only what KeudaPRO Oy invoices ----
export type ProductRef = { id: string; invoicer?: string | null; category_id?: string | null };
type OfferRef = { lead_id: string; status: string; product_id?: string | null };
const live = (o: OfferRef) => o.status !== 'withdrawn' && o.status !== 'declined';
/** An offer whose product is invoiced by Keuda kuntayhtymä is not KeudaPRO Oy's sale. An offer without a product still counts. */
export const outsideOffer = (o: Pick<OfferRef, 'product_id'>, products: Map<string, ProductRef>) => !!o.product_id && products.get(o.product_id)?.invoicer === 'kuntayhtyma';
/** Sales work left out of open-sales sums: it has product-linked live offers and every one of them is invoiced by the kuntayhtymä. */
export function outsideLeadIds(offers: OfferRef[], products: Map<string, ProductRef>): Set<string> {
  const seen = new Map<string, boolean>();
  for (const o of offers) {
    if (!live(o) || !o.product_id || !products.has(o.product_id)) continue;
    seen.set(o.lead_id, (seen.get(o.lead_id) ?? true) && outsideOffer(o, products));
  }
  return new Set([...seen].filter(([, all]) => all).map(([id]) => id));
}
/** Category filter of the sales views: sales work with a live offer whose product is in the category. */
export function filterLeadsByCategory<T extends { id: string }>(leads: T[], category: string, offers: OfferRef[], products: Map<string, ProductRef>): T[] {
  if (!category || category === 'all') return leads;
  const ids = new Set(offers.filter(o => live(o) && !!o.product_id && products.get(o.product_id)?.category_id === category).map(o => o.lead_id));
  return leads.filter(l => ids.has(l.id));
}

// ---- maintained lists ----
const LIST_ERRORS: [string, string][] = [
  ['CAT_LIST_DENIED', 'Listoja muuttaa vain pääkäyttäjä.'],
  ['CAT_LIST_NAME', 'Nimen pituus on 2–120 merkkiä.'],
  ['CAT_LIST_YEAR', 'Vuosi on väliltä 2020–2100 tai tyhjä.'],
  ['CAT_LIST_CODE', 'Netvisorin tuotekoodi on enintään 50 merkkiä.'],
  ['CAT_LIST_DUPLICATE', 'Samanniminen rivi on jo listalla.'],
];
export const listError = (message: string) => LIST_ERRORS.find(([code]) => message.includes(code))?.[1] ?? 'Tallennus ei onnistunut. Yritä uudelleen.';

// ---- CSV import ----
/** Parses CSV text: delimiter (; , or tab) is read from the header line; quoted fields may hold delimiters, quotes ("") and line breaks. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const head = src.split('\n', 1)[0] ?? '';
  const delim = [';', '\t', ','].map(d => [d, head.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(v => v.trim())).filter(r => r.some(v => v !== ''));
}

export const CSV_COLUMNS: [string, string][] = [
  ['name', 'Nimi'], ['service_key', 'Palvelualue'], ['category', 'Kategoria'], ['focus', 'Kärki'], ['delivery_type', 'Toteutustyyppi'],
  ['production_model', 'Tuotantomalli'], ['invoicer', 'Laskuttaja'], ['netvisor_product_code', 'Tuotekoodi'],
  ['description', 'Kuvaus'], ['target_group', 'Kohderyhmä'], ['duration_text', 'Kesto'], ['delivery_mode', 'Toteutustapa'], ['price_text', 'Hintatieto'],
];
export const CSV_MAX_ROWS = 300;
export type CsvProduct = { line: number; name: string; fields: Record<string, string | null>; errors: string[] };
const norm = (s: string) => s.trim().toLowerCase();
const pick = (list: [string, string][], value: string) => list.find(([k, l]) => norm(k) === norm(value) || norm(l) === norm(value))?.[0] ?? null;

/**
 * Maps CSV rows to product drafts. Columns are recognised by their header name; only "Nimi" and
 * "Palvelualue" are required. A value that does not match a list is an error on that row, never a guess,
 * and a name already in the register is refused so an import cannot create duplicates. The code column takes
 * only an existing Severa code (1–601) that no other product has; without it the product is numbered from 602.
 */
export function csvProducts(text: string, lists: ProductLists, areas: [string, string][], existingNames: string[], existingCodes: string[] = []): { rows: CsvProduct[]; error: string | null } {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], error: 'Tiedostossa pitää olla otsikkorivi ja vähintään yksi tuoterivi.' };
  const header = table[0].map(h => CSV_COLUMNS.find(([k, l]) => norm(l) === norm(h) || norm(k) === norm(h))?.[0] ?? null);
  if (!header.includes('name')) return { rows: [], error: 'Otsikkoriviltä puuttuu sarake Nimi.' };
  if (table.length - 1 > CSV_MAX_ROWS) return { rows: [], error: `Tiedostossa on yli ${CSV_MAX_ROWS} riviä. Jaa tuonti pienempiin osiin.` };
  const taken = new Set(existingNames.map(norm));
  const codes = new Set(existingCodes);
  const rows = table.slice(1).map((cells, i): CsvProduct => {
    const get = (key: string) => { const at = header.indexOf(key); return at < 0 ? '' : cells[at] ?? ''; };
    const errors: string[] = []; const fields: Record<string, string | null> = {};
    const name = get('name');
    if (name.length < 2 || name.length > 200) errors.push('Nimen pituus on 2–200 merkkiä');
    else if (taken.has(norm(name))) errors.push('Samanniminen tuote on jo luettelossa tai tiedostossa');
    else taken.add(norm(name));
    fields.name = name;
    const area = pick(areas, get('service_key'));
    if (!area) errors.push(get('service_key') ? `Palvelualue ”${get('service_key')}” ei ole listalla` : 'Palvelualue puuttuu');
    else fields.service_key = area;
    const choice = (key: string, field: string, list: [string, string][], label: string) => {
      const v = get(key); if (!v) return;
      const hit = pick(list, v);
      if (hit) fields[field] = hit; else errors.push(`${label} ”${v}” ei ole listalla`);
    };
    choice('category', 'category_id', lists.categories.filter(c => c.active).map(c => [c.id, c.name]), 'Kategoria');
    choice('focus', 'focus_area_id', lists.focusAreas.filter(f => f.active).flatMap(f => [[f.id, f.name], [f.id, focusLabel(f)]] as [string, string][]), 'Kärki');
    choice('delivery_type', 'delivery_type', DELIVERY_TYPES, 'Toteutustyyppi');
    choice('production_model', 'production_model', PRODUCTION_MODELS, 'Tuotantomalli');
    choice('invoicer', 'invoicer', INVOICERS, 'Laskuttaja');
    const code = get('netvisor_product_code');
    if (productCodeError(code)) errors.push(productCodeError(code)!);
    else if (code) { const n = String(Number(code)); if (codes.has(n)) errors.push(`Tuotekoodi ${n} on jo toisella tuotteella`); else { codes.add(n); fields.netvisor_product_code = n; } }
    for (const [key, max] of [['description', 4000], ['target_group', 500], ['duration_text', 200], ['delivery_mode', 200], ['price_text', 200]] as const) {
      const v = get(key); if (!v) continue;
      if (v.length > max) errors.push(`${CSV_COLUMNS.find(([k]) => k === key)![1]} on liian pitkä (enintään ${max} merkkiä)`); else fields[key] = v;
    }
    return { line: i + 2, name, fields, errors };
  });
  return { rows, error: null };
}
