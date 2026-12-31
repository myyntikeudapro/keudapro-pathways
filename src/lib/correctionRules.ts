/** Rules for correcting or removing wrongly entered blockers, participants and offers. The server functions stay the authority. */
export const cleanText = (v: string) => v.replace(/\s+/g, ' ').trim();

export const OFFER_STATUS_LABEL: Record<string, string> = { draft: 'Luonnos', sent: 'Lähetetty', accepted: 'Hyväksytty', declined: 'Hylätty', withdrawn: 'Peruttu' };
/** Statuses a user may pick by hand; a withdrawn offer returns only through "restore as draft". */
export const OFFER_STATUS_CHOICES: [string, string][] = (['draft', 'sent', 'accepted', 'declined'] as const).map(s => [s, OFFER_STATUS_LABEL[s]]);

/** A resolved blocker is history; only a wrongly entered open one is deleted. */
export function blockerRemoveBlock(b: { resolved_at: string | null }): string | null {
  return b.resolved_at ? 'Ratkaistu este säilyy historiana. Avaa se uudelleen, jos kirjaus oli virhe.' : null;
}

/** A recorded actual is undone, not left wrong; archived or invoiced trainings are corrected at their source first. */
export function actualUndoBlock(delivery: { archived_at?: string | null }, paymentStatus: string | null | undefined): string | null {
  if (delivery.archived_at) return 'Koulutus on arkistoitu. Palauta se arkistosta ennen toteuman perumista.';
  if (paymentStatus && paymentStatus !== 'ei_laskutettu') return 'Toteutus on merkitty laskutetuksi. Korjaa ensin maksutila, jos merkintä oli virhe.';
  return null;
}

export type ParticipantFacts = { completion_status: string; certificate_status: string; seat_id?: string | null; registration_id?: string | null };
const fromRegistration = (p: ParticipantFacts) => !!p.seat_id || !!p.registration_id;
/** `delete`: nothing was ever recorded for the person. `hide`: records stay and the row only leaves the list. */
export function participantRemoval(p: ParticipantFacts, hasAttendance: boolean): 'delete' | 'hide' {
  return hasAttendance || fromRegistration(p) || p.completion_status !== 'ilmoittautunut' || p.certificate_status !== 'ei_aloitettu' ? 'hide' : 'delete';
}
export function participantRestoreBlock(p: ParticipantFacts): string | null {
  return fromRegistration(p) ? 'Ilmoittautumisesta tullut osallistuja palautetaan kurssi-ilmoittautumisen kautta.' : null;
}

/** Only a draft is deleted; anything sent, decided or withdrawn stays as history. */
export function offerDeleteBlock(o: { status: string }): string | null {
  if (o.status === 'draft') return null;
  if (o.status === 'accepted') return 'Hyväksyttyä tarjousta ei poisteta.';
  if (o.status === 'sent') return 'Lähetetty tarjous perutaan, jolloin se jää historiaan.';
  if (o.status === 'withdrawn') return 'Peruttu tarjous säilyy historiana. Palauta se luonnokseksi, jos haluat poistaa sen.';
  return 'Hylätty tarjous säilyy historiana.';
}
export function offerWithdrawBlock(o: { status: string }): string | null {
  if (o.status === 'draft' || o.status === 'sent') return null;
  if (o.status === 'accepted') return 'Hyväksyttyä tarjousta ei voi perua.';
  if (o.status === 'withdrawn') return 'Tarjous on jo peruttu.';
  return 'Asiakas on jo hylännyt tarjouksen.';
}
/** Withdrawn offers are history: they never drive the next step unless explicitly opened. */
export function liveOffers<T extends { id: string; status: string }>(offers: T[], keepId?: string | null): T[] {
  return offers.filter(o => o.status !== 'withdrawn' || o.id === keepId);
}

