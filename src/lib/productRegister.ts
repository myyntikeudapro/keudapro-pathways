// Product register (Tuoteluettelo): one staff list of the website offering and workspace products.
// "Up to date" is always a person's dated confirmation; nothing here infers it. The database
// functions (cat_product_*) remain the authority for every rule mirrored below.
import { PRODUCT_STATUS } from './catalog';
import { emptyPricing, pricingForm, pricingValue, pricingErrors, type PricingEstimate, type PricingForm } from './productPricing';
import { quoteInSource } from './offerImport';
import { productCodeError } from './productClassification';

export const PRODUCT_AREAS: [string, string][] = [['aly', 'Äly'], ['osaaminen', 'Osaaminen'], ['noste', 'Noste'], ['kasvu', 'Kasvu'], ['muutosturva', 'Muutosturva'], ['hub', 'Hub'], ['muu', 'Muu']];
export const areaLabel = (key: string) => PRODUCT_AREAS.find(([k]) => k === key)?.[1] ?? key;
export const REVIEW_INTERVALS: [string, string][] = [['3', '3 kk'], ['6', '6 kk'], ['12', '12 kk'], ['24', '24 kk']];
export const SOON_DAYS = 30;

export type Product = {
  pricing_estimate?: PricingEstimate | null;
  id: string; slug: string; name: string; service_key: string; description: string; status: string;
  listing_kind: 'catalog' | 'site_page'; public_path: string | null;
  target_group: string | null; duration_text: string | null; delivery_mode: string | null; price_text: string | null;
  reviewed_at: string | null; reviewed_by: string | null; review_interval_months: number; review_note: string | null;
  archived_at: string | null; copied_from_id: string | null; published_at: string | null;
  sales_owner_id: string; production_owner_id: string; updated_at: string;
  product_code?: string | null; category_id?: string | null; focus_area_id?: string | null; delivery_type?: string | null;
  production_model?: string | null; invoicer?: string | null; netvisor_product_code?: string | null;
};

export type ReviewState = 'ajan_tasalla' | 'pian' | 'vanhentunut' | 'ei_tarkistettu';
export const REVIEW_LABEL: Record<ReviewState, string> = { ajan_tasalla: 'Ajan tasalla', pian: 'Tarkistettava pian', vanhentunut: 'Tarkistus vanhentunut', ei_tarkistettu: 'Ei tarkistettu' };
export const isArchived = (p: Pick<Product, 'status'>) => p.status === 'arkistoitu';

/** The day the next review falls due: the confirmation date plus the product's own interval in calendar months. */
export function reviewDue(p: Pick<Product, 'reviewed_at' | 'review_interval_months'>): Date | null {
  if (!p.reviewed_at) return null;
  const d = new Date(p.reviewed_at);
  const day = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + p.review_interval_months);
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d;
}

export function reviewState(p: Pick<Product, 'reviewed_at' | 'review_interval_months'>, now: Date): ReviewState {
  const due = reviewDue(p);
  if (!due) return 'ei_tarkistettu';
  if (now.getTime() > due.getTime()) return 'vanhentunut';
  return due.getTime() - now.getTime() <= SOON_DAYS * 86_400_000 ? 'pian' : 'ajan_tasalla';
}
/** Everything a person should look at: never reviewed, overdue or falling due within 30 days. */
export const needsReview = (s: ReviewState) => s !== 'ajan_tasalla';

/** Where the product is offered: website entries are live pages, workspace products follow their publication status. */
export function publicationLabel(p: Pick<Product, 'status' | 'listing_kind'>): string {
  if (p.status === 'arkistoitu') return 'Arkistoitu';
  if (p.listing_kind === 'site_page') return 'Verkkosivulla';
  return PRODUCT_STATUS.find(([k]) => k === p.status)?.[1] ?? p.status;
}
export const isDraft = (p: Pick<Product, 'status' | 'listing_kind'>) => p.listing_kind === 'catalog' && (p.status === 'luonnos' || p.status === 'tarkistettavana');

