import { ThroughLine } from '@/components/admin/ExpertOrganizations';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Plus, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ApprovalForm } from '@/components/admin/ExpertFit';
import { availabilityNow, fiDate, selectable, type Availability, type Expert } from '@/lib/expertNetwork';
import { DECISION_LABEL, finalStatus, isFinal, PARTY_LABEL, type Approval } from '@/lib/expertRequirements';
import { cardVersion, downloadEvidenceFile, fitLink, reqCall, reqError, todayIso, useRequirementData, useRequirementRefresh } from '@/lib/expertRequirementsData';
import { ListExport } from './ListExport';

const field = 'h-10 rounded-md border border-input bg-background px-3 text-sm';

/** The approval register: every recorded decision with who decided, when, on which requirement version, under which conditions and with which document. */
export function ApprovalsView({ experts }: { experts: Expert[] }) {
  const { data, loading, failed } = useRequirementData(); const refresh = useRequirementRefresh(); const today = todayIso();
  const [cardId, setCardId] = useState(''); const [party, setParty] = useState(''); const [all, setAll] = useState(false); const [adding, setAdding] = useState(false);
  const [revoke, setRevoke] = useState<string | null>(null); const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  if (failed) return <p role="alert" className="text-destructive">Hyväksyntärekisteriä ei voitu lukea. Päivitä näkymä ja yritä uudelleen.</p>;
  if (loading) return <p className="text-sm text-muted-foreground">Ladataan…</p>;
  const name = (id: string) => experts.find(e => e.id === id)?.name ?? 'Poistettu henkilö'; const card = (id: string) => data.cards.find(c => c.id === id); const version = (id: string) => data.versions.find(v => v.id === id);
  const state = (a: Approval) => a.revoked_at ? `Kumottu ${fiDate(a.revoked_at)}: ${a.revoke_reason ?? ''}` : a.valid_until && a.valid_until < today ? `Päättynyt ${fiDate(a.valid_until)}` : version(a.version_id)?.state !== 'voimassa' ? 'Aiempi vaatimusversio: tarkistettava uudelleen' : 'Voimassa';
  const rows = data.approvals.filter(a => (!cardId || a.card_id === cardId) && (!party || a.party === party) && (all || state(a) === 'Voimassa')).sort((a, b) => b.decided_on.localeCompare(a.decided_on) || b.created_at.localeCompare(a.created_at));
  return <>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5"><Label htmlFor="approvals-card">Palvelu</Label><select id="approvals-card" className={field} value={cardId} onChange={e => setCardId(e.target.value)}><option value="">Kaikki palvelut</option>{data.cards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div className="space-y-1.5"><Label htmlFor="approvals-party">Päättäjä</Label><select id="approvals-party" className={field} value={party} onChange={e => setParty(e.target.value)}><option value="">KeudaPRO ja tilaaja</option><option value="keudapro">KeudaPRO</option><option value="tilaaja">Tilaaja</option></select></div>
        <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />Näytä myös kumotut ja vanhat</label>
      </div>
      <div className="flex flex-wrap gap-2">{rows.length > 0 && <ListExport title="Hyväksynnät" headers={['Henkilö', 'Palvelu', 'Sopimus', 'Rooli', 'Vaatimusversio', 'Päättäjä', 'Päätös', 'Hyväksyjä', 'Päätöspäivä', 'Voimassa asti', 'Tila', 'Ehdot']} criteria={`Rajaus: ${cardId ? (card(cardId)?.name ?? 'valittu palvelu') : 'kaikki palvelut'} · ${party ? PARTY_LABEL[party as Approval['party']] : 'KeudaPRO ja tilaaja'}${all ? ' · mukana kumotut ja vanhat' : ' · vain voimassa olevat'}. ${rows.length} päätöstä.`} rows={() => rows.map(a => { const c = card(a.card_id); const v = version(a.version_id); const k = data.contracts.find(x => x.id === a.contract_id); return [name(a.expert_id), c?.name ?? 'Poistettu palvelu', k?.name ?? '', a.role, v?.version ?? '', PARTY_LABEL[a.party], DECISION_LABEL[a.decision], a.approver_name, fiDate(a.decided_on), a.valid_until ? fiDate(a.valid_until) : '', state(a), a.conditions ?? '']; })} />}<Button onClick={() => setAdding(true)}><Plus className="mr-2 h-4 w-4" />Kirjaa päätös</Button></div>
    </div>
    <p className="text-sm text-muted-foreground">KeudaPROn sisäinen päätös ja tilaajan päätös ovat eri rivejä. Henkilö on hyväksytty palveluun vasta, kun vaaditut päätökset ovat molemmat voimassa. Tilaa ei voi asettaa käsin.</p>
    <p role="status" className="text-sm text-muted-foreground">{rows.length} päätöstä</p>
    {!rows.length ? <p className="border-y py-8 text-muted-foreground">Ei kirjattuja päätöksiä näillä rajauksilla.</p> : <ul className="divide-y border-y">{rows.map(a => { const c = card(a.card_id); const v = version(a.version_id); const k = data.contracts.find(x => x.id === a.contract_id); return <li key={a.id} className="space-y-2 py-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 flex-1"><p className="break-words text-base font-medium">{name(a.expert_id)}</p><p className="break-words">{c?.name ?? 'Poistettu palvelu'}{k ? ` · ${k.name}` : ''} · {a.role} · vaatimusversio {v?.version ?? '?'}</p></div>
        <div className="flex flex-wrap gap-1.5"><Badge variant="outline">{PARTY_LABEL[a.party]}</Badge><Badge variant={a.decision === 'hylätty' ? 'outline' : 'default'}>{DECISION_LABEL[a.decision]}</Badge></div></div>
      <p className="break-words">Hyväksyjä: {a.approver_name} · päätös {fiDate(a.decided_on)}{a.valid_until ? ` · voimassa ${fiDate(a.valid_until)} asti` : ''}</p>
      {a.conditions && <p className="break-words">Ehdot: {a.conditions}</p>}{a.note && <p className="break-words">Perustelu: {a.note}</p>}
      <p className="break-words text-muted-foreground">{state(a)}</p>
      <div className="flex flex-wrap items-center gap-2">
        {a.document_path ? <Button size="sm" variant="outline" onClick={() => downloadEvidenceFile(a.document_path!, a.document_name).catch(() => setError('Asiakirjaa ei voitu avata.'))}><Download className="mr-2 h-4 w-4" />Päätösasiakirja</Button> : <span className="text-muted-foreground">Ei päätösasiakirjaa</span>}
        {c && <Button asChild size="sm" variant="ghost"><Link to={fitLink({ card: a.card_id, role: a.role, contract: a.contract_id, expert: a.expert_id })}>Avaa arvio</Link></Button>}
        {!a.revoked_at && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => { setRevoke(a.id); setReason(''); setError(''); }}><Undo2 className="mr-2 h-4 w-4" />Kumoa päätös</Button>}
      </div>
      {revoke === a.id && <form className="flex flex-wrap items-end gap-2 rounded-md border p-3" onSubmit={async e => { e.preventDefault(); if (reason.trim().length < 3) { setError('Kirjoita kumoamisen syy.'); return; } setBusy(true); setError(''); try { await reqCall('exp_approval_revoke', { p_id: a.id, p_reason: reason }); await refresh(); setRevoke(null); } catch (err) { setError(reqError(err)); } finally { setBusy(false); } }}>
        <div className="min-w-0 flex-1 space-y-1.5"><Label htmlFor={`revoke-${a.id}`}>Kumoamisen syy *</Label><Input id={`revoke-${a.id}`} maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></div>
        <Button type="submit" size="sm" disabled={busy}>{busy ? 'Kumotaan…' : 'Kumoa päätös'}</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setRevoke(null)}>Peruuta</Button>
        <p className="w-full text-xs text-muted-foreground">Kumottu päätös jää rekisteriin näkyviin, mutta sitä ei enää lasketa voimassa olevaksi.</p></form>}
    </li>; })}</ul>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Dialog open={adding} onOpenChange={setAdding}><DialogContent className="ws-dialog ws-area-experts max-h-[90dvh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>Kirjaa päätös</DialogTitle><DialogDescription>Valitse henkilö, palvelu, rooli ja kumman osapuolen päätös kirjataan.</DialogDescription></DialogHeader>
      {adding && <NewApproval experts={experts} onDone={() => setAdding(false)} />}</DialogContent></Dialog>
  </>;
}

