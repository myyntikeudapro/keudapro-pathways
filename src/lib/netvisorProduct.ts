// Plain-language texts for the product code check, the number approval and creating a product in Netvisor.
import type { ProductBlocker, ProductDraft } from '../../supabase/functions/_shared/netvisor/product';

export type ProductState = 'unavailable' | 'no_code' | 'free' | 'match' | 'other_name' | 'duplicate' | 'linked' | 'linked_missing';
export type ProductStatus = {
  outcome?: string; state?: ProductState; environment: string; organisation: string; transferOpen: boolean; isAdmin: boolean;
  product?: { id: string; name: string; code: string | null; severa: boolean; archived: boolean };
  netvisorName?: string | null; proposal?: string | null;
  create?: { draft: ProductDraft; blockers: ProductBlocker[]; hash: string; pending: boolean } | null;
  linkOffer?: { name: string; hash: string } | null;
};

/** What the check found, in the words of the person deciding. `tone` warn means someone has to act. */
export function productStateText(s: ProductStatus): { tone: 'ok' | 'info' | 'warn'; text: string } {
  const code = s.product?.code ?? ''; const nv = s.netvisorName ? `”${s.netvisorName}”` : '';
  switch (s.state) {
    case 'no_code': return { tone: 'warn', text: s.proposal ? `Tuotteella ei ole vielä tuotekoodia. Seuraava vapaa numero sekä työtilassa että Netvisorissa on ${s.proposal}.` : 'Tuotteella ei ole tuotekoodia.' };
    case 'free': return s.product?.severa
      ? { tone: 'warn', text: `Netvisorista ei löydy tuotetta koodilla ${code}. Severan koodin pitäisi olla jo Netvisorissa: tarkista koodi.` }
      : { tone: 'info', text: `Koodi ${code} on vapaa Netvisorissa. Tuote perustetaan Netvisoriin hyväksynnälläsi ennen ensimmäistä laskua.` };
    case 'match': return { tone: 'ok', text: `Netvisorissa on tuote koodilla ${code} samalla nimellä.` };
    case 'other_name': return s.product?.severa
      ? { tone: 'info', text: `Netvisorissa koodilla ${code} on nimike ${nv}. Nimi poikkeaa työtilan tuotteesta: varmista, että koodi on oikea.` }
      : { tone: 'warn', text: `Koodi ${code} on Netvisorissa jo toisen nimikkeen käytössä (${nv}).${s.proposal ? ` Ehdotus: vaihda koodiksi ${s.proposal}.` : ''} Jos kyse on samasta tuotteesta, vahvista se.` };
    case 'duplicate': return { tone: 'warn', text: `Netvisorissa on useita tuotteita koodilla ${code}. Korjaa päällekkäisyys Netvisorissa.` };
    case 'linked': return { tone: 'ok', text: `Tuote on Netvisorissa koodilla ${code}${nv ? ` (${nv})` : ''}.` };
    case 'linked_missing': return { tone: 'warn', text: `Tuote on kirjattu perustetuksi koodilla ${code}, mutta sitä ei enää löydy Netvisorista. Tarkista tuote Netvisorissa.` };
    default: return { tone: 'warn', text: 'Netvisoriin ei saatu yhteyttä, joten koodia ei voitu tarkistaa. Yritä hetken kuluttua uudelleen.' };
  }
}

export function productBlockerText(b: ProductBlocker): string {
  switch (b) {
    case 'NO_NAME': return 'Tuotteen nimi puuttuu.';
    case 'NO_CODE': return 'Tuotteella ei ole tuotekoodia. Hyväksy ensin koodi.';
    case 'NOT_NEW_CODE': return 'Vain uuden numeron (602 alkaen) saanut tuote perustetaan Netvisoriin. Koodit 1–601 ovat siellä jo.';
    case 'NO_GROUP': return 'Anna tuoteryhmä, johon tuote kuuluu Netvisorissa.';
    case 'KEUDA_INVOICES': return 'Tuotteen laskuttaa Keuda kuntayhtymä, ei KeudaPRO.';
    case 'ARCHIVED': return 'Tuote on arkistoitu.';
  }
}
