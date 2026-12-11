import { supabase } from '@/integrations/supabase/client';
import { normalizeBusinessId } from './customerLink';

/** Company facts from the public PRH/YTJ open data register, fetched by the staff-only ytj-lookup function. */
export type RegistryCompany = {
  businessId: string; name: string; companyForm: string | null; businessLine: string | null;
  street: string | null; postalCode: string | null; city: string | null; website: string | null;
  status: string; active: boolean;
};

async function call(body: Record<string, string>): Promise<any> {
  const { data, error } = await supabase.functions.invoke('ytj-lookup', { body });
  if (error) {
    let code = 'REGISTRY_UNAVAILABLE';
    try { const j = await (error as any).context?.json?.(); if (j?.error) code = String(j.error); } catch { /* keep default */ }
    throw new Error(code);
  }
  return data;
}

/** One company by business ID. With organizationId the server re-fetches and stores the snapshot on that customer. */
export async function registryByBusinessId(businessId: string, organizationId?: string): Promise<{ company: RegistryCompany; stored: boolean }> {
  const bid = normalizeBusinessId(businessId);
  if (!bid) throw new Error('INVALID_BUSINESS_ID');
  return call(organizationId ? { businessId: bid, organizationId } : { businessId: bid });
}
export async function registryByName(name: string): Promise<RegistryCompany[]> {
  return ((await call({ name: name.trim() }))?.companies ?? []) as RegistryCompany[];
}
/** A valid business ID searches by ID; anything else of 3+ characters searches by name. */
export async function searchRegistry(query: string): Promise<RegistryCompany[]> {
  const bid = normalizeBusinessId(query);
  if (bid) {
    try { return [(await registryByBusinessId(bid)).company]; }
    catch (e) { if ((e as Error).message === 'NOT_FOUND') return []; throw e; }
  }
  return query.trim().length >= 3 ? registryByName(query) : [];
}

/** What a lookup button searches with: a valid business ID wins, otherwise a name of 3+ characters, otherwise nothing. */
export const registryLookupTerm = (name: string, businessId: string) => {
  const bid = normalizeBusinessId(businessId);
  if (bid) return bid;
  const n = name.trim();
  return n.length >= 3 ? n : '';
};

const MESSAGES: Record<string, string> = {
  NOT_FOUND: 'Tätä Y-tunnusta ei löytynyt kaupparekisteristä, arvonlisäverorekisteristä eikä julkishallinnon organisaatioista, joten tiedot pysyvät käsin syötettyinä.',
  INVALID_BUSINESS_ID: 'Y-tunnus ei ole kelvollinen (muoto 1234567-8 ja tarkistusnumero).',
  REGISTRY_UNAVAILABLE: 'Virallinen yritysrekisteri ei vastaa juuri nyt. Voit jatkaa syöttämällä tiedot käsin ja päivittää ne myöhemmin asiakaskortilta.',
  BUSINESS_ID_MISMATCH: 'Asiakkaan Y-tunnus on muuttunut. Avaa kortti uudelleen.',
  ORGANIZATION_NOT_FOUND: 'Asiakasta ei löytynyt.',
  STORE_FAILED: 'Rekisteritietojen tallennus epäonnistui. Yritä uudelleen asiakaskortilta.',
};
export const registryErrorText = (e: unknown) => MESSAGES[(e as Error)?.message] ?? MESSAGES.REGISTRY_UNAVAILABLE;

export const registryAddress = (c: { street?: string | null; postalCode?: string | null; city?: string | null }) =>
  [c.street, [c.postalCode, c.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');

/** No hit is not an error: small associations without VAT registration are in none of the sources and are saved by hand. */
export const registryEmptyText = (query: string) => normalizeBusinessId(query)
  ? 'Tätä Y-tunnusta ei löytynyt kaupparekisteristä, arvonlisäverorekisteristä eikä julkishallinnon organisaatioista. Näin käy esimerkiksi yhdistykselle, joka ei ole arvonlisäverovelvollinen. Voit tallentaa organisaation käsin syötetyllä nimellä ja Y-tunnuksella.'
  : 'Ei osumia tällä nimellä. Kaupungit, kunnat, valtion virastot ja muut julkiset organisaatiot löytyvät vain Y-tunnuksella, joten hae niitä Y-tunnuksella.';
export const REGISTRY_MANUAL_NOTE = 'Tiedot syötetty käsin, ei rekisterivahvistusta.';
