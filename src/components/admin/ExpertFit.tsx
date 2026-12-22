import { ThroughLine } from '@/components/admin/ExpertOrganizations';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { useStaffProfiles } from '@/components/admin/WorkspacePerson';
import { evidenceFacts, EvidenceStateBadge } from '@/components/experts/EvidenceEditor';
import { COLLABORATION_LABEL, collaboration, fiDate, LEVEL_LABEL, selectable, type Expert, type ExpertSkill } from '@/lib/expertNetwork';
import { approvalWarnings, CATEGORY_LABEL, compare, customerApprovalNeeded, decisionInForce, DECISION_LABEL, FINAL_LABEL, finalStatus, isFinal, OUTCOME_LABEL, PARTY_LABEL, readiness, ruleText, snapshotOf, type Approval, type CardVersion, type Comparison, type Contract, type Outcome, type Result, type ServiceCard } from '@/lib/expertRequirements';
import { cardVersion, downloadEvidenceFile, removeEvidenceFile, reqCall, reqError, todayIso, uploadEvidenceFile, useRequirementData, useRequirementRefresh, type RequirementData } from '@/lib/expertRequirementsData';
import { ListExport } from './ListExport';

const field = 'h-10 rounded-md border border-input bg-background px-3 text-sm';
const ORDER = { täyttyy: 0, tilaaja: 1, arvio: 2, avoin: 3, 'ei täyty': 4 } as const;
const tone: Record<Outcome, string> = { täyttyy: 'border-primary/50 bg-primary/10', avoin: 'border-ws-bronze/60 bg-ws-bronze-light', 'ei täyty': 'border-destructive/50 text-destructive', arvio: 'border-keuda-blue/40 bg-keuda-blue-light' };
export const OutcomeBadge = ({ outcome }: { outcome: Outcome }) => <Badge variant="outline" className={tone[outcome]}>{OUTCOME_LABEL[outcome]}</Badge>;
type Scope = { card: ServiceCard; version: CardVersion; contract: Contract | null; role: string };

