/**
 * One advisory reading of a trainer against one service, contract and role, shared by sales, the production handoff and the schedule tab.
 * It reuses the expert network's comparison and decision rules, keeps three facts apart (requirements, KeudaPRO's decision, the customer's
 * decision) and never blocks or decides anything: every state that is not a recorded decision reads as "not assessed", never as approved.
 */
import { compare, customerApprovalNeeded, decisionInForce, DECISION_LABEL, type Approval, type CardVersion, type Contract, type Evidence, type Judgment, type Requirement, type ServiceCard } from './expertRequirements';

export type QualificationScope = { cardId: string | null; contractId: string | null; role: string | null };
export type RegistryPerson = { id: string; user_id: string | null; name?: string; portal_user_id?: string | null };

/** The service a training points to. Only an exact product or delivery-template identifier counts, and only when it names one card. */
export function serviceLink(cards: Pick<ServiceCard, 'id' | 'product_id' | 'template_key' | 'archived_at'>[], ids: { productId?: string | null; templateKey?: string | null }): { cardId: string | null; matches: number } {
  const hits = cards.filter(c => !c.archived_at && ((!!ids.productId && c.product_id === ids.productId) || (!!ids.templateKey && c.template_key === ids.templateKey)));
  return { cardId: hits.length === 1 ? hits[0].id : null, matches: hits.length };
}

/** The registry person behind a training reference: the registry id or the workspace login, never the portal login, a name or an email. */
export function expertFor<T extends RegistryPerson>(registry: T[], ref: string | null | undefined): T | null {
  if (!ref) return null;
  const own = registry.filter(e => e.id === ref); if (own.length) return own[0];
  const linked = registry.filter(e => e.user_id === ref); return linked.length === 1 ? linked[0] : null;
}

export const SCOPE_KEYS = { training: 'arvio_koulutus', card: 'arvio_palvelu', contract: 'arvio_sopimus', role: 'arvio_rooli' } as const;
type ScopeData = { cards: ServiceCard[]; versions: CardVersion[]; contracts: Contract[] };
/** Only a version in force is assessed; a draft never stands in for a published one here. */
export const publishedVersion = (versions: CardVersion[], cardId: string | null) => cardId ? versions.find(v => v.card_id === cardId && v.state === 'voimassa') ?? null : null;
/**
 * The scope a view assesses by. A choice in the address applies only to the training it was made for and only while the card, contract and role
 * still exist together; without one, an exact single service link prefills the service. A contract is never prefilled, and a role only when the card has one.
 */
export function readScope(params: URLSearchParams, trainingKey: string, data: ScopeData, link: { productId?: string | null; templateKey?: string | null } = {}): QualificationScope & { prefilled: boolean; matches: number } {
  const cards = data.cards.filter(c => !c.archived_at); const mine = params.get(SCOPE_KEYS.training) === trainingKey;
  const linked = serviceLink(cards, link); const chosen = mine ? cards.find(c => c.id === params.get(SCOPE_KEYS.card))?.id ?? null : null;
  const cardId = chosen ?? linked.cardId; const version = publishedVersion(data.versions, cardId);
  const contractId = chosen ? data.contracts.find(k => k.id === params.get(SCOPE_KEYS.contract) && k.card_id === cardId && !k.archived_at)?.id ?? null : null;
  const roles = version?.roles ?? []; const asked = chosen ? params.get(SCOPE_KEYS.role) : null;
  return { cardId, contractId, role: asked && roles.includes(asked) ? asked : roles.length === 1 ? roles[0] : null, prefilled: !chosen && !!cardId, matches: linked.matches };
}
/** Writes a scope choice for one training into the address. It is a view selection: nothing is stored and no contract commitment is made. */
export function scopeParams(params: URLSearchParams, trainingKey: string, scope: QualificationScope): URLSearchParams {
  const next = new URLSearchParams(params); Object.values(SCOPE_KEYS).forEach(k => next.delete(k));
  if (!scope.cardId) return next;
  next.set(SCOPE_KEYS.training, trainingKey); next.set(SCOPE_KEYS.card, scope.cardId);
  if (scope.contractId) next.set(SCOPE_KEYS.contract, scope.contractId); if (scope.role) next.set(SCOPE_KEYS.role, scope.role);
  return next;
}
/** Carries the scope of the current address to another view of the same training. */
export function withScope(href: string, params: URLSearchParams): string {
  const add = Object.values(SCOPE_KEYS).filter(k => params.get(k)).map(k => `${k}=${encodeURIComponent(params.get(k)!)}`).join('&');
  return add && params.get(SCOPE_KEYS.card) ? `${href}${href.includes('?') ? '&' : '?'}${add}` : href;
}