export type ProductTotals = { total: number; toReview: number; overdue: number; unreviewed: number; soon: number; drafts: number };
/** Totals row; archived products are left out, and each figure equals the list its filter shows. */
export function productTotals(products: Product[], now: Date): ProductTotals {
  const live = products.filter(p => !isArchived(p));
  const states = live.map(p => reviewState(p, now));
  const count = (s: ReviewState) => states.filter(x => x === s).length;
  return { total: live.length, overdue: count('vanhentunut'), unreviewed: count('ei_tarkistettu'), soon: count('pian'), toReview: states.filter(needsReview).length, drafts: live.filter(isDraft).length };
}

export type ProductFilter = { q?: string; area?: string; state?: string; archived?: boolean; category?: string; focus?: string };
export const STATE_FILTERS: [string, string][] = [['kaikki', 'Kaikki tilat'], ['tarkistettavat', 'Vain tarkistettavat'], ['vanhentunut', REVIEW_LABEL.vanhentunut], ['pian', REVIEW_LABEL.pian], ['ei_tarkistettu', REVIEW_LABEL.ei_tarkistettu], ['ajan_tasalla', REVIEW_LABEL.ajan_tasalla], ['luonnokset', 'Luonnokset']];
const ORDER: ReviewState[] = ['vanhentunut', 'ei_tarkistettu', 'pian', 'ajan_tasalla'];

/** List rows: archived ones only on request, most urgent review first, then by name. */
export function filterProducts(products: Product[], f: ProductFilter, now: Date): Product[] {
  const q = (f.q ?? '').trim().toLowerCase();
  return products
    .filter(p => (f.archived ? isArchived(p) : !isArchived(p)))
    .filter(p => !f.area || f.area === 'kaikki' || p.service_key === f.area)
    .filter(p => !f.category || f.category === 'kaikki' || (f.category === 'puuttuu' ? !p.category_id : p.category_id === f.category))
    .filter(p => !f.focus || f.focus === 'kaikki' || (f.focus === 'puuttuu' ? !p.focus_area_id : p.focus_area_id === f.focus))
    .filter(p => {
      const s = reviewState(p, now);
      if (!f.state || f.state === 'kaikki') return true;
      if (f.state === 'tarkistettavat') return needsReview(s);
      if (f.state === 'luonnokset') return isDraft(p);
      return s === f.state;
    })
    .filter(p => !q || [p.name, p.description, p.target_group, p.public_path, p.product_code, p.netvisor_product_code].some(v => (v ?? '').toLowerCase().includes(q)))
    .sort((a, b) => ORDER.indexOf(reviewState(a, now)) - ORDER.indexOf(reviewState(b, now)) || a.name.localeCompare(b.name, 'fi'));
}

export type ProductUse = { offerings: number; openOfferings: number; lockedPrices: number };
/** Why a product cannot be deleted (it is archived instead), or null when deleting is allowed. */
export function deleteBlock(p: Pick<Product, 'listing_kind' | 'status' | 'published_at'>, use: ProductUse): string | null {
  if (p.listing_kind === 'site_page') return 'Verkkosivun tuotetta ei poisteta. Arkistoi, kun se poistuu tarjonnasta.';
  if (p.published_at || !['luonnos', 'tarkistettavana'].includes(p.status)) return 'Julkaistua tuotetta ei poisteta. Arkistoi se.';
  if (use.offerings > 0) return 'Tuotteella on koulutuskertoja. Arkistoi se.';
  if (use.lockedPrices > 0) return 'Tuotteella on lukittu hinta. Arkistoi se.';
  return null;
}
export function archiveBlock(p: Pick<Product, 'status'>, use: ProductUse): string | null {
  if (p.status === 'arkistoitu') return 'Tuote on jo arkistossa.';
  return use.openOfferings > 0 ? 'Tuotteella on julkaistu, päättymätön koulutuskerta. Peru tai päätä se ensin.' : null;
}