function NewApproval({ experts, onDone }: { experts: Expert[]; onDone: () => void }) {
  const { data } = useRequirementData(); const cards = data.cards.filter(c => !c.archived_at && data.versions.some(v => v.card_id === c.id && v.state === 'voimassa'));
  const people = experts.filter(e => e.review_state !== 'hylätty').sort((a, b) => a.name.localeCompare(b.name, 'fi'));
  const [expertId, setExpertId] = useState(''); const [cardId, setCardId] = useState(cards[0]?.id ?? ''); const [contractId, setContractId] = useState(''); const [role, setRole] = useState(''); const [party, setParty] = useState<Approval['party']>('tilaaja');
  if (!cards.length) return <p className="text-sm">Päätöksiä voi kirjata, kun vähintään yhden palvelukortin vaatimusversio on julkaistu.</p>;
  const card = cards.find(c => c.id === cardId) ?? cards[0]; const version = data.versions.find(v => v.card_id === card.id && v.state === 'voimassa')!; const contracts = data.contracts.filter(k => k.card_id === card.id && !k.archived_at);
  const contract = contracts.find(k => k.id === contractId) ?? null; const activeRole = version.roles.includes(role) ? role : version.roles[0]; const expert = people.find(e => e.id === expertId) ?? null;
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5"><Label htmlFor="new-approval-expert">Henkilö *</Label><select id="new-approval-expert" className={`${field} w-full`} value={expertId} onChange={e => setExpertId(e.target.value)}><option value="">Valitse henkilö</option>{people.map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></div>
      <div className="space-y-1.5"><Label htmlFor="new-approval-party">Kenen päätös</Label><select id="new-approval-party" className={`${field} w-full`} value={party} onChange={e => setParty(e.target.value as Approval['party'])}><option value="tilaaja">Tilaajan päätös</option><option value="keudapro">KeudaPROn sisäinen päätös</option></select></div>
      <div className="space-y-1.5"><Label htmlFor="new-approval-card">Palvelu</Label><select id="new-approval-card" className={`${field} w-full`} value={card.id} onChange={e => { setCardId(e.target.value); setContractId(''); setRole(''); }}>{cards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      <div className="space-y-1.5"><Label htmlFor="new-approval-contract">Sopimus</Label><select id="new-approval-contract" className={`${field} w-full`} value={contract?.id ?? ''} onChange={e => setContractId(e.target.value)}><option value="">Koko palvelu, ei sopimuskohtainen</option>{contracts.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select></div>
      <div className="space-y-1.5"><Label htmlFor="new-approval-role">Rooli</Label><select id="new-approval-role" className={`${field} w-full`} value={activeRole} onChange={e => setRole(e.target.value)}>{version.roles.map(r => <option key={r} value={r}>{r}</option>)}</select></div>
      <p className="self-end text-sm text-muted-foreground">Vaatimusversio {version.version}, voimassa {fiDate(version.valid_from)} alkaen</p>
    </div>
    {!expert ? <p className="text-sm text-muted-foreground">Valitse henkilö, niin päätöksen tiedot avautuvat.</p> : <div className="rounded-md border p-3"><ApprovalForm key={`${expert.id}-${party}-${version.id}-${contract?.id ?? ''}-${activeRole}`} expert={expert} scope={{ card, version, contract, role: activeRole }} party={party} comparison={null} onDone={onDone} /></div>}
    {expert && party === 'keudapro' && <p className="text-xs text-muted-foreground">Sisäinen päätös kannattaa kirjata Soveltuvuusarviot-näkymästä, jolloin vaatimusten vertailu tallentuu päätöksen mukaan.</p>}
  </div>;
}

/** Availability beside approval: who is approved for a service is one fact, whether they have time is another, and neither implies the other. */
export function CapacityView({ experts, availability }: { experts: Expert[]; availability: Availability[] }) {
  const { data, failed } = useRequirementData(); const [cardId, setCardId] = useState(''); const today = todayIso();
  const cards = data.cards.filter(c => !c.archived_at && data.versions.some(v => v.card_id === c.id && v.state === 'voimassa'));
  const approvedFor = (e: Expert) => cards.filter(c => { const v = cardVersion(data.versions, c.id)!; return [null, ...data.contracts.filter(k => k.card_id === c.id && !k.archived_at)].some(k => v.roles.some(role => isFinal(finalStatus({ approvals: data.approvals, requirements: data.requirements, expertId: e.id, versionId: v.id, versionState: v.state, contractId: k?.id ?? null, role, today })))); });
  const rows = experts.filter(selectable).map(e => ({ e, services: approvedFor(e), periods: availability.filter(a => a.expert_id === e.id) })).filter(r => !cardId || r.services.some(c => c.id === cardId)).sort((a, b) => a.e.name.localeCompare(b.e.name, 'fi'));
  const label = { käytettävissä: 'Käytettävissä nyt', estynyt: 'Ei käytettävissä nyt', 'ei ilmoitettu': 'Saatavuutta ei ilmoitettu' } as const;
  return <>
    <div className="space-y-1.5"><Label htmlFor="capacity-card">Näytä palveluun hyväksytyt</Label><select id="capacity-card" className={`${field} w-full sm:w-auto`} value={cardId} onChange={e => setCardId(e.target.value)}><option value="">Kaikki aktiiviset asiantuntijat</option>{cards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
    <p className="text-sm text-muted-foreground">Hyväksyntä kertoo, saako henkilö toimia palvelussa. Saatavuus kertoo, ehtiikö hän. Kumpikaan ei varaa häntä koulutukseen: varaukset tehdään koulutuksen kortilla.</p>
    {failed && <p role="alert" className="text-sm text-destructive">Hyväksyntöjä ei voitu lukea, joten palvelut puuttuvat listalta.</p>}
    <div className="flex flex-wrap items-center justify-between gap-2"><p role="status" className="text-sm text-muted-foreground">{rows.length} asiantuntijaa</p>
      {rows.length > 0 && <ListExport title="Asiantuntijoiden kapasiteetti" headers={['Asiantuntija', 'Saatavuus nyt', 'Ottaa uusia tehtäviä', 'Hyväksytty palveluihin', 'Ilmoitettu kapasiteetti', 'Tulevat merkinnät']} criteria={`Rajaus: ${cardId ? (cards.find(c => c.id === cardId)?.name ?? 'valittu palvelu') : 'kaikki aktiiviset asiantuntijat'}. ${rows.length} asiantuntijaa.`} rows={() => rows.map(({ e, services, periods }) => { const now = availabilityNow(periods); const next = periods.filter(p => new Date(p.ends_at) > new Date()).slice(0, 3); return [e.name, label[now], e.open_to_work ? 'Kyllä' : 'Ei', services.map(c => c.name).join(', '), e.capacity_note ?? '', next.map(p => `${p.kind === 'estynyt' ? 'ei käytettävissä' : 'käytettävissä'} ${fiDate(p.starts_at)}–${fiDate(p.ends_at)}`).join('; ')]; })} />}</div>
    {!rows.length ? <p className="border-y py-8 text-muted-foreground">{cardId ? 'Tähän palveluun ei ole vielä hyväksytty ketään.' : 'Verkostossa ei ole vielä aktiivisia asiantuntijoita.'}</p> : <ul className="divide-y border-y">{rows.map(({ e, services, periods }) => { const now = availabilityNow(periods); const next = periods.filter(p => new Date(p.ends_at) > new Date()).slice(0, 3); return <li key={e.id} className="space-y-1.5 py-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2"><Link className="min-w-0 break-words text-base font-medium text-primary underline-offset-4 hover:underline" to={`/admin/asiantuntijat?asiantuntija=${e.id}`}>{e.name}</Link><div className="flex flex-wrap gap-1.5"><Badge variant={now === 'käytettävissä' ? 'default' : 'outline'}>{label[now]}</Badge>{!e.open_to_work && <Badge variant="outline">Ei ota uusia tehtäviä</Badge>}</div></div><ThroughLine expertId={e.id} />
      <p className="break-words">Hyväksytty palveluihin: {services.length ? services.map(c => c.name).join(', ') : 'ei palvelukohtaisia hyväksyntöjä'}</p>
      <p className="break-words text-muted-foreground">{e.capacity_note ? `Ilmoitettu kapasiteetti: ${e.capacity_note}` : 'Kapasiteettia ei ole ilmoitettu'}{next.length ? ` · Merkinnät: ${next.map(p => `${p.kind === 'estynyt' ? 'ei käytettävissä' : 'käytettävissä'} ${fiDate(p.starts_at)}–${fiDate(p.ends_at)}`).join('; ')}` : ''}</p>
    </li>; })}</ul>}
  </>;
}