/** Comparison of every network member against one service, contract and role. A list of facts per requirement: it ranks nothing by a score and decides nothing. */
export function FitView({ experts, skills, skillNames }: { experts: Expert[]; skills: ExpertSkill[]; skillNames: Record<string, string> }) {
  const [params, setParams] = useSearchParams(); const { data, loading, failed } = useRequirementData(); const [everyone, setEveryone] = useState(false); const today = todayIso();
  const set = (patch: Record<string, string>) => { const next = new URLSearchParams(params); Object.entries(patch).forEach(([k, v]) => v ? next.set(k, v) : next.delete(k)); setParams(next, { replace: true }); };
  if (failed) return <p role="alert" className="text-destructive">Vaatimuksia ei voitu lukea. Päivitä näkymä ja yritä uudelleen.</p>;
  if (loading) return <p className="text-sm text-muted-foreground">Ladataan…</p>;
  const cards = data.cards.filter(c => !c.archived_at && cardVersion(data.versions, c.id));
  if (!cards.length) return <p className="border-y py-8 text-muted-foreground">Soveltuvuutta voi verrata, kun vähintään yksi palvelukortti on tehty. Aloita näkymästä Palvelut ja vaatimukset.</p>;
  const card = cards.find(c => c.id === params.get('palvelu')) ?? cards[0]; const version = cardVersion(data.versions, card.id)!;
  const contracts = data.contracts.filter(k => k.card_id === card.id && !k.archived_at); const contract = contracts.find(k => k.id === params.get('sopimus')) ?? null;
  const role = version.roles.includes(params.get('rooli') ?? '') ? params.get('rooli')! : version.roles[0]; const scope: Scope = { card, version, contract, role };
  const base = { requirements: data.requirements, approvals: data.approvals, versionId: version.id, contractId: contract?.id ?? null, role, today };
  const rows = experts.filter(e => e.review_state !== 'hylätty' && (everyone || selectable(e) || e.id === params.get('henkilo'))).map(e => { const c = compare({ ...base, evidence: data.evidence, judgments: data.judgments, expertId: e.id }); return { e, c, ready: readiness(c), final: finalStatus({ ...base, expertId: e.id, versionState: version.state }) }; })
    .sort((a, b) => ORDER[a.ready.key] - ORDER[b.ready.key] || a.e.name.localeCompare(b.e.name, 'fi'));
  const open = rows.find(r => r.e.id === params.get('henkilo')) ?? null; const requirementCount = rows[0]?.c.results.length ?? compare({ ...base, evidence: [], judgments: [], expertId: '' }).results.length;
  return <>
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="space-y-1.5"><Label htmlFor="fit-card">Palvelu</Label><select id="fit-card" className={`${field} w-full`} value={card.id} onChange={e => set({ palvelu: e.target.value, sopimus: '', rooli: '' })}>{cards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      <div className="space-y-1.5"><Label htmlFor="fit-contract">Sopimus</Label><select id="fit-contract" className={`${field} w-full`} value={contract?.id ?? ''} onChange={e => set({ sopimus: e.target.value })}><option value="">Ilman sopimuskohtaisia tarkennuksia</option>{contracts.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select></div>
      <div className="space-y-1.5"><Label htmlFor="fit-role">Rooli</Label><select id="fit-role" className={`${field} w-full`} value={role} onChange={e => set({ rooli: e.target.value })}>{version.roles.map(r => <option key={r} value={r}>{r}</option>)}</select></div>
    </div>
    <p className="text-sm text-muted-foreground">Vaatimusversio {version.version} ({version.state === 'voimassa' ? `voimassa ${fiDate(version.valid_from)} alkaen` : 'luonnos: vertailu on esikatselu, eikä päätöksiä voi vielä kirjata'}) · {requirementCount} vaatimusta tälle roolille. Vertailu näyttää jokaisen vaatimuksen tilan erikseen. Se ei laske pisteitä eikä tee päätöksiä.</p>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={everyone} onChange={e => setEveryone(e.target.checked)} />Näytä myös hakijat ja passiiviset jäsenet</label>
    <div className="flex flex-wrap items-center justify-between gap-2"><p role="status" className="text-sm text-muted-foreground">{rows.length} henkilöä</p>
      {rows.length > 0 && <ListExport title={`Soveltuvuusarviot ${card.name}`} headers={['Henkilö', 'Vaatimusten täyttyminen', 'Päätöstila', 'Yhteistyötila', 'Avoimet pakolliset vaatimukset']} criteria={`Palvelu: ${card.name}${contract ? ` · Sopimus: ${contract.name}` : ''} · Rooli: ${role} · Versio ${version.version}${everyone ? ' · mukana hakijat ja passiiviset' : ''}. ${rows.length} henkilöä.`} rows={() => rows.map(({ e, c, ready, final }) => [e.name, ready.label, FINAL_LABEL[final], COLLABORATION_LABEL[collaboration(e)], c.mandatoryOpen.map(r => `${r.requirement.name}: ${OUTCOME_LABEL[r.outcome].toLocaleLowerCase('fi')}`).join('; ')])} />}</div>
    {!rows.length ? <p className="border-y py-8 text-muted-foreground">Verkostossa ei ole vielä aktiivisia asiantuntijoita.</p> : <ul className="divide-y border-y">{rows.map(({ e, c, ready, final }) => <li key={e.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
      <div className="min-w-0 flex-1 space-y-1.5"><Button variant="link" className="h-auto max-w-full whitespace-normal p-0 text-left text-base" onClick={() => set({ henkilo: e.id })}>{e.name}</Button>
        <p className="text-sm font-medium">{ready.label}</p><ThroughLine expertId={e.id} />
        {c.mandatoryOpen.length > 0 && <ul className="space-y-0.5 text-sm text-muted-foreground">{c.mandatoryOpen.map(r => <li key={r.requirement.id} className="break-words">{r.requirement.name}: {OUTCOME_LABEL[r.outcome].toLocaleLowerCase('fi')}</li>)}</ul>}
        <div className="flex flex-wrap gap-1.5"><Badge variant={isFinal(final) ? 'default' : 'outline'}>{FINAL_LABEL[final]}</Badge>{!selectable(e) && <Badge variant="outline">{COLLABORATION_LABEL[collaboration(e)]}</Badge>}</div></div>
      <Button size="sm" variant="outline" className="shrink-0" onClick={() => set({ henkilo: e.id })}>Avaa arvio</Button></li>)}</ul>}
    <Dialog open={!!open} onOpenChange={next => { if (!next) set({ henkilo: '' }); }}><DialogContent className="ws-dialog ws-area-experts max-h-[90dvh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{open?.e.name}</DialogTitle><DialogDescription>{card.name}{contract ? ` · ${contract.name}` : ''} · {role} · vaatimusversio {version.version}</DialogDescription></DialogHeader>
      {open && <FitDetail key={`${open.e.id}-${version.id}-${contract?.id ?? ''}-${role}`} expert={open.e} scope={scope} data={data} comparison={open.c} skills={skills.filter(s => s.expert_id === open.e.id).map(s => `${skillNames[s.skill_id] ?? 'Osaamisala'} (${LEVEL_LABEL[s.level]}, itse ilmoitettu)`)} />}</DialogContent></Dialog>
  </>;
}

function FitDetail({ expert, scope, data, comparison, skills }: { expert: Expert; scope: Scope; data: RequirementData; comparison: Comparison; skills: string[] }) {
  const today = todayIso(); const q = { approvals: data.approvals, expertId: expert.id, versionId: scope.version.id, contractId: scope.contract?.id ?? null, role: scope.role, today };
  const final = finalStatus({ ...q, requirements: data.requirements, versionState: scope.version.state }); const needed = customerApprovalNeeded(data.requirements, scope.version.id, q.contractId, scope.role);
  const [party, setParty] = useState<Approval['party'] | null>(null);
  return <div className="space-y-5">
    <section><h3>Vaatimukset yksitellen</h3>
      {!comparison.results.length ? <p className="text-sm text-muted-foreground">Tälle roolille ei ole määritelty vaatimuksia.</p> : <ul className="divide-y rounded-md border">{comparison.results.map(r => <li key={r.requirement.id} className="space-y-2 px-3 py-3 text-sm">
        <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 flex-1"><p className="break-words font-medium">{r.requirement.name}</p><p className="break-words text-muted-foreground">{CATEGORY_LABEL[r.requirement.category]} · {r.requirement.mandatory ? 'pakollinen' : 'katsotaan eduksi'} · {ruleText(r.requirement.rule, r.requirement.category)}{r.requirement.contract_id ? ' · sopimuskohtainen' : ''}</p></div><OutcomeBadge outcome={r.outcome} /></div>
        {r.requirement.detail && <p className="break-words">{r.requirement.detail}</p>}
        {r.requirement.open_interpretation && <p className="rounded-md border border-ws-bronze/40 bg-ws-bronze-light p-2">Tarkistettava tulkinta: {r.requirement.open_interpretation}</p>}
        <p className="break-words"><span className="font-medium">Peruste:</span> {r.basis}</p>
        {r.evidence.length > 0 && <div><p className="text-xs text-muted-foreground">Käytetty näyttö</p><ul className="mt-1 space-y-1">{r.evidence.map(e => <li key={e.id} className="flex flex-wrap items-center gap-2"><span className="min-w-0 break-words">{e.title} <span className="text-muted-foreground">({evidenceFacts(e)})</span></span><EvidenceStateBadge state={e.state} />{e.file_path && <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={() => downloadEvidenceFile(e.file_path!, e.file_name).catch(() => undefined)}><Download className="mr-1 h-3.5 w-3.5" />Liite</Button>}</li>)}</ul></div>}
        {r.requirement.rule.check === 'arvio' && <JudgmentForm expertId={expert.id} result={r} data={data} locked={scope.version.state === 'korvattu'} />}
      </li>)}</ul>}</section>

    <section><h3>Muu palvelua tukeva osaaminen</h3>
      <p className="mb-2 text-xs text-muted-foreground">Näitä ei ole kohdistettu tämän palvelun vaatimuksiin, joten ne eivät vaikuta vaatimusten täyttymiseen.</p>
      {!comparison.supporting.length && !skills.length && !expert.specialties ? <p className="text-sm text-muted-foreground">Ei muuta kirjattua osaamista.</p> : <ul className="space-y-1 text-sm">
        {comparison.supporting.map(e => <li key={e.id} className="flex flex-wrap items-center gap-2"><span className="min-w-0 break-words">{e.title} <span className="text-muted-foreground">({evidenceFacts(e)})</span></span><EvidenceStateBadge state={e.state} /></li>)}
        {skills.map(s => <li key={s} className="break-words">{s}</li>)}
        {expert.specialties && <li className="break-words">Erityisosaaminen (itse ilmoitettu vapaa teksti): {expert.specialties}</li>}</ul>}</section>

    <section><h3>Päätökset</h3>
      <div><Badge variant={isFinal(final) ? 'default' : 'outline'}>{FINAL_LABEL[final]}</Badge></div>
      <p className="mt-2 text-sm text-muted-foreground">{needed ? 'Tämä palvelu edellyttää tilaajan hyväksyntää. Henkilö on hyväksytty palveluun vasta, kun sekä KeudaPROn että tilaajan päätös on kirjattu.' : 'Tämä palvelu ei edellytä tilaajan hyväksyntää: KeudaPROn päätös riittää.'}</p>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2">{(['keudapro', 'tilaaja'] as const).map(p => { const d = decisionInForce(data.approvals, { ...q, party: p }); return <div key={p} className="rounded-md border p-3 text-sm"><dt className="text-xs text-muted-foreground">{PARTY_LABEL[p]}</dt>
        <dd className="space-y-1 break-words">{d ? <><p className="font-medium">{DECISION_LABEL[d.decision]} {fiDate(d.decided_on)}</p><p>Hyväksyjä: {d.approver_name}</p>{d.conditions && <p>Ehdot: {d.conditions}</p>}{d.note && <p>Perustelu: {d.note}</p>}{d.valid_until && <p>Voimassa {fiDate(d.valid_until)} asti</p>}{d.document_path ? <Button type="button" size="sm" variant="outline" onClick={() => downloadEvidenceFile(d.document_path!, d.document_name).catch(() => undefined)}><Download className="mr-2 h-4 w-4" />Päätösasiakirja</Button> : <p className="text-muted-foreground">Päätösasiakirjaa ei ole tallennettu.</p>}</> : <p className="text-muted-foreground">Ei kirjattu.</p>}
          {scope.version.state === 'voimassa' && <Button type="button" size="sm" variant={party === p ? 'default' : 'outline'} className="mt-1" onClick={() => setParty(party === p ? null : p)}>{d ? 'Kirjaa uusi päätös' : 'Kirjaa päätös'}</Button>}</dd></div>; })}</dl>
      {scope.version.state !== 'voimassa' && <p className="mt-3 text-sm text-muted-foreground">Päätöksiä voi kirjata, kun palvelukortin vaatimusversio on julkaistu.</p>}
      {party && <div className="mt-3 rounded-md border p-3"><ApprovalForm key={party} expert={expert} scope={scope} party={party} comparison={comparison} onDone={() => setParty(null)} /></div>}
    </section>
  </div>;
}