export type ProductForm = {
  pricing: PricingForm;
  name: string; service_key: string; description: string; target_group: string; duration_text: string; delivery_mode: string;
  price_text: string; public_path: string; review_interval_months: string; sales_owner_id: string; production_owner_id: string;
  /** Classification; an empty string means not chosen. */
  category_id: string; focus_area_id: string; delivery_type: string; production_model: string; invoicer: string; netvisor_product_code: string;
};
const NO_CLASS = { category_id: '', focus_area_id: '', delivery_type: '', production_model: '', invoicer: '', netvisor_product_code: '' };
export const emptyForm = (owner: string): ProductForm => ({ pricing: emptyPricing(), name: '', service_key: 'osaaminen', description: '', target_group: '', duration_text: '', delivery_mode: '', price_text: '', public_path: '', review_interval_months: '6', sales_owner_id: owner, production_owner_id: owner, ...NO_CLASS });
export const formOf = (p: Product): ProductForm => ({
  pricing: pricingForm(p.pricing_estimate), name: p.name, service_key: p.service_key, description: p.description ?? '', target_group: p.target_group ?? '', duration_text: p.duration_text ?? '', delivery_mode: p.delivery_mode ?? '',
  price_text: p.price_text ?? '', public_path: p.public_path ?? '', review_interval_months: String(p.review_interval_months), sales_owner_id: p.sales_owner_id, production_owner_id: p.production_owner_id,
  category_id: p.category_id ?? '', focus_area_id: p.focus_area_id ?? '', delivery_type: p.delivery_type ?? '', production_model: p.production_model ?? '', invoicer: p.invoicer ?? '', netvisor_product_code: p.netvisor_product_code ?? '',
});
const PATH = /^(\/\S*|https:\/\/\S+)$/;
/** Client mirror of cat_product_apply: [field id, message] pairs for the first focus and the list. */
export function productErrors(f: ProductForm): [keyof ProductForm, string][] {
  const e: [keyof ProductForm, string][] = [];
  const name = f.name.trim();
  if (name.length < 2) e.push(['name', 'Tuotteen nimi puuttuu']);
  else if (name.length > 200) e.push(['name', 'Tuotteen nimi on liian pitkä (enintään 200 merkkiä)']);
  if (!PRODUCT_AREAS.some(([k]) => k === f.service_key)) e.push(['service_key', 'Valitse palvelualue']);
  if (f.description.trim().length > 4000) e.push(['description', 'Kuvaus on liian pitkä (enintään 4 000 merkkiä)']);
  if (f.target_group.trim().length > 500) e.push(['target_group', 'Kohderyhmä on liian pitkä (enintään 500 merkkiä)']);
  (['duration_text', 'delivery_mode', 'price_text'] as const).forEach(k => { if (f[k].trim().length > 200) e.push([k, 'Kentän enimmäispituus on 200 merkkiä']); });
  const path = f.public_path.trim();
  if (path && (path.length > 300 || !PATH.test(path))) e.push(['public_path', 'Verkkosivun osoite alkaa merkillä / (esim. /osaaminen) tai https://']);
  if (productCodeError(f.netvisor_product_code)) e.push(['netvisor_product_code', productCodeError(f.netvisor_product_code)!]);
  for (const issue of pricingErrors(f.pricing)) e.push(['pricing', issue.label]);
  return e;
}
export const formFields = (f: ProductForm) => ({
  pricing_estimate: pricingValue(f.pricing),
  name: f.name.trim(), service_key: f.service_key, description: f.description.trim(), target_group: f.target_group.trim(), duration_text: f.duration_text.trim(),
  delivery_mode: f.delivery_mode.trim(), price_text: f.price_text.trim(), public_path: f.public_path.trim(), review_interval_months: Number(f.review_interval_months),
  sales_owner_id: f.sales_owner_id, production_owner_id: f.production_owner_id,
  category_id: f.category_id || null, focus_area_id: f.focus_area_id || null, delivery_type: f.delivery_type || null, production_model: f.production_model || null,
  invoicer: f.invoicer || null, netvisor_product_code: f.netvisor_product_code.trim() || null,
});

