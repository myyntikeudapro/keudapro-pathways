// Pure flow-stage rules for the company-training value stream (sales → production → billing).
export type FlowStep = { key: string; label: string; done: boolean };
export type FlowState = { steps: FlowStep[]; current: number; next: { who: string; text: string } | null };

/** The seller's path ends at the handoff: trainer, sessions and capacity are completed by production afterwards. */
export function salesFlow(i: { hasOffer: boolean; hasOrder: boolean; programmeSaved: boolean; programmeApproved: boolean; missing: string[]; attached: boolean; handoff?: string | null }): FlowState {
  const steps: FlowStep[] = [
    { key: 'offer', label: 'Tarjous hyväksytty', done: i.hasOffer || i.hasOrder },
    { key: 'order', label: 'Tilaus vahvistettu', done: i.hasOrder },
    { key: 'programme', label: 'Ohjelma hyväksytty', done: i.programmeApproved },
    { key: 'handoff', label: 'Luovutettu tuotantoon', done: i.handoff === 'submitted' || i.handoff === 'accepted' },
    { key: 'accepted', label: 'Tuotanto vastaanotti', done: i.handoff === 'accepted' },
  ];
  const NEXT: Record<string, { who: string; text: string }> = {
    offer: { who: 'Myyjä', text: 'Tallenna tarjous asiakaskortilla ja vaihda sen tila Hyväksytyksi.' },
    order: { who: 'Myyjä', text: 'Paina Vahvista tilaus asiakaskortin yrityskoulutusosiossa.' },
    programme: { who: 'Myyjä', text: i.programmeSaved ? 'Kirjoita tarkistusmerkintä ja paina Hyväksy ohjelma.' : 'Tarkista ohjelman sisältö, päivät ja tuotantovastaava ja paina Tallenna ohjelmaluonnos.' },
    handoff: { who: 'Myyjä', text: i.handoff === 'returned' ? 'Tuotanto palautti täydennettäväksi: korjaa syyn mukaan ja paina Luovuta tuotantoon.' : 'Paina Luovuta tuotantoon. Tuotanto sopii kouluttajan, koulutuskerrat ja kapasiteetin.' },
    accepted: { who: 'Tuotanto', text: 'Tuotantovastaava avaa Tuotannon ja painaa Vastaanota kohdassa Yrityskoulutukset: luovutukset.' },
  };
  const current = steps.findIndex(s => !s.done);
  return { steps, current, next: current === -1 ? null : NEXT[steps[current].key] };
}

export function productionFlow(i: { sessions: number; sessionsBooked: boolean; ready: boolean; allHeld: boolean; billingReady: boolean }): FlowState {
  const steps: FlowStep[] = [
    { key: 'sessions', label: 'Koulutuskerrat ja kouluttajat', done: i.sessions > 0 && i.sessionsBooked },
    { key: 'ready', label: 'Aloitusvalmis', done: i.ready },
    { key: 'held', label: 'Toteumat kirjattu', done: i.sessions > 0 && i.allHeld },
    { key: 'billing', label: 'Toteumat tarkistettu', done: i.billingReady && i.allHeld && i.sessions > 0 },
  ];
  const NEXT: Record<string, { who: string; text: string }> = {
    sessions: { who: 'Tuotanto', text: 'Lisää koulutuskerrat kohdassa Koulutuskerrat ja varaa jokaiselle kouluttaja.' },
    ready: { who: 'Tuotanto', text: 'Kuittaa kriittiset tehtävät valmiiksi ja tarkista aloitusvalmiuden puutteet.' },
    held: { who: 'Tuotanto / kouluttaja', text: 'Paina session jälkeen Kirjaa toteuma jokaiselle koulutuskerralle.' },
    billing: { who: 'Tuotanto', text: 'Tarkista toteumat. Sopimuslaskutus arvioidaan erikseen tilauksen laskutussuunnitelmassa.' },
  };
  const current = steps.findIndex(s => !s.done);
  return { steps, current, next: current === -1 ? null : NEXT[steps[current].key] };
}