/** A person's case-by-case judgment of one requirement, always with a written reason and the evidence it rests on. */
function JudgmentForm({ expertId, result, data, locked }: { expertId: string; result: Result; data: RequirementData; locked: boolean }) {
  const refresh = useRequirementRefresh(); const current = data.judgments.find(j => j.expert_id === expertId && j.requirement_id === result.requirement.id);
  const linked = data.evidence.filter(e => e.expert_id === expertId && e.template_ids.includes(result.requirement.template_id) && e.state !== 'hylätty');
  const [open, setOpen] = useState(false); const [decision, setDecision] = useState(current?.decision ?? 'täyttyy'); const [reason, setReason] = useState(current?.reason ?? ''); const [picked, setPicked] = useState<string[]>(current?.evidence_ids ?? linked.filter(e => e.state === 'varmennettu').map(e => e.id));
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const run = async (work: () => Promise<unknown>) => { setBusy(true); setError(''); try { await work(); await refresh(); setOpen(false); } catch (e) { setError(reqError(e)); } finally { setBusy(false); } };
  if (locked) return null;
  const id = `judgment-${result.requirement.id}`;
  if (!open) return <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>{current ? 'Muuta arviota' : 'Kirjaa arvio'}</Button>{current && <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => { if (window.confirm('Poistetaanko kirjattu arvio?')) run(() => reqCall('exp_judgment_remove', { p_expert: expertId, p_requirement: result.requirement.id })); }}><Trash2 className="mr-2 h-4 w-4" />Poista arvio</Button>}{error && <p role="alert" className="w-full text-sm text-destructive">{error}</p>}</div>;
  return <form className="space-y-3 rounded-md border p-3" onSubmit={e => { e.preventDefault(); e.stopPropagation(); if (reason.trim().length < 3) { setError('Kirjoita arvion perustelu.'); return; } run(() => reqCall('exp_judgment_save', { p_expert: expertId, p_requirement: result.requirement.id, p_decision: decision, p_reason: reason, p_evidence: picked })); }}>
    <div className="space-y-1.5"><Label htmlFor={`${id}-decision`}>Arvio</Label><select id={`${id}-decision`} className={`${field} w-full`} value={decision} onChange={e => setDecision(e.target.value as typeof decision)}><option value="täyttyy">Vaatimus täyttyy</option><option value="ei täyty">Vaatimus ei täyty</option></select></div>
    <div className="space-y-1.5"><Label htmlFor={`${id}-reason`}>Perustelu *</Label><Textarea id={`${id}-reason`} rows={2} maxLength={2000} value={reason} onChange={e => setReason(e.target.value)} /></div>
    <fieldset className="space-y-1.5"><legend className="text-sm font-medium">Näyttö, johon arvio perustuu</legend>{!linked.length ? <p className="text-sm text-muted-foreground">Tähän vaatimukseen ei ole kohdistettu näyttöä. Lisää tai kohdista näyttö asiantuntijan kortilla.</p> : linked.map(e => <label key={e.id} className="flex flex-wrap items-center gap-2 text-sm"><input type="checkbox" checked={picked.includes(e.id)} onChange={ev => setPicked(ev.target.checked ? [...picked, e.id] : picked.filter(x => x !== e.id))} /><span className="min-w-0 break-words">{e.title}</span><EvidenceStateBadge state={e.state} /></label>)}</fieldset>
    {decision === 'täyttyy' && picked.some(p => linked.find(e => e.id === p)?.state !== 'varmennettu') && <p className="rounded-md border border-ws-bronze/40 bg-ws-bronze-light p-2 text-sm">Valittuna on näyttöä, jota KeudaPRO ei ole varmentanut. Kerro perustelussa, miksi se riittää.</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2"><Button type="submit" size="sm" disabled={busy}><Save className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : 'Tallenna arvio'}</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Peruuta</Button></div>
  </form>;
}