/** Pause (owner's decision 21.12.2026): no new products and no new product numbers until the confirmed Severa matching list is imported. The database refuses too (CAT_PRODUCT_CREATE_PAUSED). */
export const PRODUCT_CREATION_PAUSED = true;
export const PRODUCT_CREATION_PAUSED_TEXT = 'Uusien tuotteiden perustaminen on pysäytetty, kunnes Severan tuotekoodien täsmäytyslista on vahvistettu. Uusia tuotenumeroita ei anneta sitä ennen.';

const ERRORS: [string, string][] = [
  ['CAT_PRODUCT_CREATE_PAUSED', PRODUCT_CREATION_PAUSED_TEXT],
  ['CAT_PRODUCT_NUMBER_PAUSED', 'Uusia tuotenumeroita ei anneta ennen kuin täsmäytyslista on vahvistettu. Severa-koodia ei voi tyhjentää; vaihda se toiseen Severa-koodiin 1–601.'],
  ['CAT_PRODUCT_PRICING', 'Hinnan tai kannattavuusarvion arvo ei kelpaa. Tarkista summat, prosentit ja osallistujamäärät.'],
  ['CAT_PRODUCT_CODE_RANGE', 'Tuotekoodiksi voi kirjata vain Severassa jo olevan koodin 1–601.'],
  ['CAT_PRODUCT_CODE_TAKEN', 'Tuotekoodi on jo toisella tuotteella. Tarkista koodi Severasta.'],
  ['CAT_PRODUCT_CLASS', 'Luokittelun arvo ei kelpaa. Päivitä sivu ja valitse arvo listasta.'],
  ['CAT_PRODUCT_DENIED', 'Sinulla ei ole oikeutta muokata tuoteluetteloa.'],
  ['CAT_PRODUCT_RPC_REQUIRED', 'Tätä tietoa muutetaan vain tuoteluettelon toiminnoilla.'],
  ['CAT_PRODUCT_NOT_FOUND', 'Tuotetta ei löytynyt. Päivitä sivu.'],
  ['CAT_PRODUCT_STALE', 'Joku muu muutti tuotetta sillä välin. Päivitä sivu ja tee muutos uudelleen.'],
  ['CAT_PRODUCT_ARCHIVED', 'Tuote on arkistossa. Palauta se ensin.'],
  ['CAT_PRODUCT_NAME', 'Tuotteen nimen pituus on 2–200 merkkiä.'],
  ['CAT_PRODUCT_AREA', 'Valitse palvelualue.'],
  ['CAT_PRODUCT_TOO_LONG', 'Jokin teksti on liian pitkä.'],
  ['CAT_PRODUCT_PATH', 'Verkkosivun osoite alkaa merkillä / tai https://.'],
  ['CAT_PRODUCT_INTERVAL', 'Tarkistusväli ei kelpaa.'],
  ['CAT_PRODUCT_SITE_PAGE', 'Verkkosivun tuotteelle ei tehdä hintoja, koulutuskertoja tai julkaisua, eikä sitä poisteta.'],
  ['CAT_PRODUCT_NOT_DRAFT', 'Vain julkaisematon luonnos voidaan poistaa. Arkistoi tuote.'],
  ['CAT_PRODUCT_HAS_OFFERINGS', 'Tuotteella on koulutuskertoja. Arkistoi se.'],
  ['CAT_PRODUCT_HAS_OFFERS', 'Tuote on liitetty tarjouksiin. Arkistoi se, niin tarjoushistoria säilyy.'],
  ['CAT_PRODUCT_PRICE_LOCKED', 'Tuotteella on lukittu hinta. Arkistoi se.'],
  ['CAT_PRODUCT_OPEN_OFFERINGS', 'Tuotteella on julkaistu, päättymätön koulutuskerta. Peru tai päätä se ensin.'],
  ['CAT_PRODUCT_KIND_LOCKED', 'Tuotteen tyyppiä ei voi vaihtaa.'],
  ['Vastuuhenkilöllä on oltava', 'Vastuuhenkilöllä on oltava työtilan käyttöoikeus.'],
];
/** Plain-language text for a server refusal. */
export const productError = (message: string) => ERRORS.find(([code]) => message.includes(code))?.[1] ?? 'Tallennus ei onnistunut. Yritä uudelleen.';

