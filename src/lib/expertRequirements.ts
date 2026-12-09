/**
 * Service-specific qualification requirements of the expert network: shared by the workspace, the expert portal and their tests.
 * A requirement is matched to evidence only through an explicit link (evidence.template_ids), never through words in a title,
 * and the comparison returns one result per requirement with its basis: no score or percentage exists that could hide a missing mandatory one.
 */
export const CATEGORIES = ['tutkinto', 'työkokemus', 'sertifikaatti', 'menetelmäosaaminen', 'kohderyhmäkokemus', 'kielitaito', 'asiakashyväksyntä', 'muu'] as const;
export type Category = typeof CATEGORIES[number];
export const CATEGORY_LABEL: Record<Category, string> = { tutkinto: 'Tutkinto', työkokemus: 'Työkokemus', sertifikaatti: 'Sertifikaatti tai pätevyys', menetelmäosaaminen: 'Menetelmäosaaminen', kohderyhmäkokemus: 'Kohderyhmäkokemus', kielitaito: 'Kielitaito', asiakashyväksyntä: 'Tilaajan hyväksyntä', muu: 'Muu vaatimus' };
export const EVIDENCE_KINDS = CATEGORIES.filter(c => c !== 'asiakashyväksyntä');

export type Check = 'näyttö' | 'kesto' | 'voimassa' | 'taso' | 'arvio' | 'hyväksyntä';
export type Rule = { check: Check; minMonths?: number; withinYears?: number; minLevel?: number };
export const CHECK_LABEL: Record<Check, string> = { näyttö: 'Näyttö vaaditaan', kesto: 'Vähimmäiskesto', voimassa: 'Voimassa oleva todistus', taso: 'Vähimmäistaso', arvio: 'Ihmisen arvio tapauskohtaisesti', hyväksyntä: 'Tilaajan päätös hyväksyntärekisterissä' };
/** Checks a category may use; the customer's approval is always read from the approval register. */
export const checksFor = (category: string): Check[] => category === 'asiakashyväksyntä' ? ['hyväksyntä'] : category === 'työkokemus' || category === 'kohderyhmäkokemus' ? ['kesto', 'näyttö', 'arvio'] : category === 'tutkinto' || category === 'kielitaito' ? ['taso', 'näyttö', 'arvio'] : category === 'sertifikaatti' ? ['voimassa', 'näyttö', 'arvio'] : ['näyttö', 'arvio'];
export const LEVELS: Record<string, string[]> = { kielitaito: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], tutkinto: ['Ammatillinen perustutkinto tai muu toinen aste', 'Ammatti- tai erikoisammattitutkinto', 'Alempi korkeakoulututkinto (AMK, kandidaatti)', 'Ylempi korkeakoulututkinto (YAMK, maisteri)', 'Lisensiaatti tai tohtori'] };
export const levelLabel = (kind: string, level: number | null | undefined) => level ? LEVELS[kind]?.[level - 1] ?? `taso ${level}` : '';
export function ruleText(rule: Rule, category: string): string {
  if (rule.check === 'kesto') return `Vähintään ${rule.minMonths} kk${rule.withinYears ? ` viimeisen ${rule.withinYears} vuoden aikana` : ''}`;
  if (rule.check === 'taso') return `Vähintään: ${levelLabel(category, rule.minLevel)}`;
  return CHECK_LABEL[rule.check];
}
export function ruleGap(rule: Rule, category: string): string | null {
  if (!checksFor(category).includes(rule.check)) return 'Tarkistustapa ei sovi vaatimusluokkaan.';
  if (rule.check === 'kesto' && !(Number.isInteger(rule.minMonths) && rule.minMonths! >= 1 && rule.minMonths! <= 600)) return 'Anna vähimmäiskesto kuukausina (1–600).';
  if (rule.check === 'kesto' && rule.withinYears != null && !(Number.isInteger(rule.withinYears) && rule.withinYears >= 1 && rule.withinYears <= 50)) return 'Tarkastelujakso on 1–50 vuotta.';
  if (rule.check === 'taso' && !(Number.isInteger(rule.minLevel) && rule.minLevel! >= 1 && rule.minLevel! <= (LEVELS[category]?.length ?? 6))) return 'Valitse vähimmäistaso.';
  return null;
}