export type NotAssessed = 'ladataan' | 'latausvirhe' | 'ei palvelua' | 'ei julkaistua versiota' | 'ei roolia' | 'ei rekisteriyhteyttä';
export const NOT_ASSESSED: Record<NotAssessed, string> = {
  ladataan: 'Pätevyystietoja ladataan…', latausvirhe: 'Pätevyystietoja ei voitu ladata. Tilaa ei tiedetä.', 'ei palvelua': 'Valitse arvioitava palvelu, niin pätevyystiedot näytetään.',
  'ei julkaistua versiota': 'Palvelulla ei ole julkaistua vaatimusversiota. Arviota ei ole.', 'ei roolia': 'Valitse palvelukortin rooli, niin pätevyystiedot näytetään.',
  'ei rekisteriyhteyttä': 'Henkilöä ei ole liitetty asiantuntijaverkostoon. Pätevyystietoja ei ole.',
};
export type RequirementState = 'täyttyy' | 'avoin' | 'ei täyty' | 'arvio' | 'ei vaatimuksia';
export const REQUIREMENT_LABEL: Record<RequirementState, string> = { täyttyy: 'täyttyvät todennetusti', avoin: 'puuttuu tai todentamaton', 'ei täyty': 'ei täyty', arvio: 'vaatii ihmisen arvion', 'ei vaatimuksia': 'vaatimuksia ei ole määritelty' };
export type OwnState = Approval['decision'] | 'ei kirjattu';
export type CustomerState = Approval['decision'] | 'puuttuu' | 'ei vaadita';
const decisionText = (d: Approval['decision']) => DECISION_LABEL[d].toLocaleLowerCase('fi');
export const OWN_LABEL = (s: OwnState) => s === 'ei kirjattu' ? 'ei kirjattu' : decisionText(s);
export const CUSTOMER_LABEL = (s: CustomerState) => s === 'puuttuu' || s === 'ei vaadita' ? s : decisionText(s);
export type Summary = { state: NotAssessed } | {
  state: 'ok'; expertId: string; requirements: RequirementState; own: OwnState; customer: CustomerState;
  /** Mandatory requirements that are not verifiably met, the customer's approval excluded: it is its own line. */ open: string[];
  conditions: string[]; /** Last valid day of each decision in force, and the day an earlier decision ended when none is. */ validity: string[];
  /** No contract chosen: contract-specific requirements were not assessed. */ general: boolean; day: string;
};
export type SummaryInput = {
  ref: string | null | undefined; registry: RegistryPerson[]; scope: QualificationScope; versions: CardVersion[];
  requirements: Requirement[]; evidence: Evidence[]; judgments: Judgment[]; approvals: Approval[]; /** Helsinki day the reading is for: today, or the day of a training occasion. */ day: string; loading?: boolean; failed?: boolean;
};
const fi = (iso: string) => `${+iso.slice(8, 10)}.${+iso.slice(5, 7)}.${iso.slice(0, 4)}`;

export function qualificationSummary(q: SummaryInput): Summary {
  if (q.failed) return { state: 'latausvirhe' };
  if (q.loading) return { state: 'ladataan' };
  if (!q.scope.cardId) return { state: 'ei palvelua' };
  const version = publishedVersion(q.versions, q.scope.cardId); if (!version) return { state: 'ei julkaistua versiota' };
  const role = q.scope.role; if (!role || !version.roles.includes(role)) return { state: 'ei roolia' };
  const expert = expertFor(q.registry, q.ref); if (!expert) return { state: 'ei rekisteriyhteyttä' };
  // A decision dated after the comparison day is not yet in force on that day.
  const approvals = q.approvals.filter(a => a.decided_on <= q.day);
  const base = { expertId: expert.id, versionId: version.id, contractId: q.scope.contractId, role, today: q.day };
  const c = compare({ ...base, requirements: q.requirements, evidence: q.evidence, judgments: q.judgments, approvals });
  const open = c.mandatoryOpen.filter(r => r.requirement.rule.check !== 'hyväksyntä'); const has = (o: string) => open.some(r => r.outcome === o);
  const requirements: RequirementState = !c.results.some(r => r.requirement.rule.check !== 'hyväksyntä') ? 'ei vaatimuksia' : !open.length ? 'täyttyy' : has('ei täyty') ? 'ei täyty' : has('avoin') ? 'avoin' : 'arvio';
  const own = decisionInForce(approvals, { ...base, party: 'keudapro' }); const customer = decisionInForce(approvals, { ...base, party: 'tilaaja' });
  const needed = customerApprovalNeeded(q.requirements, version.id, q.scope.contractId, role);
  const ended = (party: Approval['party'], label: string) => { const last = approvals.filter(a => a.expert_id === expert.id && a.version_id === version.id && a.role === role && a.party === party && !a.revoked_at && a.valid_until && a.valid_until < q.day && (!a.contract_id || a.contract_id === q.scope.contractId)).sort((a, b) => b.valid_until!.localeCompare(a.valid_until!))[0]; return last ? `${label}: aiempi päätös päättyi ${fi(last.valid_until!)}` : null; };
  const valid = (d: Approval | null, party: Approval['party'], label: string) => d ? (d.valid_until ? `${label}: voimassa ${fi(d.valid_until)} asti` : null) : ended(party, label);
  return {
    state: 'ok', expertId: expert.id, requirements, own: own?.decision ?? 'ei kirjattu', customer: customer?.decision ?? (needed ? 'puuttuu' : 'ei vaadita'),
    open: open.map(r => `${r.requirement.name}: ${REQUIREMENT_LABEL[r.outcome]}`),
    conditions: [own?.conditions && `KeudaPRO: ${own.conditions}`, customer?.conditions && `Tilaaja: ${customer.conditions}`].filter(Boolean) as string[],
    validity: [valid(own, 'keudapro', 'KeudaPROn päätös'), valid(customer, 'tilaaja', 'Tilaajan päätös')].filter(Boolean) as string[], general: !q.scope.contractId, day: q.day,
  };
}
/** The reading on one line, for menus. It names all three facts and never merges them into one verdict. */
export function summaryShort(s: Summary): string {
  if (s.state !== 'ok') return s.state === 'ei rekisteriyhteyttä' ? 'ei verkostossa, ei pätevyystietoja' : s.state === 'latausvirhe' ? 'pätevyystietoja ei voitu ladata' : '';
  return `vaatimukset ${REQUIREMENT_LABEL[s.requirements]} · KeudaPRO ${OWN_LABEL(s.own)} · tilaaja ${CUSTOMER_LABEL(s.customer)}`;
}
/** Helsinki calendar day of a moment, so a training occasion is compared on its own day. */
export const helsinkiDay = (iso: string | Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki' }).format(new Date(iso));
