// Plain-language text for the read-only Netvisor test-company check (netvisor-check function).
export type NetvisorCheckResult = {
  ok?: boolean; error?: string | null; missing?: string[]; httpStatus?: number; customerCount?: number | null; transferOpen?: boolean;
  invoice?: { number: string; netvisorKey: string; status: string; amountCents: number; reference: string; dueDate: string; payer: string };
};

const euro = (cents: number) => `${(cents / 100).toLocaleString('fi-FI', { minimumFractionDigits: 2 })} €`;

/** Shown whenever Netvisor refuses the stored identifiers, on the connection check and on the invoice read alike. */
const CREDENTIALS_REJECTED = 'Netvisorin testiympäristö ei tunnista tallennettuja tunnuksia. Työtilan allekirjoitus vastaa Netvisorin ohjetta, joten tarkista itse tunnukset: 1) käyttäjätunniste ja -avain on luotu testiympäristössä testiyritykselle 4715299-2 (ei tuotannon Netvisorissa) ja ne ovat voimassa, 2) kumppanitunniste ja -avain ovat Netvisorin sähköpostilla toimittamat testiympäristön tunnukset, 3) tunniste ja avain eivät ole vaihtaneet paikkaa. Netvisorin kirjautumissalasanan vaihto ei vaikuta näihin.';

export function netvisorCheckText(r: NetvisorCheckResult): { ok: boolean; text: string } {
  if (r.ok && r.invoice) return { ok: true, text: `Testilasku ${r.invoice.number} luettiin: ${euro(r.invoice.amountCents)}, tila ${r.invoice.status || 'ei tiedossa'}, viite ${r.invoice.reference || '–'}, eräpäivä ${r.invoice.dueDate || '–'}.` };
  if (r.ok) return { ok: true, text: `Yhteys testiyritykseen toimii. Asiakkaita rekisterissä: ${r.customerCount ?? 0}.` };
  const e = r.error ?? '';
  if (e === 'NETVISOR_CREDENTIALS_MISSING') return { ok: false, text: `Testitunnuksia ei ole vielä tallennettu (${r.missing?.length ?? 4} puuttuu). Yhteyttä ei yritetty.` };
  if (e === 'NETVISOR_INVOICE_NOT_FOUND') return { ok: false, text: 'Yhteys toimii, mutta testilaskua 2 ei löytynyt testiyrityksestä.' };
  if (e === 'NETVISOR_INVOICE_NOT_UNIQUE') return { ok: false, text: 'Testilaskun numerolla löytyi useita laskuja. Tarkista testiyritys Netvisorissa.' };
  if (e === 'NETVISOR_SYNTHETIC_SCOPE_REQUIRED') return { ok: false, text: 'Lasku 2 ei ole enää keksityn testiasiakkaan lasku, joten sitä ei näytetä.' };
  if (e === 'NETVISOR_CONNECTION_ERROR') return { ok: false, text: 'Netvisorin testipalveluun ei saatu yhteyttä. Yritä hetken kuluttua uudelleen.' };
  // Netvisor's error guide: this message means the user identifier or the partner identifier is unknown or inactive in the environment called.
  if (/Integraatioavaimet|Integration keys|Integraatiokumppania/i.test(e) || e === 'NETVISOR_READ_HTTP_401') return { ok: false, text: CREDENTIALS_REJECTED };
  if (e === 'NETVISOR_READ_HTTP_403' || r.httpStatus === 403) return { ok: false, text: 'Tunnukset kelpaavat, mutta testiyritys ei ole sallinut tätä rajapinnan lukuoikeutta. Salli se Netvisorissa kohdassa Rajapintaresurssien käyttöoikeudet.' };
  if (e.startsWith('NETVISOR_READ_HTTP_') || r.httpStatus === 401 || r.httpStatus === 403 || /AUTHENTICATION/i.test(e)) return { ok: false, text: `Netvisor hylkäsi pyynnön${e ? ` (${e})` : ''}. Tarkista testitunnukset ja rajapinnan lukuoikeudet.` };
  return { ok: false, text: `Luku ei onnistunut${e ? ` (${e})` : ''}.` };
}