export type ReqTemplate = { id: string; category: Category; name: string; description: string | null; rule: Rule; archived_at: string | null };
export type ServiceCard = { id: string; name: string; description: string | null; product_id: string | null; template_key: string | null; archived_at: string | null };
export type CardVersion = { id: string; card_id: string; version: number; state: 'luonnos' | 'voimassa' | 'korvattu'; roles: string[]; valid_from: string | null; valid_to: string | null; source_note: string | null; published_at: string | null };
export type Contract = { id: string; card_id: string; name: string; customer_name: string; contract_ref: string | null; valid_from: string | null; valid_to: string | null; note: string | null; archived_at: string | null };
export type Requirement = { id: string; version_id: string; contract_id: string | null; overrides_id: string | null; waived: boolean; template_id: string; name: string; category: Category; role: string | null; mandatory: boolean; rule: Rule; detail: string | null; open_interpretation: string | null; sort: number };
export type EvidenceState = 'ilmoitettu' | 'tarkistamaton' | 'varmennettu' | 'hylätty';
export const EVIDENCE_STATE_LABEL: Record<EvidenceState, string> = { ilmoitettu: 'Itse ilmoitettu', tarkistamaton: 'Tarkistamaton', varmennettu: 'KeudaPROn varmentama', hylätty: 'Ei voitu varmentaa' };
export const EVIDENCE_STATE_HELP: Record<EvidenceState, string> = { ilmoitettu: 'Asiantuntijan oma ilmoitus ilman todistetta.', tarkistamaton: 'Todiste on toimitettu, mutta KeudaPRO ei ole vielä tarkistanut sitä.', varmennettu: 'KeudaPRO on tarkistanut todisteen.', hylätty: 'KeudaPRO ei voinut varmentaa tietoa.' };
export type Evidence = { id: string; expert_id: string; kind: string; title: string; issuer: string | null; detail: string | null; level: number | null; started_on: string | null; ended_on: string | null; issued_on: string | null; valid_until: string | null; template_ids: string[]; file_path: string | null; file_name: string | null; source: string; state: EvidenceState; verified_at: string | null; verified_by?: string | null; verify_note?: string | null };
export type Judgment = { expert_id: string; requirement_id: string; decision: 'täyttyy' | 'ei täyty'; reason: string; evidence_ids: string[]; decided_by: string; decided_at: string };
export type Approval = { id: string; expert_id: string; card_id: string; version_id: string; contract_id: string | null; role: string; party: 'keudapro' | 'tilaaja'; decision: 'hyväksytty' | 'ehdollinen' | 'hylätty'; conditions: string | null; approver_name: string; decided_on: string; valid_until: string | null; document_path: string | null; document_name: string | null; note: string | null; recorded_by: string; created_at: string; revoked_at: string | null; revoke_reason: string | null };
export const PARTY_LABEL = { keudapro: 'KeudaPROn sisäinen päätös', tilaaja: 'Tilaajan päätös' } as const;
export const DECISION_LABEL = { hyväksytty: 'Hyväksytty', ehdollinen: 'Hyväksytty ehdoin', hylätty: 'Hylätty' } as const;

/** What a new evidence row's state will be: only staff verification can raise it further. */
export const evidenceState = (hasFile: boolean): EvidenceState => hasFile ? 'tarkistamaton' : 'ilmoitettu';
export function evidenceGaps(f: { kind: string; title: string; started_on?: string; ended_on?: string; level?: number | null }): string[] {
  return [!f.title.trim() && 'nimi', (f.kind === 'työkokemus' || f.kind === 'kohderyhmäkokemus') && !f.started_on && 'alkamispäivä', !!f.started_on && !!f.ended_on && f.ended_on < f.started_on && 'päättymispäivä ei voi olla ennen alkamispäivää', (f.kind === 'tutkinto' || f.kind === 'kielitaito') && !f.level && 'taso'].filter(Boolean) as string[];
}