// ---- AI-assisted import: the model only proposes field values with their source quotes ----
export const PRODUCT_IMPORT_FIELDS = ['name', 'description', 'target_group', 'duration_text', 'delivery_mode', 'price_text', 'service_key'] as const;
export type ProductImportKey = typeof PRODUCT_IMPORT_FIELDS[number];
export type ProductProposal = Record<ProductImportKey, { value: string | null; quote: string | null; confidence: 'varma' | 'epavarma' }>;
export const PRODUCT_FIELD_LABELS: Record<ProductImportKey, string> = { name: 'Tuotteen nimi', description: 'Kuvaus', target_group: 'Kohderyhmä', duration_text: 'Kesto', delivery_mode: 'Toteutustapa', price_text: 'Hintatieto', service_key: 'Palvelualue' };
const LIMITS: Record<ProductImportKey, number> = { name: 200, description: 4000, target_group: 500, duration_text: 200, delivery_mode: 200, price_text: 200, service_key: 20 };

/**
 * Normalises a raw model proposal: missing or invalid values become empty, an unknown service area is
 * dropped, and a value whose quote is not found in the source text is marked uncertain without a quote.
 */
export function normalizeProductProposal(raw: unknown, source: string): ProductProposal {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, { value?: unknown; quote?: unknown; confidence?: unknown } | undefined>;
  const out = {} as ProductProposal;
  for (const key of PRODUCT_IMPORT_FIELDS) {
    const r = obj[key];
    let value = r && typeof r.value === 'string' && r.value.trim() ? r.value.trim().slice(0, LIMITS[key]) : null;
    let quote = r && typeof r.quote === 'string' && r.quote.trim() ? r.quote.trim().slice(0, 300) : null;
    let confidence: 'varma' | 'epavarma' = r?.confidence === 'varma' ? 'varma' : 'epavarma';
    if (key === 'service_key' && value && !PRODUCT_AREAS.some(([k]) => k === value)) value = null;
    if (value === null) { quote = null; confidence = 'epavarma'; }
    else if (!quoteInSource(quote, source)) { quote = null; confidence = 'epavarma'; }
    out[key] = { value, quote, confidence };
  }
  return out;
}
/** Prefills the add form from a proposal; the person still reviews and saves it as a draft. */
export function proposalToForm(p: ProductProposal, owner: string): ProductForm {
  const f = emptyForm(owner);
  return { ...f, name: p.name.value ?? '', description: p.description.value ?? '', target_group: p.target_group.value ?? '', duration_text: p.duration_text.value ?? '',
    delivery_mode: p.delivery_mode.value ?? '', price_text: p.price_text.value ?? '', service_key: p.service_key.value ?? f.service_key };
}

/** How a product is already used; decides delete vs. archive. */
export function productUse(productId: string, offerings: { product_id: string; status: string; ends_at: string }[], prices: { product_id: string; locked_at: string | null }[], now: Date): ProductUse {
  const own = offerings.filter(o => o.product_id === productId);
  return {
    offerings: own.length,
    openOfferings: own.filter(o => o.status === 'julkaistu' && Date.parse(o.ends_at) > now.getTime()).length,
    lockedPrices: prices.filter(v => v.product_id === productId && v.locked_at).length,
  };
}
export const productHref = (id: string) => `/admin/kurssiluettelo?tuote=${encodeURIComponent(id)}`;
export const fiDate = (iso: string) => new Intl.DateTimeFormat('fi-FI', { timeZone: 'Europe/Helsinki', day: 'numeric', month: 'numeric', year: 'numeric' }).format(new Date(iso));
