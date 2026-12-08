import type { Contract } from './orderReview';

export const DELIVERY_FIELDS = [
  ['participants', 'Osallistujamäärä / arvio', 'Osallistujia'],
  ['target_group', 'Kohderyhmä', 'Kohderyhmä'],
  ['preferred_timing', 'Ajankohtatoive (ei vahvistettu aika)', 'Toivottu ajankohta'],
  ['schedule', 'Sovitut päivät ja kellonajat', 'Päivät ja kellonajat'],
  ['location', 'Paikka ja tilatoiveet', 'Paikka ja tilat'],
  ['trainer_wish', 'Kouluttajatoive (ei varaus)', 'Kouluttajatoive'],
  ['goals', 'Tarve ja tavoite', 'Tavoite'],
  ['other_requests', 'Muut toteutustoiveet', 'Muut toiveet'],
] as const;
export type DeliveryKey = typeof DELIVERY_FIELDS[number][0];
export type DeliveryDetails = Record<DeliveryKey, string>;
export type OfferDocument = { description: string; details: DeliveryDetails };

/** Legacy imports have labelled header lines, then a multiline Sisältö section. Never strip arbitrary prose. */
export function readOfferDocument(content: string | null, stored?: Partial<DeliveryDetails> | null): OfferDocument {
  const text = content ?? '';
  const split = /(?:^|\n)\s*Sisältö:\s*\n/.exec(text);
  const header = split ? text.slice(0, split.index) : text;
  const details = Object.fromEntries(DELIVERY_FIELDS.map(([key, , label]) => {
    const line = header.split('\n').find(l => l.trim().startsWith(`${label}:`));
    return [key, stored?.[key] ?? (line ? line.slice(line.indexOf(':') + 1).trim() : '')];
  })) as DeliveryDetails;
  // Remove only recognised detail lines; service/duration/delivery metadata remain editable in the description.
  const cleanHeader = header.split('\n').filter(l => !DELIVERY_FIELDS.some(([, , label]) => l.trim().startsWith(`${label}:`))).join('\n').trim();
  const body = split ? text.slice(split.index + split[0].length).trim() : '';
  return { description: [cleanHeader, body ? `Sisältö:\n${body}` : ''].filter(Boolean).join('\n\n'), details };
}

/** Mirror structured details in the contractual content so existing order/programme readers stay consistent. */
export function writeOfferDocument(doc: OfferDocument): string {
  const text = doc.description.trim();
  const lines = DELIVERY_FIELDS.filter(([k]) => doc.details[k].trim()).map(([k, , label]) => `${label}: ${doc.details[k].replace(/\s+/g, ' ').trim()}`).join('\n');
  const split = /(?:^|\n)Sisältö:\s*\n/.exec(text);
  if (split) {
    const header = text.slice(0, split.index).trim();
    const body = text.slice(split.index + split[0].length).trim();
    return [header, lines, body ? `\nSisältö:\n${body}` : ''].filter(Boolean).join('\n');
  }
  return lines ? `${lines}\n\nSisältö:\n${text}` : text;
}
export function editedContract(c: Contract, doc: OfferDocument): Contract {
  return { ...c, content: writeOfferDocument(doc), amount: c.lines.reduce((sum, l) => sum + l.quantity * l.unit_price, 0) };
}
export function changedFields<T extends Record<string, string>>(before: T, after: T) {
  return (Object.keys(before) as (keyof T)[]).filter(k => before[k] !== after[k]);
}
/** Only empty, untouched fields can receive an upstream value automatically. */
export function upstreamDefaults<T extends Record<string, string>>(current: T, source: T, touched: ReadonlySet<keyof T>): T {
  return Object.fromEntries(Object.keys(current).map(k => [k, !current[k] && !touched.has(k) ? source[k] : current[k]])) as T;
}
export const offerEditError = (e: unknown) => {
  const m = e && typeof e === 'object' && 'message' in e ? String(e.message) : '';
  if (m.includes('OFFER_CHANGED')) return 'Tarjousta muutettiin toisaalla. Kopioi omat muutoksesi talteen ja lataa kortti uudelleen.';
  if (m.includes('OFFER_APPROVED')) return 'Versio on jo hyväksytty. Tee siitä muutosversio.';
  if (m.includes('OFFER_EDIT_FORBIDDEN')) return 'Sinulla ei ole oikeutta muuttaa tätä tarjousta.';
  if (m.includes('OP_KEY_REUSED')) return 'Tämä tallennus on jo tehty eri tiedoilla. Lataa kortti uudelleen.';
  return m && !/^[A-Z_]+$/.test(m) ? m : 'Tallennus epäonnistui. Muutoksesi ovat edelleen lomakkeella.';
};