/** The requirements that apply to one contract and role: a contract row replaces or waives the base row it overrides and may add its own. */
export function effectiveRequirements(rows: Requirement[], versionId: string, contractId: string | null, role: string): Requirement[] {
  const own = rows.filter(r => r.version_id === versionId);
  const contract = contractId ? own.filter(r => r.contract_id === contractId) : [];
  const replaced = new Set(contract.map(r => r.overrides_id).filter(Boolean));
  return [...own.filter(r => !r.contract_id && !replaced.has(r.id)), ...contract.filter(r => !r.waived)].filter(r => !r.role || r.role === role).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, 'fi'));
}

const day = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** Whole months from a date to the day after the end date, so 1.1.–31.12. is 12 months. */
function wholeMonths(fromMs: number, toMs: number) { const a = new Date(fromMs), b = new Date(toMs + 86_400_000); if (b <= a) return 0; return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth() - (b.getUTCDate() < a.getUTCDate() ? 1 : 0); }
/**
 * Months of experience inside the review period. Overlapping periods count once. Ongoing experience counts to the day it was
 * verified, or to the comparison day when it is still unverified, so a verified period never grows on its own.
 */
export function experienceMonths(rows: Pick<Evidence, 'started_on' | 'ended_on' | 'state' | 'verified_at'>[], today: string, withinYears?: number): number {
  const end = day(today); const start = withinYears ? Date.UTC(+today.slice(0, 4) - withinYears, +today.slice(5, 7) - 1, +today.slice(8, 10)) + 86_400_000 : -Infinity;
  const spans = rows.filter(r => r.started_on).map(r => [Math.max(day(r.started_on!), start), Math.min(r.ended_on ? day(r.ended_on) : r.state === 'varmennettu' && r.verified_at ? day(r.verified_at.slice(0, 10)) : end, end)] as [number, number]).filter(([a, b]) => b >= a).sort((x, y) => x[0] - y[0]);
  const merged: [number, number][] = [];
  for (const s of spans) { const last = merged[merged.length - 1]; if (last && s[0] <= last[1] + 86_400_000) last[1] = Math.max(last[1], s[1]); else merged.push([...s]); }
  return merged.reduce((sum, [a, b]) => sum + wholeMonths(a, b), 0);
}

export type Outcome = 'täyttyy' | 'avoin' | 'ei täyty' | 'arvio';
export const OUTCOME_LABEL: Record<Outcome, string> = { täyttyy: 'Täyttyy todennetusti', avoin: 'Puuttuu tai todentamaton', 'ei täyty': 'Ei täyty', arvio: 'Vaatii ihmisen arvion' };
export type Result = { requirement: Requirement; outcome: Outcome; /** Why the result is what it is, in words a reader can check. */ basis: string; /** The evidence the result rests on. */ evidence: Evidence[] };
export type CompareInput = { requirements: Requirement[]; evidence: Evidence[]; judgments: Judgment[]; approvals: Approval[]; expertId: string; versionId: string; contractId: string | null; role: string; today: string };

const active = (a: Approval, today: string) => !a.revoked_at && (!a.valid_until || a.valid_until >= today);
/** The decision in force for one party: a contract-specific decision wins over a card-wide one, then the newest. */
export function decisionInForce(approvals: Approval[], q: { expertId: string; versionId: string; contractId: string | null; role: string; party: Approval['party']; today: string }): Approval | null {
  return approvals.filter(a => a.expert_id === q.expertId && a.version_id === q.versionId && a.role === q.role && a.party === q.party && active(a, q.today) && (!a.contract_id || a.contract_id === q.contractId))
    .sort((a, b) => Number(!!b.contract_id) - Number(!!a.contract_id) || b.decided_on.localeCompare(a.decided_on) || b.created_at.localeCompare(a.created_at))[0] ?? null;
}