/** Records one decision in the approval register. KeudaPRO's own decision and the customer's decision are always separate entries. */
export function ApprovalForm({ expert, scope, party, comparison, onDone }: { expert: Expert; scope: Scope; party: Approval['party']; comparison: Comparison | null; onDone: () => void }) {
  const { user } = useAuth(); const staff = useStaffProfiles(); const refresh = useRequirementRefresh(); const today = todayIso();
  const me = (user && staff[user.id]?.display_name) || user?.email || '';
  const [f, setF] = useState({ decision: 'hyväksytty', approver_name: party === 'keudapro' ? me : '', decided_on: today, valid_until: '', conditions: '', note: '' }); const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const warnings = party === 'keudapro' && f.decision !== 'hylätty' && comparison ? approvalWarnings(comparison) : [];
  const id = (n: string) => `approval-${party}-${n}`; const set = (k: keyof typeof f, v: string) => setF(x => ({ ...x, [k]: v }));
  if (party === 'keudapro' && expert.review_state !== 'hyväksytty') return <p className="text-sm">KeudaPROn hyväksyvä päätös voidaan kirjata vasta, kun henkilö on hyväksytty verkostoon.</p>;
  const gaps = () => [!f.approver_name.trim() && 'hyväksyjän nimi', !f.decided_on && 'päätöksen päivä', f.decided_on > today && 'päätöksen päivä ei voi olla tulevaisuudessa', f.decision === 'ehdollinen' && !f.conditions.trim() && 'ehdot', (f.decision === 'hylätty' || warnings.length > 0) && !f.note.trim() && 'perustelu'].filter(Boolean) as string[];
  return <form className="grid gap-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); const missing = gaps(); if (missing.length) { setError(`Täydennä: ${missing.join(', ')}.`); return; }
    setBusy(true); setError(''); let uploaded: { path: string; name: string } | null = null;
    try { uploaded = file ? await uploadEvidenceFile(`paatokset/${expert.id}`, file) : null;
      await reqCall('exp_approval_record', { p: { expert_id: expert.id, version_id: scope.version.id, contract_id: scope.contract?.id ?? '', role: scope.role, party, ...f, document_path: uploaded?.path ?? '', document_name: uploaded?.name ?? '', snapshot: comparison ? snapshotOf(comparison) : null } });
      await refresh(); onDone(); } catch (err) { await removeEvidenceFile(uploaded?.path); setError(err instanceof Error && !/EXP_/.test(err.message) && uploaded === null && file ? err.message : reqError(err)); } finally { setBusy(false); } }}>
    <p className="text-sm font-medium sm:col-span-2">{PARTY_LABEL[party]}: {expert.name} · {scope.card.name}{scope.contract ? ` · ${scope.contract.name}` : ''} · {scope.role}</p>
    <div className="space-y-1.5"><Label htmlFor={id('decision')}>Päätös</Label><select id={id('decision')} className={`${field} w-full`} value={f.decision} onChange={e => set('decision', e.target.value)}><option value="hyväksytty">Hyväksytty</option><option value="ehdollinen">Hyväksytty ehdoin</option><option value="hylätty">Hylätty</option></select></div>
    <div className="space-y-1.5"><Label htmlFor={id('who')}>{party === 'tilaaja' ? 'Tilaajan hyväksyjä (nimi ja organisaatio) *' : 'Päätöksen tekijä *'}</Label><Input id={id('who')} maxLength={200} value={f.approver_name} onChange={e => set('approver_name', e.target.value)} /></div>
    <div className="space-y-1.5"><Label htmlFor={id('day')}>Päätöksen päivä *</Label><Input id={id('day')} type="date" max={today} value={f.decided_on} onChange={e => set('decided_on', e.target.value)} /></div>
    <div className="space-y-1.5"><Label htmlFor={id('until')}>Voimassa asti</Label><Input id={id('until')} type="date" value={f.valid_until} onChange={e => set('valid_until', e.target.value)} /></div>
    {f.decision === 'ehdollinen' && <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={id('conditions')}>Ehdot *</Label><Textarea id={id('conditions')} rows={2} maxLength={2000} value={f.conditions} onChange={e => set('conditions', e.target.value)} /></div>}
    {warnings.length > 0 && <div className="rounded-md border border-ws-bronze/40 bg-ws-bronze-light p-2 text-sm sm:col-span-2"><p className="font-medium">Pakollisia vaatimuksia on avoinna:</p><ul className="list-disc pl-5">{warnings.map(w => <li key={w}>{w}</li>)}</ul><p>Jos hyväksyt silti, perustele päätös alla.</p></div>}
    <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={id('note')}>Perustelu{f.decision === 'hylätty' || warnings.length ? ' *' : ''}</Label><Textarea id={id('note')} rows={2} maxLength={2000} value={f.note} onChange={e => set('note', e.target.value)} /></div>
    <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={id('file')}>Päätöstä koskeva asiakirja</Label><Input id={id('file')} type="file" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.heic,.heif" onChange={e => setFile(e.target.files?.[0] ?? null)} /><p className="text-xs text-muted-foreground">Esimerkiksi tilaajan allekirjoittama hyväksymisasiakirja. Asiakirjan näkee vain työtilan henkilökunta.</p></div>
    {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
    <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" disabled={busy}><Save className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : 'Kirjaa päätös'}</Button><Button type="button" variant="ghost" disabled={busy} onClick={onDone}>Peruuta</Button></div>
  </form>;
}
