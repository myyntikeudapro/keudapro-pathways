// Plain-language texts for the Netvisor invoice preview and transfer (netvisor-invoice function).
import type { InvoiceBlocker, InvoiceDraft } from '../../supabase/functions/_shared/netvisor/invoice';
import type { CustomerAddress, CustomerBlocker, CustomerDraft } from '../../supabase/functions/_shared/netvisor/customer';

export type NetvisorTransferRow = { id: string; state: 'pending' | 'verified' | 'manual_review'; reference: string; netvisor_key: string | null; netvisor_invoice_number: string | null; last_error: string | null; created_at: string; verified_at: string | null; environment: string };
export type NetvisorPreview = {
  invoice: InvoiceDraft; blockers: InvoiceBlocker[]; hash: string; version: number; transferOpen: boolean; isAdmin: boolean; environment: string; organisation: string;
  candidates: { key: string; code: string; name: string }[]; missingProducts: string[];
  /** What Netvisor calls each product code on the invoice; null when the code is missing or not unique there. */
  products?: { code: string; name: string | null }[]; transfer: NetvisorTransferRow | null; error?: string;
  /** Present only when Netvisor has no customer with the payer's business ID. */
  customerCreate?: { draft: CustomerDraft; blockers: CustomerBlocker[]; addresses: CustomerAddress[]; hash: string; pending: boolean } | null;
};
export type NetvisorActionResult = { outcome?: string; reference?: string; invoiceNumber?: string | null; error?: string | null; mismatches?: string[]; blockers?: InvoiceBlocker[]; customerCode?: string | null; code?: string | null };

export const TRANSFER_CLOSED_TEXT = 'Oikeiden laskujen siirto on vielä suljettu. Se avataan, kun oikean laskutusyrityksen Netvisor-tunnukset ja vahvistetut tuotekoodit ovat käytössä.';

export function blockerText(b: InvoiceBlocker, p?: Pick<NetvisorPreview, 'missingProducts' | 'invoice'>): string {
  switch (b) {
    case 'PERSONAL_CASE': return 'Henkilökohtaista muutosturva-asiaa ei laskuteta työtilasta.';
    case 'NO_PROJECT_NUMBER': return 'Projektinumero puuttuu. Lasku tarvitsee projektinumeron.';
    case 'NO_BUSINESS_ID': return 'Asiakkaalta puuttuu suomalainen Y-tunnus. Lisää se asiakaskortille.';
    case 'VAT_NOT_STANDARD': return 'Tilauksen ALV-käsittely ei ole tavallinen kotimaan myynti (veroton tai käännetty verovelvollisuus). Tee tämä lasku Netvisorissa käsin.';
    case 'VAT_RATE_NOT_ACTIVE': return 'Laskurivin ALV-kanta ei ole voimassa olevien verokantojen joukossa. Valitse riville voimassa oleva kanta.';
    case 'KEUDA_INVOICES': return 'Tuotteen laskuttaa Keuda kuntayhtymä, ei KeudaPRO.';
    case 'NO_PRODUCT_CODE': return 'Tuotekoodi puuttuu. Liitä tilaus tuotteeseen, jolla on tuotekoodi, tai hyväksy tuotteelle koodi alla.';
    case 'INVALID_LINE': return 'Laskurivin määrä tai hinta ei ole kelvollinen senttitarkka summa.';
    case 'ALREADY_INVOICED': return 'Erä on jo merkitty laskutetuksi tai maksetuksi.';
    case 'ORDER_CANCELLED': return 'Tilaus tai koulutus on peruttu.';
    case 'PLAN_CHANGED': return 'Sopimus tai laskutussuunnitelma on muuttunut. Vahvista suunnitelma uudelleen.';
    case 'NOT_YET_DUE': return 'Erän laskutuspäivä ei ole vielä tullut.';
    case 'NO_PLAN': return 'Laskutussuunnitelmaa ei ole vahvistettu.';
    case 'NETVISOR_UNAVAILABLE': return 'Netvisoriin ei saatu yhteyttä, joten asiakasta ja tuotteita ei voitu tarkistaa. Yritä hetken kuluttua uudelleen.';
    case 'NETVISOR_CUSTOMER_NOT_FOUND': return `Netvisorista ei löydy asiakasta Y-tunnuksella ${p?.invoice.customer.businessId ?? ''}. Tarkista Y-tunnus tai perusta asiakas alla näkyvillä tiedoilla.`;
    case 'NETVISOR_CUSTOMER_CHOOSE': return 'Netvisorissa on samalla Y-tunnuksella useita asiakkaita. Valitse laskutettava asiakas.';
    case 'NETVISOR_EINVOICE_MISMATCH': return 'Asiakaskortin verkkolaskutiedot poikkeavat Netvisorista. Tarkista ja korjaa tiedot työtilassa tai Netvisorissa ennen laskunsiirtoa; olemassa olevaa asiakasta ei päivitetä automaattisesti.';
    case 'NETVISOR_PRODUCT_NOT_FOUND': return `Netvisorista ei löydy tuotetta koodilla ${p?.missingProducts.join(', ') ?? ''}. Uuden numeron saanut tuote perustetaan alla; koodin 1–601 pitäisi olla jo Netvisorissa.`;
    case 'NETVISOR_PRODUCT_CODE_TAKEN': return 'Tuotteen koodi on Netvisorissa jo toisen nimikkeen käytössä. Vaihda koodi ehdotettuun tai vahvista alla, että kyse on samasta tuotteesta.';
    case 'NETVISOR_PRODUCT_DUPLICATE': return 'Netvisorissa on useita tuotteita samalla koodilla. Korjaa päällekkäisyys Netvisorissa.';
  }
}