function passes(rule: Rule, set: Evidence[], today: string): boolean {
  if (rule.check === 'kesto') return experienceMonths(set, today, rule.withinYears) >= (rule.minMonths ?? 0);
  if (rule.check === 'voimassa') return set.some(e => !e.valid_until || e.valid_until >= today);
  if (rule.check === 'taso') return set.some(e => (e.level ?? 0) >= (rule.minLevel ?? 0));
  return set.length > 0;
}
function measure(rule: Rule, category: string, set: Evidence[], today: string): string {
  if (rule.check === 'kesto') return `${experienceMonths(set, today, rule.withinYears)} / ${rule.minMonths} kk${rule.withinYears ? ` viimeisen ${rule.withinYears} vuoden aikana` : ''}`;
  if (rule.check === 'taso') { const best = Math.max(0, ...set.map(e => e.level ?? 0)); return `korkein taso ${best ? levelLabel(category, best) : 'ei ilmoitettu'}, vaaditaan ${levelLabel(category, rule.minLevel)}`; }
  if (rule.check === 'voimassa') return set.some(e => !e.valid_until || e.valid_until >= today) ? 'voimassa' : 'voimassaolo on päättynyt';
  return `${set.length} näyttöä`;
}

/** One requirement against one person's evidence. Only evidence linked to the requirement counts, and only verified evidence can fulfil it. */
export function evaluate(req: Requirement, input: Omit<CompareInput, 'requirements'>): Result {
  const { rule } = req; const fiDay = (iso: string) => `${+iso.slice(8, 10)}.${+iso.slice(5, 7)}.${iso.slice(0, 4)}`;
  if (rule.check === 'hyväksyntä') {
    const d = decisionInForce(input.approvals, { ...input, party: 'tilaaja' });
    if (!d) return { requirement: req, outcome: 'avoin', basis: 'Tilaajan päätöstä ei ole kirjattu hyväksyntärekisteriin.', evidence: [] };
    const who = `${d.approver_name} ${fiDay(d.decided_on)}`;
    return d.decision === 'hylätty' ? { requirement: req, outcome: 'ei täyty', basis: `Tilaaja on hylännyt: ${who}.`, evidence: [] }
      : { requirement: req, outcome: 'täyttyy', basis: `Tilaajan päätös: ${DECISION_LABEL[d.decision].toLocaleLowerCase('fi')}, ${who}${d.conditions ? `. Ehdot: ${d.conditions}` : ''}${d.document_name ? '. Päätösasiakirja tallennettu.' : '. Päätösasiakirjaa ei ole tallennettu.'}`, evidence: [] };
  }
  const linked = input.evidence.filter(e => e.expert_id === input.expertId && e.template_ids.includes(req.template_id));
  const verified = linked.filter(e => e.state === 'varmennettu'); const pending = linked.filter(e => e.state === 'ilmoitettu' || e.state === 'tarkistamaton'); const usable = [...verified, ...pending];
  if (rule.check === 'arvio') {
    const j = input.judgments.find(x => x.expert_id === input.expertId && x.requirement_id === req.id);
    if (!j) return { requirement: req, outcome: 'arvio', basis: usable.length ? `Vaatimus arvioidaan tapauskohtaisesti. Arvioitavana ${usable.length} näyttöä, joista varmennettuja ${verified.length}.` : 'Vaatimus arvioidaan tapauskohtaisesti. Näyttöä ei ole vielä kohdistettu tähän vaatimukseen.', evidence: usable };
    return { requirement: req, outcome: j.decision === 'täyttyy' ? 'täyttyy' : 'ei täyty', basis: `Ihmisen arvio ${fiDay(j.decided_at.slice(0, 10))}: ${j.reason}`, evidence: input.evidence.filter(e => j.evidence_ids.includes(e.id)) };
  }
  if (passes(rule, verified, input.today)) return { requirement: req, outcome: 'täyttyy', basis: `Varmennettu näyttö riittää: ${measure(rule, req.category, verified, input.today)}.`, evidence: verified };
  if (!linked.length) return { requirement: req, outcome: 'avoin', basis: 'Näyttöä ei ole kohdistettu tähän vaatimukseen.', evidence: [] };
  if (passes(rule, usable, input.today)) return { requirement: req, outcome: 'avoin', basis: `Ilmoitettu tieto riittäisi (${measure(rule, req.category, usable, input.today)}), mutta sitä ei ole varmennettu.`, evidence: usable };
  if (!usable.length) return { requirement: req, outcome: 'ei täyty', basis: 'Toimitettua näyttöä ei voitu varmentaa.', evidence: linked };
  return { requirement: req, outcome: 'ei täyty', basis: `Ilmoitetutkaan tiedot eivät riitä: ${measure(rule, req.category, usable, input.today)}.`, evidence: usable };
}