const ERRORS: [string, string][] = [
  ['CRM_OFFER_APPROVED', 'Tarjouksella on asiakkaan hyväksymä versio, joten sitä ei voi poistaa eikä perua.'],
  ['CRM_OFFER_ORDERED', 'Tarjouksesta on tehty tilaus, joten sitä ei voi poistaa eikä perua.'],
  ['CRM_OFFER_NOT_DRAFT', 'Vain luonnoksen voi poistaa. Peru tarjous, niin se jää historiaan.'],
  ['CRM_OFFER_NOT_OPEN', 'Vain luonnoksen tai lähetetyn tarjouksen voi perua.'],
  ['CRM_OFFER_NOT_WITHDRAWN', 'Tarjous ei ole peruttu.'],
  ['CRM_OFFER_NOT_FOUND', 'Tarjousta ei enää löydy. Päivitä näkymä.'],
  ['PROD_ACTUAL_ARCHIVED', 'Koulutus on arkistoitu. Palauta se arkistosta ennen toteuman perumista.'],
  ['PROD_ACTUAL_INVOICED', 'Toteutus on merkitty laskutetuksi. Korjaa ensin maksutila, jos merkintä oli virhe.'],
  ['PROD_ACTUAL_NOT_OWN', 'Voit perua vain itse kirjaamasi toteuman. Pyydä tuotannon vastuuhenkilöä perumaan tämä.'],
  ['PROD_ACTUAL_NOT_FOUND', 'Toteumaa ei enää löydy. Päivitä näkymä.'],
  ['PROD_BLOCKER_RESOLVED', 'Ratkaistua estettä ei poisteta. Avaa se ensin uudelleen.'],
  ['PROD_BLOCKER_NOT_FOUND', 'Estettä ei enää löydy. Päivitä näkymä.'],
  ['PROD_PARTICIPANT_REGISTRATION', 'Ilmoittautumisesta tullut osallistuja palautetaan kurssi-ilmoittautumisen kautta.'],
  ['PROD_PARTICIPANT_NOT_FOUND', 'Osallistujaa ei enää löydy. Päivitä näkymä.'],
  ['SALES_WORK_NOT_MANUAL', 'Verkkolomakkeelta tullutta yhteydenottoa ei poisteta. Merkitse se tilaan ei jatkoon.'],
  ['SALES_WORK_HAS_OFFER', 'Myyntityöllä on tarjous. Poista tarjousluonnos ensin; lähetetty tarjous jää historiaan, jolloin myyntityö merkitään tilaan ei jatkoon.'],
  ['SALES_WORK_HAS_ORDER', 'Myyntityöllä on tilaus, joten sitä ei poisteta.'],
  ['SALES_WORK_HAS_PROGRAMME', 'Myyntityöllä on koulutusohjelma, joten sitä ei poisteta.'],
  ['SALES_WORK_HAS_HISTORY', 'Myyntityölle on kirjattu yhteydenpitoa, joten se säilyy historiana. Merkitse se tilaan ei jatkoon.'],
  ['SALES_WORK_HAS_FILES', 'Myyntityöllä on tiedostoja tai lähdeaineistoa. Poista ne ensin.'],
  ['SALES_WORK_PERSONAL', 'Henkilökohtaista muutosturvatapausta ei muokata tästä.'],
  ['SALES_WORK_ORG_LINKED', 'Asiakas on valittu asiakasrekisteristä. Muuta nimeä asiakaskortilla.'],
  ['SALES_WORK_CONTACT_LINKED', 'Yhteyshenkilö on valittu asiakasrekisteristä. Muuta tietoja asiakaskortilla.'],
  ['SALES_WORK_CUSTOMER_REQUIRED', 'Anna asiakkaan tai yhteyshenkilön nimi.'],
  ['SALES_WORK_EMAIL_INVALID', 'Tarkista sähköpostiosoite.'],
  ['SALES_WORK_FIELD_TOO_LONG', 'Jokin kenttä on liian pitkä.'],
  ['SALES_WORK_SEVERA_TAKEN', 'Severa-numero on jo toisella myyntityöllä.'],
  ['SALES_WORK_NOT_FOUND', 'Myyntityötä ei enää löydy. Päivitä näkymä.'],
  ['Ei käyttöoikeutta', 'Sinulla ei ole oikeutta tähän toimintoon.'],
];
/** Plain-language text for a server refusal, or null when the message is not one of ours. */
export function correctionError(message: string): string | null {
  return ERRORS.find(([code]) => message.includes(code))?.[1] ?? null;
}

/** Only a hand-added sales work without offers or a programme is deleted; anything else stays as history (the server also checks orders, contacts and files). */
export function salesWorkDeleteBlock(l: { source?: string | null; mt_personal?: boolean | null; company_programme_id?: string | null }, offerCount: number): string | null {
  if (l.mt_personal) return 'Henkilökohtaista muutosturvatapausta ei poisteta tästä.';
  if (l.source !== 'manual') return 'Verkkolomakkeelta tullutta yhteydenottoa ei poisteta. Merkitse se tilaan ei jatkoon.';
  if (l.company_programme_id) return 'Myyntityöllä on koulutusohjelma, joten sitä ei poisteta.';
  if (offerCount > 0) return 'Myyntityöllä on tarjous. Poista tarjousluonnos ensin tai merkitse myyntityö tilaan ei jatkoon.';
  return null;
}