export function customerBlockerText(b: CustomerBlocker): string {
  switch (b) {
    case 'NO_NAME': return 'Asiakkaan nimi puuttuu.';
    case 'NO_BUSINESS_ID': return 'Asiakkaalta puuttuu suomalainen Y-tunnus. Lisää se asiakaskortille.';
    case 'NO_ADDRESS': return 'Asiakkaalta puuttuu laskutusosoite. Lisää katuosoite, postinumero ja postitoimipaikka asiakaskortin yksikölle.';
    case 'INVALID_EINVOICE': return 'Anna verkkolaskuosoite ja välittäjätunnus yhdessä (enintään 50 kirjainta tai numeroa, ei välilyöntejä).';
    case 'CHOOSE_ADDRESS': return 'Asiakkaalla on useita osoitteita. Valitse laskutusosoite.';
  }
}

export function transferStateText(t: Pick<NetvisorTransferRow, 'state' | 'reference' | 'netvisor_invoice_number' | 'last_error' | 'environment'>): { tone: 'ok' | 'warn'; text: string } {
  const where = t.environment === 'test' ? 'Netvisorin testiyritykseen' : 'Netvisoriin';
  if (t.state === 'verified') return { tone: 'ok', text: `Siirretty ${where}${t.netvisor_invoice_number ? ` · lasku ${t.netvisor_invoice_number}` : ''} · viite ${t.reference}` };
  if (t.state === 'pending') return { tone: 'warn', text: `Siirto on kesken tai katkennut (viite ${t.reference}). Uutta laskua ei lähetetä ennen tarkistusta.` };
  return { tone: 'warn', text: `Siirto pitää tarkistaa (viite ${t.reference})${t.last_error?.includes('MISMATCH') ? `: Netvisorin lasku poikkeaa lähetetystä (${t.last_error.split(': ')[1] ?? ''})` : ''}. Uutta laskua ei lähetetä ennen tarkistusta.` };
}