export type Comparison = { results: Result[]; /** Mandatory requirements that are not verifiably met. Any item here blocks a "meets the requirements" reading. */ mandatoryOpen: Result[]; /** Evidence that is not offered for any requirement of this service: shown as supporting competence, never counted. */ supporting: Evidence[]; counts: Record<Outcome, number> };
export function compare(input: CompareInput): Comparison {
  const reqs = effectiveRequirements(input.requirements, input.versionId, input.contractId, input.role);
  const results = reqs.map(r => evaluate(r, input)); const used = new Set(reqs.map(r => r.template_id));
  const counts = { täyttyy: 0, avoin: 0, 'ei täyty': 0, arvio: 0 } as Record<Outcome, number>; results.forEach(r => { counts[r.outcome] += 1; });
  return { results, mandatoryOpen: results.filter(r => r.requirement.mandatory && r.outcome !== 'täyttyy'), supporting: input.evidence.filter(e => e.expert_id === input.expertId && e.state !== 'hylätty' && !e.template_ids.some(t => used.has(t))), counts };
}
/** A one-line reading for lists. It names the weakest mandatory result instead of averaging, and is never a decision. */
export function readiness(c: Comparison): { key: 'täyttyy' | 'tilaaja' | 'avoin' | 'arvio' | 'ei täyty'; label: string } {
  const open = c.mandatoryOpen; const count = (o: Outcome) => open.filter(r => r.outcome === o).length; const n = (k: number) => k === 1 ? '1 pakollinen vaatimus' : `${k} pakollista vaatimusta`;
  if (!open.length) return { key: 'täyttyy', label: 'Pakolliset vaatimukset täyttyvät todennetusti' };
  if (count('ei täyty')) return { key: 'ei täyty', label: `${n(count('ei täyty'))} ei täyty` };
  if (open.every(r => r.requirement.rule.check === 'hyväksyntä')) return { key: 'tilaaja', label: 'Muut pakolliset täyttyvät, tilaajan hyväksyntä puuttuu' };
  return { key: count('avoin') ? 'avoin' : 'arvio', label: `${n(open.length)} avoinna` };
}

export type FinalStatus = 'hyväksytty' | 'hyväksytty ehdoin' | 'odottaa tilaajan hyväksyntää' | 'tilaaja hylännyt' | 'ei sisäistä hyväksyntää' | 'sisäisesti hylätty' | 'vaatimusversio ei voimassa';
export const isFinal = (s: FinalStatus) => s === 'hyväksytty' || s === 'hyväksytty ehdoin';
/** Whether the customer's approval is mandatory for this contract and role: read from the requirements, there is no separate switch. */
export const customerApprovalNeeded = (rows: Requirement[], versionId: string, contractId: string | null, role: string) => effectiveRequirements(rows, versionId, contractId, role).some(r => r.mandatory && r.rule.check === 'hyväksyntä');
/** Mirrors exp_final_status in the database: the final state is computed from two separate decisions and cannot be set by hand. */
export function finalStatus(q: { approvals: Approval[]; requirements: Requirement[]; expertId: string; versionId: string; versionState: string; contractId: string | null; role: string; today: string }): FinalStatus {
  if (q.versionState !== 'voimassa') return 'vaatimusversio ei voimassa';
  const own = decisionInForce(q.approvals, { ...q, party: 'keudapro' }); const customer = decisionInForce(q.approvals, { ...q, party: 'tilaaja' });
  if (!own) return 'ei sisäistä hyväksyntää';
  if (own.decision === 'hylätty') return 'sisäisesti hylätty';
  const needed = customerApprovalNeeded(q.requirements, q.versionId, q.contractId, q.role);
  if (needed && !customer) return 'odottaa tilaajan hyväksyntää';
  if (needed && customer!.decision === 'hylätty') return 'tilaaja hylännyt';
  return own.decision === 'ehdollinen' || (needed && customer!.decision === 'ehdollinen') ? 'hyväksytty ehdoin' : 'hyväksytty';
}
export const FINAL_LABEL: Record<FinalStatus, string> = { hyväksytty: 'Hyväksytty palveluun', 'hyväksytty ehdoin': 'Hyväksytty palveluun ehdoin', 'odottaa tilaajan hyväksyntää': 'Odottaa tilaajan hyväksyntää', 'tilaaja hylännyt': 'Tilaaja ei hyväksynyt', 'ei sisäistä hyväksyntää': 'Ei KeudaPROn päätöstä', 'sisäisesti hylätty': 'KeudaPRO ei hyväksynyt', 'vaatimusversio ei voimassa': 'Vaatimusversio ei ole voimassa' };

