// Customer framework agreements (puitesopimukset): a locked price list and delivery model that the customer
// calls off as ordinary orders. Display and client-side checks only – the crm_framework_* functions decide.
export type Framework = {
  id: string; organization_id: string; name: string; contract_ref: string | null; valid_from: string | null; valid_to: string | null;
  status: 'luonnos' | 'voimassa' | 'paattynyt'; sales_owner_id: string; production_owner_id: string; service_key: string;
  vat_basis: string | null; vat_rate: number | null; vat_reason: string | null; terms: string | null; payment_terms: string | null; billing_mode: string | null;
  model: { duration?: string; delivery?: string; participants?: string; programme?: string }; cap_amount: number | null; cap_quantity: number | null;
  estimated_value: number | null; note: string | null; source_offer_version_id: string | null; updated_at: string;
  /** Optional Severa project numbers; one agreement may carry several, each number belongs to one agreement. */
  severa_numbers?: string[];
};
export type FrameworkPrice = { framework_id: string; version_no: number; valid_from: string | null; line_no: number; description: string; unit: string; unit_price: number };
export type FrameworkOrder = { id: string; framework_id: string; lead_id: string | null; total_net: number; quantity: number; starts_on: string; ends_on: string; cancelled_at: string | null; framework_exception: string | null; framework_price_version: number | null };