export function actionResultText(r: NetvisorActionResult): { ok: boolean; text: string } {
  switch (r.outcome) {
    case 'verified': return { ok: true, text: `Lasku on Netvisorissa lähettämättömänä${r.invoiceNumber ? ` (lasku ${r.invoiceNumber})` : ''} ja vastaa lähetettyä. Erä merkittiin laskutetuksi.` };
    case 'rejected': return { ok: false, text: `Netvisor hylkäsi laskun, eikä mitään syntynyt${r.error ? `: ${r.error}` : ''}. Korjaa tieto ja yritä uudelleen.` };
    case 'manual_review': return { ok: false, text: 'Siirron tulos jäi epäselväksi. Laskua ei lähetetä uudelleen ennen kuin tilanne on tarkistettu Netvisorista.' };
    case 'closed': return { ok: false, text: TRANSFER_CLOSED_TEXT };
    case 'changed': return { ok: false, text: 'Tiedot muuttuivat esikatselun jälkeen. Tarkista esikatselu uudelleen.' };
    case 'exists': return { ok: false, text: 'Tälle erälle on jo tehty siirto. Toista laskua ei lähetetä.' };
    case 'blocked': return { ok: false, text: 'Laskua ei voi siirtää ennen kuin puutteet on korjattu.' };
    case 'released': return { ok: true, text: 'Netvisorissa ei ole laskua tällä viitteellä. Erä vapautettiin uudelleen laskutettavaksi.' };
    case 'too_early': return { ok: false, text: 'Siirto aloitettiin alle viisi minuuttia sitten ja lähetys voi olla vielä kesken. Yritä vapautusta hetken kuluttua.' };
    case 'invoice_exists': return { ok: false, text: 'Netvisorissa on lasku tällä viitteellä, joten erää ei vapautettu. Käytä Tarkista Netvisorista -toimintoa.' };
    case 'not_in_netvisor': return { ok: false, text: 'Netvisorista ei löytynyt laskua tällä viitteellä. Jos laskua ei ole, vapauta erä uudelleen laskutettavaksi.' };
    case 'not_unique': return { ok: false, text: 'Netvisorissa on useita laskuja samalla viitteellä. Tarkista ne Netvisorissa.' };
    case 'mismatch': return { ok: false, text: `Netvisorin lasku poikkeaa lähetetystä: ${r.mismatches?.join(', ') ?? ''}. Korjaa lasku Netvisorissa ja tarkista uudelleen.` };
    case 'customer_created': return { ok: true, text: `Asiakas perustettiin Netvisoriin${r.customerCode ? ` asiakasnumerolla ${r.customerCode}` : ''} ja tiedot vastaavat lähetettyjä. Voit nyt siirtää laskun.` };
    case 'customer_check': return { ok: true, text: `Asiakas perustettiin Netvisoriin${r.customerCode ? ` asiakasnumerolla ${r.customerCode}` : ''}, mutta tietoja ei voitu vahvistaa samoiksi${r.mismatches?.length ? ` (${r.mismatches.join(', ')})` : ''}. Tarkista asiakaskortti Netvisorissa.` };
    case 'customer_exists': return { ok: true, text: 'Netvisorissa on jo asiakas tällä Y-tunnuksella. Uutta ei perustettu, vaan laskulla käytetään olemassa olevaa asiakasta.' };
    case 'customer_rejected': return { ok: false, text: `Netvisor hylkäsi asiakkaan, eikä mitään syntynyt${r.error ? `: ${r.error}` : ''}. Korjaa tieto ja yritä uudelleen.` };
    case 'customer_uncertain': return { ok: false, text: 'Asiakkaan perustamisen tulos jäi epäselväksi. Odota viisi minuuttia ja avaa esikatselu uudelleen: jos asiakas syntyi, se löytyy Y-tunnuksella eikä toista perusteta.' };
    case 'customer_in_progress': return { ok: false, text: 'Asiakkaan perustaminen aloitettiin alle viisi minuuttia sitten ja voi olla vielä kesken. Yritä hetken kuluttua uudelleen.' };
    case 'code_assigned': return { ok: true, text: `Tuotekoodiksi hyväksyttiin ${r.code ?? ''}. Koodi oli vapaa sekä työtilassa että Netvisorissa.` };
    case 'product_created': return { ok: true, text: `Tuote perustettiin Netvisoriin koodilla ${r.code ?? ''} ja tiedot vastaavat lähetettyjä.` };
    case 'product_check': return { ok: true, text: `Tuote perustettiin Netvisoriin koodilla ${r.code ?? ''}, mutta tietoja ei voitu vahvistaa samoiksi${r.mismatches?.length ? ` (${r.mismatches.join(', ')})` : ''}. Tarkista tuote Netvisorissa.` };
    case 'product_exists': return { ok: true, text: 'Netvisorissa on jo tuote tällä koodilla ja nimellä. Uutta ei perustettu.' };
    case 'product_linked': return { ok: true, text: `Tuote liitettiin Netvisorin nimikkeeseen koodilla ${r.code ?? ''}. Netvisoriin ei kirjoitettu mitään.` };
    case 'product_code_taken': return { ok: false, text: 'Koodi ehdittiin ottaa Netvisorissa toisen tuotteen käyttöön. Tarkista koodi uudelleen.' };
    case 'product_rejected': return { ok: false, text: `Netvisor hylkäsi tuotteen, eikä mitään syntynyt${r.error ? `: ${r.error}` : ''}. Korjaa tieto ja yritä uudelleen.` };
    case 'product_uncertain': return { ok: false, text: 'Tuotteen perustamisen tulos jäi epäselväksi. Odota viisi minuuttia ja tarkista uudelleen: jos tuote syntyi, se löytyy koodilla eikä toista perusteta.' };
    case 'product_in_progress': return { ok: false, text: 'Tuotteen perustaminen aloitettiin alle viisi minuuttia sitten ja voi olla vielä kesken. Yritä hetken kuluttua uudelleen.' };
    case 'unavailable': return { ok: false, text: 'Netvisor-tunnuksia ei ole tallennettu.' };
    default: return { ok: false, text: 'Toiminto ei onnistunut. Yritä hetken kuluttua uudelleen.' };
  }
}
export const cents = (c: number) => new Intl.NumberFormat('fi-FI', { style: 'currency', currency: 'EUR' }).format(c / 100);