/** What is still missing before KeudaPRO's own approving decision is reasonable; the person deciding sees these and must justify going past them. */
export const approvalWarnings = (c: Comparison) => c.mandatoryOpen.filter(r => r.requirement.rule.check !== 'hyväksyntä').map(r => `${r.requirement.name}: ${OUTCOME_LABEL[r.outcome].toLocaleLowerCase('fi')}`);
/** A compact copy of the comparison stored with a decision, so the decision can later be read against what was known then. */
export const snapshotOf = (c: Comparison) => c.results.map(r => ({ requirement: r.requirement.name, mandatory: r.requirement.mandatory, outcome: r.outcome, basis: r.basis, evidence: r.evidence.map(e => `${e.title} (${EVIDENCE_STATE_LABEL[e.state]})`) }));

const ERRORS: [string, string][] = [
  ['EXP_VERSION_LOCKED', 'Julkaistua vaatimusversiota ei voi muuttaa. Tee uusi versio.'], ['EXP_VERSION_NOT_CURRENT', 'Päätös voidaan kirjata vain voimassa olevaan vaatimusversioon. Julkaise palvelukortti ensin.'],
  ['EXP_EMPTY_CARD', 'Lisää vähintään yksi vaatimus ennen julkaisua.'], ['EXP_TEMPLATE_IN_USE', 'Vaatimus on jo käytössä palvelukortilla, joten sen luokkaa ei voi vaihtaa.'], ['EXP_ROLE_IN_USE', 'Roolia käytetään jossakin vaatimuksessa. Poista tai muuta vaatimus ensin.'],
  ['EXP_DUPLICATE', 'Samanniminen tai sama tarkennus on jo olemassa.'], ['EXP_EVIDENCE_LOCKED', 'Varmennettua näyttöä ei voi muuttaa itse. Ota yhteyttä KeudaPROhon.'], ['EXP_EVIDENCE_IN_USE', 'Näyttöön on viitattu arviossa, joten sitä ei voi poistaa. Poista ensin arvio.'],
  ['EXP_FILE_INVALID', 'Liitettä ei löytynyt. Lataa tiedosto uudelleen.'], ['EXP_NOT_JUDGEABLE', 'Tämä vaatimus tarkistetaan näytöstä, eikä siihen kirjata erillistä arviota.'], ['EXP_CONDITIONS_REQUIRED', 'Kirjaa hyväksynnän ehdot.'],
  ['EXP_FIT_NEEDS_APPROVAL', 'Palveluun vaaditaan hyväksyntärekisterin päätökset, eikä soveltuvuutta voi merkitä ohi niiden.'],
];
export const requirementError = (error: unknown, fallback: (e: unknown) => string) => { const m = error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error); return ERRORS.find(([code]) => m.includes(code))?.[1] ?? fallback(error); };
/** Storage name of an uploaded file: only letters, digits, dot, dash and underscore survive, as the storage rule requires. */
export const safeFileName = (name: string) => (name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '').slice(-120) || 'liite');
export const EVIDENCE_FILE_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/heic', 'image/heif', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
export const EVIDENCE_FILE_MAX = 25 * 1024 * 1024;
export const fileGap = (f: { type: string; size: number }) => f.size > EVIDENCE_FILE_MAX ? 'Tiedosto on yli 25 Mt.' : !EVIDENCE_FILE_TYPES.includes(f.type) ? 'Sallitut liitteet: PDF, Word, PNG, JPG, WebP ja HEIC.' : null;
export { isoDay };
