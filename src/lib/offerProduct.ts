// Offer ↔ product register link. The link is not contract content: it never fills or changes prices,
// and the database functions (crm_offer_set_product, crm_offer_create_product_draft) own every write.
export type OfferHistoryLine = { description: string; quantity: number | string; unit_price: number | string };
export type OfferHistoryRow = {
  offer_id: string; lead_id: string; title: string; status: string; lead_status: string | null; created_at: string;
  amount: number | string | null; customer: string | null; approved_at: string | null; starts_on: string | null;
  participants: string | null; duration: string | null; delivery_mode: string | null; lines: OfferHistoryLine[];
};
export type ProductOption = { id: string; name: string; status: string; listing_kind: string };

/** Net total shown on the product card and the offer row: the price lines, or the offer's own sum when it has no lines. */
export function historyNet(row: Pick<OfferHistoryRow, 'amount' | 'lines'>): number {
  if (row.lines?.length) return Math.round(row.lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unit_price), 0) * 100) / 100;
  return Number(row.amount ?? 0);
}

/** One word for how the offer ended: a withdrawn offer and a lost customer win over the offer's own state. */
export function offerOutcome(status: string, leadStatus: string | null): string {
  if (status === 'withdrawn') return 'Peruttu';
  if (status === 'accepted') return 'Voitettu';
  if (leadStatus === 'ei jatkoon') return 'Hävitty';
  return status === 'sent' ? 'Lähetetty' : 'Luonnos';
}

/** Products offered while typing: archived ones never, drafts included, best name match first. */
export function productMatches(products: ProductOption[], query: string, limit = 8): ProductOption[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  return products.filter(p => p.status !== 'arkistoitu' && p.name.toLowerCase().includes(q))
    .sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)) || a.name.localeCompare(b.name, 'fi'))
    .slice(0, limit);
}

/** Summary of earlier offers for one product, leaving out the offer being edited. */
export function historySummary(rows: OfferHistoryRow[], exceptOfferId?: string) {
  const others = rows.filter(r => r.offer_id !== exceptOfferId);
  const nets = others.map(historyNet).filter(n => n > 0);
  return { others, count: others.length, won: others.filter(r => r.status === 'accepted').length, min: nets.length ? Math.min(...nets) : null, max: nets.length ? Math.max(...nets) : null };
}

const ERRORS: [string, string][] = [
  ['CRM_OFFER_PRODUCT_DENIED', 'Sinulla ei ole oikeutta liittää tuotetta tarjoukseen.'],
  ['CRM_OFFER_PRODUCT_PERSONAL', 'Henkilökohtaisen muutosturva-asian tarjousta ei liitetä tuoteluetteloon.'],
  ['CRM_OFFER_PRODUCT_NOT_FOUND', 'Tuotetta ei löytynyt. Päivitä näkymä.'],
  ['CRM_OFFER_PRODUCT_ARCHIVED', 'Tuote on arkistossa. Palauta se tuoteluettelossa tai valitse toinen.'],
  ['CRM_OFFER_NOT_FOUND', 'Tarjousta ei löytynyt. Päivitä näkymä.'],
  ['CAT_PRODUCT_NAME', 'Tuotteen nimen pituus on 2–200 merkkiä.'],
  ['CAT_PRODUCT_CREATE_PAUSED', 'Uusien tuotteiden perustaminen on pysäytetty, kunnes Severan tuotekoodien täsmäytyslista on vahvistettu. Liitä tarjous olemassa olevaan tuotteeseen.'],
];
export const offerProductError = (message: string) => ERRORS.find(([code]) => message.includes(code))?.[1] ?? 'Tuotteen tallennus ei onnistunut. Päivitä näkymä ja yritä uudelleen.';
