// Reads the VAT rates in force from the Finnish Tax Administration's public rate page. Pure: no network, no Deno APIs.
// The page has no machine-readable feed, so the section headings are read and anything unexpected returns null:
// a person then checks the page; nothing is ever guessed.
export const VERO_RATES_URL = 'https://www.vero.fi/yritykset-ja-yhteisot/verot-ja-maksut/arvonlisaverotus/arvonlisaveroprosentit/';
export type VatRate = { rate: number; kind: 'yleinen' | 'alennettu' };

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;|\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
export function parseVeroRates(html: string): VatRate[] | null {
  if (html.length > 2_000_000) return null;
  const out: VatRate[] = [];
  for (const m of html.matchAll(/<h[1-4][^>]*>([\s\S]{0,400}?)<\/h[1-4]>/gi)) {
    const h = text(m[1]).match(/^(?:\d+\.\s*)?(Yleinen|Alennettu) verokanta:? (\d{1,2}(?:,\d{1,2})?) ?%$/i);
    if (!h) continue;
    const rate = Number(h[2].replace(',', '.'));
    if (!(rate > 0 && rate < 100) || out.some(r => r.rate === rate)) return null;
    out.push({ rate, kind: h[1].toLowerCase() === 'yleinen' ? 'yleinen' : 'alennettu' });
  }
  if (out.length < 1 || out.length > 6 || out.filter(r => r.kind === 'yleinen').length !== 1) return null;
  return out.sort((a, b) => b.rate - a.rate);
}
/** Stable text of what the admin was shown, so the rates confirmed are the rates read again at that moment. */
export const ratesFingerprint = (rates: VatRate[]) => JSON.stringify(rates.map(r => [r.rate, r.kind]));
/** True when the two sets differ in any rate or kind. */
export function ratesDiffer(a: VatRate[], b: VatRate[]) {
  const key = (r: VatRate) => `${r.rate}|${r.kind}`;
  const x = new Set(a.map(key)); const y = new Set(b.map(key));
  return x.size !== y.size || [...x].some(k => !y.has(k));
}