export const FRAMEWORK_STATUS: Record<Framework['status'], string> = { luonnos: 'Luonnos', voimassa: 'Voimassa', paattynyt: 'Päättynyt' };
export const VAT_OPTIONS: [string, string, number | null][] = [['yleinen', 'Yleinen verokanta 25,5 %', 25.5], ['koulutus_veroton', 'Veroton koulutuspalvelu 0 %', 0], ['kaannetty', 'Käännetty verovelvollisuus 0 %', 0], ['muu', 'Muu', null]];
export const frameworkHref = (id?: string) => `/admin/tuotanto?${new URLSearchParams({ osio: 'puitesopimukset', ...(id ? { puite: id } : {}) })}`;
/** "1452, 1533" → ['1452', '1533']: split on commas, semicolons and whitespace, trimmed, without repeats. */
export const parseSeveraNumbers = (raw: string): string[] => [...new Set(raw.split(/[\s,;]+/).map(s => s.trim()).filter(Boolean))];
/** Client-side gap for the Severa number field, or null; the server repeats the limits and decides uniqueness. */
export const severaNumbersGap = (raw: string): string | null => { const n = parseSeveraNumbers(raw); return n.length > 10 ? 'Enintään 10 Severa-numeroa' : n.some(x => x.length > 30) ? 'Severa-numero on liian pitkä' : null; };
export const helsinkiDay = (d: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki' }).format(d);
/** "1 250,50" or "1250.5" → 1250.5; empty or invalid → null. */
export function parseAmount(raw: string): number | null {
  const t = raw.replace(/[\s\u00a0€]/g, '').replace(',', '.');
  if (!t || !/^\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

/** The price list in force on a training's first day: the newest version that has started, else the first one. */
export function priceVersionFor(prices: FrameworkPrice[], day: string): number | null {
  if (!prices.length) return null;
  const started = prices.filter(p => p.valid_from && p.valid_from <= day).map(p => p.version_no);
  return started.length ? Math.max(...started) : Math.min(...prices.map(p => p.version_no));
}
export const priceLines = (prices: FrameworkPrice[], version: number | null) => prices.filter(p => p.version_no === version).sort((a, b) => a.line_no - b.line_no);

/** What still has to be filled in before the agreement can be marked as in force (mirrors crm_framework_set_status). */
export function activationGaps(f: Framework, prices: FrameworkPrice[], hasBusinessId: boolean): string[] {
  const gaps: string[] = [];
  if (!hasBusinessId) gaps.push('Asiakkaalta puuttuu Y-tunnus');
  if (!f.valid_from || !f.valid_to) gaps.push('Voimassaolon alku- ja loppupäivä');
  const vatOk = f.vat_basis && f.vat_rate !== null && (f.vat_basis !== 'yleinen' || Number(f.vat_rate) === 25.5) && (!['koulutus_veroton', 'kaannetty'].includes(f.vat_basis) || Number(f.vat_rate) === 0) && (f.vat_basis === 'yleinen' || !!f.vat_reason?.trim());
  if (!vatOk) gaps.push(f.vat_basis && f.vat_basis !== 'yleinen' && !f.vat_reason?.trim() ? 'ALV-käsittelyn peruste' : 'ALV-käsittely');
  if (!f.terms?.trim()) gaps.push('Sopimusehdot');
  if (!f.payment_terms?.trim()) gaps.push('Maksuehto');
  if (!prices.some(p => p.version_no === 1)) gaps.push('Vähintään yksi hinnaston rivi');
  return gaps;
}

export type FrameworkSummary = { orders: number; orderedAmount: number; orderedQuantity: number; deliveredAmount: number; deliveredOrders: number; remainingAmount: number | null; remainingQuantity: number | null };
/** Ordered and delivered totals of the agreement; cancelled orders count for nothing. One calculation for the list, the card and the customer card. */
export function frameworkSummary(f: Framework, orders: FrameworkOrder[], deliveredOrderIds: ReadonlySet<string> = new Set()): FrameworkSummary {
  const live = orders.filter(o => o.framework_id === f.id && !o.cancelled_at);
  const sum = (xs: FrameworkOrder[], k: 'total_net' | 'quantity') => Math.round(xs.reduce((s, o) => s + Number(o[k] ?? 0), 0) * 100) / 100;
  const delivered = live.filter(o => deliveredOrderIds.has(o.id));
  const orderedAmount = sum(live, 'total_net'); const orderedQuantity = sum(live, 'quantity');
  return { orders: live.length, orderedAmount, orderedQuantity, deliveredAmount: sum(delivered, 'total_net'), deliveredOrders: delivered.length,
    remainingAmount: f.cap_amount === null ? null : Math.round((Number(f.cap_amount) - orderedAmount) * 100) / 100,
    remainingQuantity: f.cap_quantity === null ? null : Math.round((Number(f.cap_quantity) - orderedQuantity) * 100) / 100 };
}

/** Reasons a new call-off order needs a written justification: dates outside the agreement or the cap exceeded. */
export function orderWarnings(f: Framework, summary: FrameworkSummary, draft: { starts_on: string; ends_on: string; amount: number; quantity: number }): string[] {
  const out: string[] = [];
  if (draft.starts_on && f.valid_from && draft.starts_on < f.valid_from) out.push('Koulutus alkaa ennen puitesopimuksen voimassaoloa');
  if (draft.ends_on && f.valid_to && draft.ends_on > f.valid_to) out.push('Koulutus päättyy puitesopimuksen voimassaolon jälkeen');
  if (summary.remainingAmount !== null && draft.amount > summary.remainingAmount) out.push('Tilaus ylittää puitesopimuksen enimmäisarvon');
  if (summary.remainingQuantity !== null && draft.quantity > summary.remainingQuantity) out.push('Tilaus ylittää puitesopimuksen enimmäismäärän');
  return out;
}

/** Days until the agreement ends when that is within 90 days; null otherwise or when it is not in force. */
export function endingSoon(f: Framework, today: string): number | null {
  if (f.status !== 'voimassa' || !f.valid_to) return null;
  const days = Math.round((Date.parse(f.valid_to) - Date.parse(today)) / 86400000);
  return days <= 90 ? days : null;
}

const ERRORS: Record<string, string> = {
  FRAMEWORK_DENIED: 'Sinulla ei ole oikeutta muokata puitesopimuksia.', FRAMEWORK_STALE: 'Joku muu muutti puitesopimusta. Päivitä näkymä ja tee muutos uudelleen.',
  FRAMEWORK_LOCKED: 'Voimassa olevan puitesopimuksen ehtoja ja hinnastoa ei voi muuttaa. Tee hinnanmuutos uutena hinnastona.',
  FRAMEWORK_NAME: 'Anna puitesopimukselle nimi (2–200 merkkiä).', FRAMEWORK_DATES: 'Tarkista voimassaolon päivät.', FRAMEWORK_OWNER: 'Vastuuhenkilöllä ei ole työtilan oikeuksia.',
  FRAMEWORK_CUSTOMER_REQUIRED: 'Valitse asiakas asiakasrekisteristä.', FRAMEWORK_BUSINESS_ID: 'Asiakkaalta puuttuu Y-tunnus. Lisää se asiakaskortilla.',
  FRAMEWORK_VAT: 'Tarkista ALV-käsittely ja sen peruste.', FRAMEWORK_TERMS: 'Sopimusehdot ja maksuehto puuttuvat.', FRAMEWORK_PRICES_REQUIRED: 'Lisää hinnastoon vähintään yksi rivi.',
  FRAMEWORK_PRICES_INVALID: 'Tarkista hinnaston rivit: kuvaus ja hinta euroina.', FRAMEWORK_PRICE_DATE: 'Uuden hinnaston alkamispäivän on oltava edellistä myöhempi.',
  FRAMEWORK_SEVERA_TAKEN: 'Severa-numero on jo toisella puitesopimuksella.', FRAMEWORK_SEVERA_INVALID: 'Tarkista Severa-numerot: enintään 10 numeroa, kukin enintään 30 merkkiä.',
  FRAMEWORK_NOT_ACTIVE: 'Puitesopimus ei ole voimassa.', FRAMEWORK_NOT_DRAFT: 'Vain luonnoksen, josta ei ole tilattu, voi poistaa.',
  FRAMEWORK_OFFER_NOT_APPROVED: 'Tarjouksella ei ole asiakkaan hyväksymää versiota.', FRAMEWORK_PRICES_CHANGED: 'Hinnasto vaihtui valitulle päivälle. Tarkista rivit ja tallenna uudelleen.',
  FRAMEWORK_OUTSIDE_VALIDITY: 'Päivät ovat puitesopimuksen voimassaolon ulkopuolella. Kirjoita perustelu.', FRAMEWORK_CAP_EXCEEDED: 'Tilaus ylittää puitesopimuksen katon. Kirjoita perustelu.',
  FRAMEWORK_ORDER_TITLE: 'Anna koulutukselle nimi.', ORDER_DATES_INVALID: 'Tarkista koulutuksen päivät.', CONTACT_EMAIL_REQUIRED: 'Tilaajan yhteyshenkilöltä puuttuu sähköposti. Tarjous ja tilaus vaativat sen: lisää osoite henkilökortilla tai valitse toinen yhteyshenkilö.', CONTACT_NOT_LINKED: 'Valitse tilaajan yhteyshenkilö.',
  ORDER_APPROVAL_REQUIRED: 'Kirjaa asiakkaan tilausvahvistuksen tapa ja viite.', ORDER_LINES_REQUIRED: 'Valitse vähintään yksi hinnaston rivi.', ORDER_LINE_INVALID: 'Tarkista rivien määrät.',
  AMOUNT_REQUIRED: 'Tilauksen arvon on oltava yli 0 €.', BUYER_BUSINESS_ID_REQUIRED: 'Asiakkaalta puuttuu Y-tunnus.', INVALID_ACCOUNT_OWNER: 'Myynnin vastuuhenkilöllä ei ole työtilan oikeuksia.',
};
export function frameworkError(message: string | undefined): string {
  const code = Object.keys(ERRORS).find(k => message?.includes(k));
  return code ? ERRORS[code] : 'Tallennus epäonnistui. Päivitä näkymä ja yritä uudelleen.';
}
