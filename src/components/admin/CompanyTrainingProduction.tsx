import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { StepButton } from './StepButton';
import { useCompanyHandoffs } from '@/hooks/useCompanyHandoffs';
import { handoffSteps, handoffStepGaps, participantGaps, HANDOFF_STAGE, type HandoffStepKey } from '@/lib/handoffSteps';
import { useAuth } from '@/hooks/useAuth';
import { plannedParticipants } from '@/lib/programmeDefaults';
import { NextStep } from './NextStep';
import { receiveHref, salesTaskHref, trainingTaskHref } from '@/lib/workspaceNextStep';
import { useFlowTaskFocus } from '@/hooks/useFlowTaskFocus';
import { WorkspacePerson } from "./WorkspacePerson";
import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ArrowRight, Plus, Save, Check, Undo2, Trash2, Pencil } from 'lucide-react';
import { listTrainerProgrammes, companyWorkflow, companyErrorText, buildCapacity, readinessLabel, programmeWindow, type CapacityStationInput, type CapacitySlotInput, type CompanySnapshot } from '@/lib/companyTrainingWorkflow';
import { helsinkiLocal as local } from '@/lib/helsinkiTime';
import { readSessions, sessionFromWindow, sessionGaps, sessionLabel, sessionsFromOffer, sessionSummary, openSessions, storeSessions, type SessionRow } from '@/lib/programmeSessions';
import { sessionsPending } from '@/lib/stepChecks';
import { SessionsPanel, sessionFieldId } from './SessionsPanel';
import { QuickAddTrainer } from './QuickAddTrainer';
import { registeredTrainerOptions } from '@/lib/registeredTrainers';

const db = supabase as any;
// Every write goes through the companyWorkflow port; UI renders only the state read back afterwards.
const rpc = async (name: string, args: Record<string, unknown>) => { const { data, error } = await db.rpc(name, args); if (error) throw new Error(error.message || 'rpc_failed'); return data; };
const workflow = companyWorkflow(rpc);
const fmt = (iso?: string) => iso ? new Date(iso).toLocaleString('fi-FI', { timeZone: 'Europe/Helsinki', dateStyle: 'short', timeStyle: 'short' }) : '–';
const Status = ({ error, result }: { error: string; result: string }) => <>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}{result && <p role="status" className="text-sm text-primary">{result}</p>}</>;
function Missing({ items }: { items: string[] }) {
  return items.length ? <ul className="list-disc space-y-0.5 pl-5 text-sm text-destructive">{items.map((m, i) => <li key={i}>{readinessLabel(m)}</li>)}</ul> : <p className="text-sm text-primary">Ei puutteita.</p>;
}

/* ---------- Kouluttajan rajattu kapasiteettinäkymä ---------- */
export function CompanyTrainerCapacity() {
  useFlowTaskFocus();
  const [params, setParams] = useSearchParams();
  const id = params.get('ohjelma') ?? '';
  const open = (next: string) => { const n = new URLSearchParams(params); n.set('ohjelma', next); setParams(n, { replace: true }); };
  const list = useQuery({ queryKey: ['company_trainer_list'], retry: false, queryFn: () => listTrainerProgrammes(rpc) });
  const stateText = (s: string) => ({ draft: 'Luonnos', approved: 'Ohjelma hyväksytty', superseded: 'Korvattu', cancelled: 'Peruttu' } as Record<string, string>)[s] ?? s;
  return <section className="space-y-3 rounded-lg border bg-background p-4">
    <h2 className="text-lg font-semibold text-keuda-blue">Yrityskoulutuksen kapasiteetti</h2>
    <p className="text-sm text-muted-foreground">Sinulle nimetyt ohjelmat. Yrityksen nimi näkyy; yhteystiedot ja hinnat eivät näy.</p>
    {list.isPending && <p role="status" className="text-sm">Ladataan omia ohjelmia…</p>}
    {list.isError && <p role="alert" className="text-sm text-destructive">Omia ohjelmia ei voitu lukea.</p>}
    {list.data?.length === 0 && <p className="text-sm text-muted-foreground">Sinulle ei ole nimetty yrityskoulutuksen ohjelmia.</p>}
    {!!list.data?.length && <ul aria-label="Omat ohjelmat" className="divide-y rounded border">{list.data.map(p => <li key={p.id}><Button variant="ghost" type="button" aria-current={p.id === id || undefined} onClick={() => open(p.id)} className={`h-auto w-full flex-wrap justify-start gap-2 whitespace-normal p-3 text-left text-sm ${p.id === id ? 'bg-muted' : ''}`}>
      <span className="w-full break-words font-semibold text-keuda-blue">{p.company_name ?? 'Yrityksen nimi puuttuu'}</span><span>{programmeWindow(null, p.starts_at ?? undefined, p.ends_at ?? undefined)}</span><Badge variant="outline">Revisio {p.revision}</Badge><Badge variant="secondary">{stateText(p.state)}</Badge><Badge variant={p.capacity_approved ? 'default' : 'outline'}>{p.capacity_approved ? 'Kapasiteetti hyväksytty' : 'Kapasiteetti hyväksymättä'}</Badge>
    </Button></li>)}</ul>}
    {id && <TrainerProgramme key={id} id={id} onRevision={open} />}
  </section>;
}

/* ---------- Henkilöstön kapasiteettipaneeli (kouluttaja tai tuotantovastaava) ---------- */
export function CompanyCapacityPanel({ programmeId, onChanged, compact = false }: { programmeId: string; onChanged: () => Promise<unknown>; compact?: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['company_capacity', programmeId], retry: false, queryFn: () => workflow.read(programmeId) });
  const me = useQuery({ queryKey: ['me_id'], queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null });
  return <section className={compact ? 'space-y-2' : 'space-y-2 rounded border p-3'}>
    {!compact && <h3 className="text-base font-semibold text-keuda-blue">Kapasiteetti</h3>}
    {!compact && <p className="text-xs text-muted-foreground">Vastuukouluttaja tai tuotantovastaava voi tallentaa ja hyväksyä. Useimmissa koulutuksissa riittää osallistujamäärä: aseta se ja paina Tallenna ja hyväksy kapasiteetti.</p>}
    {q.isPending && <p role="status" className="text-sm">Ladataan kapasiteettia…</p>}
    {q.isError && <p role="alert" className="text-sm text-destructive">{companyErrorText(q.error)}</p>}
    {q.data && me.data && me.data !== (q.data as any).responsible_trainer_id && !(compact && me.data === (q.data as any).production_owner_id) && <p className="rounded-md border border-dashed bg-muted/40 p-2 text-sm">{me.data === (q.data as any).production_owner_id ? 'Voit tallentaa ja hyväksyä kapasiteetin tästä kouluttajan puolesta. Kouluttaja voi tehdä saman omalla tunnuksellaan (Tuotanto → Yrityskoulutuksen kapasiteetti).' : 'Vastuukouluttaja tai tuotantovastaava tallentaa ja hyväksyy kapasiteetin. Sinun ei tarvitse tehdä tässä mitään.'}</p>}
    {q.data && me.data && (me.data === (q.data as any).responsible_trainer_id || me.data === (q.data as any).production_owner_id) && <CapacityForm canSave compact={compact} onBehalf={me.data !== (q.data as any).responsible_trainer_id} key={q.data.id} snap={q.data} onSaved={async () => { qc.removeQueries({ queryKey: ['company_capacity'] }); await onChanged(); }} reload={async () => { await qc.refetchQueries({ queryKey: ['company_capacity', programmeId] }); await onChanged(); }} />}
  </section>;
}

function TrainerProgramme({ id, onRevision }: { id: string; onRevision: (id: string) => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['company_trainer', id], retry: false, queryFn: () => workflow.read(id) });
  if (q.isPending) return <p role="status" className="text-sm">Ladataan ohjelmaa…</p>;
  if (q.isError) return <p role="alert" className="text-sm text-destructive">{companyErrorText(q.error)}</p>;
  return <CapacityForm key={q.data.id} snap={q.data} onSaved={async next => { qc.removeQueries({ queryKey: ['company_trainer'] }); await qc.invalidateQueries({ queryKey: ['company_trainer_list'] }); onRevision(next); }} reload={() => Promise.all([qc.refetchQueries({ queryKey: ['company_trainer', id] }), qc.refetchQueries({ queryKey: ['company_trainer_list'] })])} />;
}

function CapacityForm({ snap, onSaved, reload, canSave = true, onBehalf = false, compact = false }: { snap: CompanySnapshot & { resources?: any[] }; onSaved: (id: string) => Promise<void>; reload: () => Promise<unknown>; canSave?: boolean; onBehalf?: boolean; compact?: boolean }) {
  const { isEditor } = useAuth();
  const caseId = 'case_lead_id' in snap && typeof snap.case_lead_id === 'string' ? snap.case_lead_id : null;
  const capacityHref = isEditor && caseId ? salesTaskHref(caseId, 'capacity') : `/admin/tuotanto?${new URLSearchParams({ ohjelma: snap.id, tehtava: 'capacity' })}`;
  const cap = (snap.capacity ?? {}) as any;
  const trainerId: string = cap.responsibleTrainerId ?? '';
  const machines: string[] = (Array.isArray((snap as any).resources) ? (snap as any).resources : Array.isArray((snap as any).resource_plan) ? (snap as any).resource_plan : []).map((r: any) => String(r.resourceId)).filter(Boolean);
  // An unsaved capacity starts from the participant count the customer was offered; it stays a visible, editable proposal.
  const offered = Array.isArray(cap.participantIds) && cap.participantIds.length ? null : plannedParticipants((snap as any).programme?.text);
  const [participants, setParticipants] = useState<number>(Array.isArray(cap.participantIds) && cap.participantIds.length ? cap.participantIds.length : offered ?? 0);
  const [stations, setStations] = useState<CapacityStationInput[]>(Array.isArray(cap.stations) ? cap.stations.map(({ trainerIds, ...s }: any) => s) : []);
  const [slots, setSlots] = useState<CapacitySlotInput[]>(Array.isArray(cap.slots) ? cap.slots.map((s: any) => ({ stationId: s.stationId, participantId: s.participantId, machineId: s.machineId, startsAt: local(s.startsAt), endsAt: local(s.endsAt) })) : []);
  const [initial] = useState({ participants, stations, slots });
  const [editing, setEditing] = useState(!Array.isArray(cap.participantIds) || cap.participantIds.length === 0);
  const [keepCount, setKeepCount] = useState<number | null>(null);
  const sourceCount = plannedParticipants((snap as any).programme?.text);
  const dirty = JSON.stringify({ participants, stations, slots }) !== JSON.stringify(initial);
  const clearDirty = useUnsavedChanges(dirty);
  const cancel = () => { setParticipants(initial.participants); setStations(initial.stations); setSlots(initial.slots); setEditing(false); };
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [result, setResult] = useState('');
  const run = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); setError(''); setResult(''); try { await fn(); setResult(ok); } catch (e) { setError(companyErrorText(e)); } finally { setBusy(false); } };
  const pIds = Array.from({ length: Math.max(0, participants) }, (_, i) => `p${i + 1}`);
  const setSt = (i: number, patch: Partial<CapacityStationInput>) => setStations(stations.map((s, j) => j === i ? { ...s, ...patch } : s));
  const setSl = (i: number, patch: Partial<CapacitySlotInput>) => setSlots(slots.map((s, j) => j === i ? { ...s, ...patch } : s));
  const num = (v: string) => Number(v.replace(',', '.'));
  const s0Machine = (ids?: string[]) => ids?.[0] ?? '';
  const shortId = (m: string) => `Kone ${m.slice(-4)}`;
  const capacityMissing = snap.readiness.missing.filter(m => !['handoff_not_accepted', 'preparation_tasks_open', 'blockers_open', 'confirmed_order_delivery_missing', 'programme_unapproved'].includes(m));
  const capacityDone = !snap.readiness.missing.some(m => ['capacity_unapproved', 'capacity_shape', 'capacity_empty', 'stale_approval'].includes(m));
  const pid = `ct-participants-${snap.id}`;
  const saveGaps = [...(trainerId ? [] : ['Vastuukouluttaja – nimeä ensin ohjelmalle vastuukouluttaja']), ...participantGaps(participants, pid)];
  return <div data-flow-task="capacity" className={compact ? 'space-y-4' : 'space-y-4 border-t pt-3'}>
    {!isEditor && <NextStep owner={snap.programme?.trainers?.[0]} step={{ stage: capacityDone ? 'Kapasiteetti hyväksytty' : 'Kapasiteetin valmistelu', role: 'Vastuukouluttaja', ownerId: trainerId, issues: capacityMissing, progress: { current: capacityDone ? -1 : 0, steps: [{ key: 'capacity', label: 'Kapasiteetti', done: capacityDone }] }, action: { label: 'Tarkista osallistujamäärä ja kapasiteetti', href: capacityHref } }} />}
    {snap.company_name !== undefined && <h3 className="break-words text-base font-semibold text-keuda-blue">{snap.company_name ?? 'Yrityksen nimi puuttuu'}</h3>}
    {!compact && <>
    <div className="flex flex-wrap items-center gap-2 text-sm"><Badge variant="outline">Revisio {snap.revision}</Badge><span>{programmeWindow(snap.programme)}</span></div>
    <div className="text-sm"><WorkspacePerson person={{ id: trainerId }} name={snap.programme?.trainers?.[0] ?? "Vastuukouluttaja"} role="Vastuukouluttaja" /></div><p className="whitespace-pre-wrap text-sm">{snap.programme?.text}</p>
    </>}
    <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-semibold">Osallistujat ja kapasiteetti</h4><Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil className="mr-2 h-4 w-4" />Muokkaa tietoja</Button></div>
    {sourceCount !== null && sourceCount !== participants && sourceCount !== keepCount && <div className="space-y-2 border-l-2 border-primary pl-3 text-sm"><p>Ohjelmassa osallistujamäärä on {sourceCount}, kapasiteetissa {participants || 'ei täytetty'}. Nykyistä määrää ei ole muutettu.</p><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" onClick={() => { setEditing(true); setParticipants(sourceCount); }}>Ota ohjelman määrä</Button><Button type="button" variant="ghost" size="sm" onClick={() => setKeepCount(sourceCount)}>Säilytä kapasiteetin määrä</Button></div></div>}
    <fieldset disabled={!editing} className="space-y-3"><div className="max-w-[16rem]"><label htmlFor={pid} className="text-sm font-medium">Osallistujamäärä</label><Input id={pid} type="number" inputMode="numeric" min={1} max={500} placeholder="esim. 20" value={participants || ''} onChange={e => setParticipants(Math.trunc(num(e.target.value)) || 0)} /><p className="mt-1 text-xs text-muted-foreground">{offered && participants === offered ? 'Ehdotus: tarjouksessa asiakkaalle kerrottu osallistujamäärä. Muuta, jos määrä on tarkentunut.' : 'Arvio riittää, jos tarkka määrä ei ole vielä tiedossa.'}</p></div>
    <details open={stations.length > 0 || slots.length > 0 || undefined} className="rounded-md border p-2"><summary className="cursor-pointer text-sm">Rastit ja harjoitusvuorot – vain konekoulutuksissa (valinnainen)</summary><div className="mt-3 space-y-4">
    <div className="space-y-2"><h3 className="text-sm font-semibold">Rastit (valinnainen)</h3>
      {stations.length === 0 && <p className="text-xs text-muted-foreground">Ei rasteja – sopii tekoäly- ja yleiskoulutuksiin, joissa ei käytetä koneita.</p>}
      {stations.map((s, i) => <div key={i} className="grid gap-2 rounded border p-2 sm:grid-cols-7">
        <Input aria-label={`Rasti ${i + 1} tunnus`} value={s.id} onChange={e => setSt(i, { id: e.target.value })} />
        <select aria-label={`Rasti ${i + 1} pakollisuus`} className="h-10 rounded-md border border-input bg-background px-2 text-sm" value={s.requirement} onChange={e => setSt(i, { requirement: e.target.value as any })}><option value="required">Pakollinen</option><option value="optional">Valinnainen</option></select>
        <Input aria-label={`Rasti ${i + 1} ohjattu min`} title="Ohjattu aika (min)" inputMode="numeric" value={s.guidedMinutes} onChange={e => setSt(i, { guidedMinutes: num(e.target.value) })} />
        <Input aria-label={`Rasti ${i + 1} siirtymä min`} title="Siirtymä (min)" inputMode="numeric" value={s.transitionMinutes} onChange={e => setSt(i, { transitionMinutes: num(e.target.value) })} />
        <Input aria-label={`Rasti ${i + 1} rinnakkain`} title="Turvallisesti rinnakkain" inputMode="numeric" value={s.safeParallel} onChange={e => setSt(i, { safeParallel: num(e.target.value) })} />
        <Input aria-label={`Rasti ${i + 1} per kouluttaja`} title="Osallistujia per kouluttaja" inputMode="numeric" value={s.participantsPerTrainer} onChange={e => setSt(i, { participantsPerTrainer: num(e.target.value) })} />
        <div className="flex flex-wrap items-center gap-2 text-xs">{machines.map(m => <label key={m} className="flex items-center gap-1"><input type="checkbox" checked={s.machineIds.includes(m)} onChange={e => setSt(i, { machineIds: e.target.checked ? [...s.machineIds, m] : s.machineIds.filter(x => x !== m) })} />{shortId(m)}</label>)}<Button size="icon" variant="ghost" aria-label={`Poista rasti ${i + 1}`} onClick={() => setStations(stations.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button></div>
      </div>)}
      <p className="text-xs text-muted-foreground">Sarakkeet: tunnus · pakollisuus · ohjattu aika min · siirtymä min · turvallisesti rinnakkain · osallistujia per kouluttaja · koneet</p>
      <Button size="sm" variant="outline" onClick={() => setStations([...stations, { id: `s${stations.length + 1}`, requirement: 'required', guidedMinutes: 60, transitionMinutes: 0, safeParallel: 1, participantsPerTrainer: 1, machineIds: [] }])}><Plus className="mr-1 h-4 w-4" />Lisää rasti</Button>
    </div>
    <div className="space-y-2"><h3 className="text-sm font-semibold">Harjoitusvuorot</h3>
      {slots.map((s, i) => <div key={i} className="grid gap-2 sm:grid-cols-6">
        <select aria-label={`Vuoro ${i + 1} rasti`} className="h-10 rounded-md border border-input bg-background px-2 text-sm" value={s.stationId} onChange={e => setSl(i, { stationId: e.target.value })}><option value="">Rasti</option>{stations.map(st => <option key={st.id} value={st.id}>{st.id}</option>)}</select>
        <select aria-label={`Vuoro ${i + 1} osallistuja`} className="h-10 rounded-md border border-input bg-background px-2 text-sm" value={s.participantId} onChange={e => setSl(i, { participantId: e.target.value })}><option value="">Osallistuja</option>{pIds.map(p => <option key={p} value={p}>{p}</option>)}</select>
        <select aria-label={`Vuoro ${i + 1} kone`} className="h-10 rounded-md border border-input bg-background px-2 text-sm" value={s.machineId} onChange={e => setSl(i, { machineId: e.target.value })}><option value="">Ei konetta</option>{machines.map(m => <option key={m} value={m}>{shortId(m)}</option>)}</select>
        <Input aria-label={`Vuoro ${i + 1} alkaa`} type="datetime-local" value={s.startsAt} onChange={e => setSl(i, { startsAt: e.target.value })} />
        <Input aria-label={`Vuoro ${i + 1} päättyy`} type="datetime-local" value={s.endsAt} onChange={e => setSl(i, { endsAt: e.target.value })} />
        <Button size="icon" variant="ghost" aria-label={`Poista vuoro ${i + 1}`} onClick={() => setSlots(slots.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
      </div>)}
      <Button size="sm" variant="outline" onClick={() => setSlots([...slots, { stationId: stations[0]?.id ?? '', participantId: 'p1', machineId: s0Machine(stations[0]?.machineIds), startsAt: local(snap.programme?.startsAt), endsAt: local(snap.programme?.endsAt) }])}><Plus className="mr-1 h-4 w-4" />Lisää vuoro</Button>
    </div>
    </div></details>
    </fieldset>
    {capacityDone && <p className="text-sm font-medium text-primary">✓ Kapasiteetti on hyväksytty tälle ohjelmaversiolle.</p>}
    {!compact && capacityMissing.length > 0 && <div><h3 className="text-sm font-semibold">Vielä tekemättä</h3><Missing items={capacityMissing} /></div>}
    {onBehalf && <p className="rounded-md border bg-muted/50 p-2 text-xs">Hyväksyt tuotannon vastuuhenkilönä <strong>kouluttajan puolesta</strong>. Hyväksyntä tallentuu omalla nimelläsi, ja kouluttaja voi myöhemmin päivittää kapasiteetin itse.</p>}
    {editing && <div className="flex flex-wrap items-center gap-2">
      <StepButton className="h-auto max-w-full whitespace-normal py-2 text-left" busy={busy} missing={saveGaps} onRun={() => run(async () => { const next = await workflow.saveCapacity(snap.id, buildCapacity({ participants, trainerId, stations, slots }) as any); await workflow.approveCapacity(next.id); clearDirty(); await onSaved(next.id); }, 'Kapasiteetti tallennettu, hyväksytty ja luettu takaisin')}><Check className="mr-2 h-4 w-4" />{capacityDone ? 'Tallenna muutos ja hyväksy' : 'Tallenna ja hyväksy kapasiteetti'}</StepButton><Button type="button" variant="ghost" disabled={busy} onClick={cancel}>Peruuta muutokset</Button>
    </div>}
    <details className="text-sm"><summary className="cursor-pointer text-xs text-muted-foreground">Muut vaihtoehdot: tallenna hyväksymättä tai hyväksy jo tallennettu</summary>
      <div className="mt-2 flex flex-wrap gap-2">
        <StepButton variant="outline" size="sm" busy={busy} missing={saveGaps} onRun={() => run(async () => { const next = await workflow.saveCapacity(snap.id, buildCapacity({ participants, trainerId, stations, slots }) as any); clearDirty(); await onSaved(next.id); }, 'Kapasiteetti tallennettu uutena revisiona ja luettu takaisin')}><Save className="mr-2 h-4 w-4" />Tallenna hyväksymättä</StepButton>
        <StepButton variant="outline" size="sm" busy={busy} missing={snap.readiness.missing.some(m => ['capacity_shape', 'capacity_empty', 'capacity_window_identity'].includes(m)) ? [{ label: 'Tallennettu osallistujamäärä – tallenna ensin osallistujamäärä tälle ohjelmaversiolle', focus: pid }] : capacityDone ? ['Kapasiteetti on jo hyväksytty'] : []} onRun={() => run(async () => { await workflow.approveCapacity(snap.id); await reload(); }, 'Kapasiteetti hyväksytty ja luettu takaisin')}><Check className="mr-2 h-4 w-4" />Hyväksy tallennettu versio</StepButton>
      </div></details>
    <Status error={error} result={result} />
  </div>;
}

/* ---------- Tuotannon vastaanotto ja aloitusvalmius ---------- */
export function CompanyHandoffsPanel({ userId, team = [] }: { userId: string; team?: { id: string; email: string }[] }) {
  const qc = useQueryClient();
  const q = useCompanyHandoffs();
  const [params] = useSearchParams();
  const selectedId = params.get('luovutus');
  return <section className="space-y-3 rounded-lg border bg-background p-4">
    <h2 className="text-lg font-semibold text-keuda-blue">Yrityskoulutusten luovutukset</h2>
    {q.isPending && <p role="status" className="text-sm">Ladataan luovutuksia…</p>}
    {q.isError && <p role="alert" className="text-sm text-destructive">Luovutuksia ei voitu lukea. Mitään ei näytetä vastaanotettuna.</p>}
    {q.data?.length === 0 && <p className="text-sm text-muted-foreground">Ei yrityskoulutusten luovutuksia.</p>}
    {selectedId && q.isSuccess && !q.data.some(item => item.row.id === selectedId) && <p role="alert">Valittua luovutusta ei löydy tai siihen ei ole oikeutta.</p>}
    {q.data?.filter(item => !selectedId || item.row.id === selectedId).map(item => <HandoffCard key={item.row.id} item={item} team={team} mine={item.row.production_owner_id === userId} refresh={() => Promise.all([qc.refetchQueries({ queryKey: ['company_handoffs'] }), qc.invalidateQueries({ queryKey: ['production_data'] }), qc.invalidateQueries({ queryKey: ['flow_board'] })])} />)}
  </section>;
}

function StepRow({ n, title, done, current, open, summary, flowTask, children }: { n: number; title: string; done: boolean; current: boolean; open?: boolean; summary?: ReactNode; flowTask?: string; children?: ReactNode }) {
  return <li data-flow-task={flowTask} aria-current={current ? 'step' : undefined} className={`rounded-md border p-3 ${current ? 'border-l-4 border-keuda-blue/40 border-l-keuda-blue bg-background shadow-sm' : done ? 'bg-primary/5' : 'bg-muted/40'}`}>
    <div className="flex flex-wrap items-center gap-2">
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${current ? 'border-keuda-blue bg-keuda-blue text-primary-foreground' : done ? 'border-primary/30 bg-primary/10 text-primary' : 'border-border text-muted-foreground'}`}>{done ? <Check className="h-3.5 w-3.5" aria-hidden /> : n}</span>
      <h4 className={`text-sm font-semibold ${current ? 'text-keuda-blue' : done ? '' : 'text-muted-foreground'}`}>{title}</h4>
      <Badge variant={current ? 'default' : 'outline'} className="ml-auto">{done ? 'Tehty' : current ? 'Tee tämä nyt' : open ? 'Voit tehdä jo nyt' : 'Odottaa aiempaa vaihetta'}</Badge>
    </div>
    {summary && <div className="mt-1 text-sm text-muted-foreground sm:pl-8">{summary}</div>}
    {children && <div className="mt-3 space-y-3 sm:pl-8">{children}</div>}
  </li>;
}

function HandoffCard({ item, mine, refresh, team }: { item: any; mine: boolean; refresh: () => Promise<unknown>; team: { id: string; email: string }[] }) {
  const { row, snap, delivery, tasks, blockers } = item;
  const navigate = useNavigate();
  const [reason, setReason] = useState(''); const [trainer, setTrainer] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [result, setResult] = useState('');
  const trainers = useQuery({ queryKey: ['registered_trainers'], queryFn: async () => {
    const { data, error } = await supabase.from('exp_experts').select('id,user_id,name,status').order('name');
    if (error) throw error;
    return data;
  } });
  const trainerOptions = registeredTrainerOptions(trainers.data ?? [], team);
  const run = async (fn: () => Promise<unknown>, ok: string) => { setBusy(true); setError(''); setResult(''); try { await fn(); await refresh(); setResult(ok); } catch (e) { setError(companyErrorText(e)); await refresh(); } finally { setBusy(false); } };
  if (snap.error) return <div className="rounded border p-3 text-sm text-destructive" role="alert">{snap.error}</div>;
  const missing: string[] = snap.readiness.missing; const crit = tasks.filter((t: any) => t.blocks_start); const doneN = crit.filter((t: any) => t.completed_at).length; const pct = crit.length ? Math.round(100 * doneN / crit.length) : (snap.readiness.ready ? 100 : 0);
  const state = ({ submitted: 'Odottaa vastaanottoa', accepted: 'Vastaanotettu', returned: 'Palautettu' } as Record<string, string>)[row.company_state] ?? row.company_state;
  const stale = row.company_revision !== snap.revision;
  const returned = row.company_state === 'returned';
  const blocked = stale || returned;
  // Deferred handoff: sales took the risk decision, production completes the trainer and capacity here.
  const deferred = !!row.company_deferred_at;
  const notifyTask = tasks.find((t: any) => t.code === 'kouluttaja_asiakasviesti');
  const flow = handoffSteps({ state: row.company_state, trainerId: snap.responsible_trainer_id, missing, notifyTask: notifyTask ? { done: !!notifyTask.completed_at } : null });
  const fid = (k: HandoffStepKey) => `ho-${k}-${row.id}`;
  const before = (k: HandoffStepKey) => handoffStepGaps(flow.steps, k, fid);
  const cur = flow.steps[flow.current];
  const at = (k: HandoffStepKey) => { const index = flow.steps.findIndex(s => s.key === k); const s = flow.steps[index]; return { n: index + 1, title: s.action, done: s.done, current: !blocked && index === flow.current, open: mine && !s.done && !before(k).length, flowTask: !blocked && index === flow.current ? `receive-complete-${row.id}` : undefined }; };
  const ownerEmail = team.find(t => t.id === row.production_owner_id)?.email;
  const trainerName = trainerOptions.find(t => t.id === snap.responsible_trainer_id)?.label ?? snap.programme?.trainers?.[0] ?? 'Vastuukouluttaja';
  const pickedTrainer = trainer || snap.responsible_trainer_id || '';
  const participantCount = Array.isArray(snap.capacity?.participantIds) ? snap.capacity.participantIds.length : 0;
  const prepareHref = delivery ? trainingTaskHref(delivery.id, 'aikataulu') : null;
  const savedRows = readSessions(snap.programme?.sessions);
  const sessionsDone = savedRows ? `${sessionSummary(savedRows)}${savedRows.length <= 3 ? `: ${savedRows.map(sessionLabel).join(', ')}` : ''}.` : `Yksi koulutuskerta: ${programmeWindow(snap.programme)}.`;
  // A step that is not yet its turn: if nothing it depends on is open, its form can be opened out of order; otherwise the button names what it waits for.
  const early = (k: HandoffStepKey) => <StepButton id={fid(k)} variant="outline" size="sm" busy={busy} missing={before(k)} onRun={() => undefined}>{flow.steps.find(s => s.key === k)?.action}</StepButton>;
  const later = (k: HandoffStepKey, body: ReactNode) => before(k).length ? early(k) : <details className="text-sm"><summary className="cursor-pointer font-medium text-keuda-blue">Tee tämä vaihe jo nyt</summary><div className="mt-2 space-y-3">{body}</div></details>;
  const notifyBody = notifyTask && <>
    <p className="text-sm">Kerro tilaajalle kouluttajan nimi sähköpostilla tai puhelimella. Työtila ei lähetä viestiä puolestasi. Kuittaa, kun olet ilmoittanut.</p>
    <StepButton id={fid('notify')} busy={busy} missing={before('notify')} onRun={() => run(async () => { const r = await db.from('prod_tasks').update({ completed_at: new Date().toISOString() }).eq('id', notifyTask.id).select('id'); if (r.error || !r.data?.length) throw new Error('task_update_failed'); }, 'Asiakasviesti kuitattu tehdyksi')}><Check className="mr-2 h-4 w-4" />Kuittaa: asiakkaalle ilmoitettu</StepButton></>;
  const waitingOwner = <p className="text-sm text-muted-foreground">Odottaa tuotantovastaavaa{ownerEmail ? ` (${ownerEmail})` : ''}. Vain hän voi tehdä tämän vaiheen.</p>;
  const trainerPicker = <div className="space-y-2"><div className="flex flex-wrap items-end gap-2"><div className="min-w-0 basis-56 flex-1"><label htmlFor={fid('trainer')} className="text-sm font-medium">Vastuukouluttaja</label><select id={fid('trainer')} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={pickedTrainer} onChange={e => setTrainer(e.target.value)}><option value="">Valitse kouluttaja</option>{trainerOptions.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}{pickedTrainer && !trainerOptions.some(t => t.id === pickedTrainer) && <option value={pickedTrainer}>{snap.programme?.trainers?.[0] ?? 'Valittu kouluttaja'}</option>}</select></div>
    <QuickAddTrainer disabled={busy} onAdded={id => { setTrainer(id); setResult('Kouluttaja tallennettu rekisteriin ja valittu. Vahvista nimeäminen koulutukselle.'); }} />
    <StepButton busy={busy} variant={snap.responsible_trainer_id ? 'outline' : 'default'} missing={[...before('trainer'), ...(!pickedTrainer ? [{ label: 'Vastuukouluttaja – valitse kouluttaja listasta', focus: fid('trainer') }] : pickedTrainer === snap.responsible_trainer_id ? [{ label: 'Tämä kouluttaja on jo nimetty – valitse toinen, jos haluat vaihtaa', focus: fid('trainer') }] : [])]} onRun={() => run(async () => { await workflow.assignTrainer(snap.id, pickedTrainer); setTrainer(''); }, 'Kouluttaja nimetty ja luettu takaisin')}><Check className="mr-2 h-4 w-4" />{snap.responsible_trainer_id ? 'Vaihda kouluttaja' : 'Nimeä kouluttaja'}</StepButton></div>{trainers.isError && <p role="alert" className="text-sm text-destructive">Kouluttajarekisteriä ei voitu lukea. Yritä uudelleen avaamalla näkymä.</p>}</div>;
  return <article data-flow-task={`handoff-${row.id}`} className="space-y-3 rounded border p-3">
    <div className="flex flex-wrap items-center gap-2"><strong>{delivery?.title ?? 'Toteutus'}</strong><Badge variant="outline">Revisio {row.company_revision}</Badge><Badge variant={row.company_state === 'accepted' ? 'default' : returned ? 'destructive' : 'secondary'}>{state}</Badge>{snap.readiness.ready ? <Badge>Aloitusvalmis</Badge> : null}</div>
    <NextStep owner={mine ? 'Oma tuotantovastuu' : blocked ? null : ownerEmail ?? null} step={{ progress: blocked ? undefined : { current: flow.current, steps: flow.steps }, stage: stale ? 'Luovutus koskee aiempaa revisiota' : returned ? 'Palautettu myyntiin täydennettäväksi' : HANDOFF_STAGE[cur.key], role: blocked ? 'Myyjä' : 'Tuotantovastaava', ownerId: blocked ? snap.sales_owner_id : row.production_owner_id, waiting: !mine && !blocked, issues: returned ? [row.company_return_reason || 'Palautuksen syy puuttuu'] : missing,
      action: blocked ? { label: 'Korjaa luovutuksen ohjelma', href: salesTaskHref(snap.case_lead_id, 'programme', undefined, row.order_id) } : cur.key === 'prepare' && prepareHref ? { label: cur.action, href: prepareHref } : { label: cur.action, href: receiveHref(row.id) + '&tehtava=receive-complete' } }} />
    {deferred && <p className="rounded-md border border-ws-bronze/40 bg-ws-bronze-light p-2 text-sm"><strong>Luovutettu tuotannon täydennettäväksi</strong> {fmt(row.company_deferred_at)}. Kouluttaja, koulutuskerrat ja kapasiteetti täydennetään alla.{row.company_deferred_reason ? ` Myyjän viesti: ${row.company_deferred_reason}` : ''}</p>}
    {stale && <p className="text-sm text-destructive">Ohjelmasta on uudempi revisio {snap.revision}. Myyjä luovuttaa uuden version; tässä ei ole sinulle tehtävää.</p>}
    {returned && <p className="text-sm">Palautettu myyntiin. Palautuksen syy: {row.company_return_reason}. Myyjä korjaa ohjelman ja luovuttaa uudelleen.</p>}
    {!blocked && <>
      {!mine && <p className="rounded-md border border-dashed bg-muted/40 p-2 text-sm">Näet tilanteen, mutta vaiheet tekee nimetty tuotantovastaava{ownerEmail ? ` (${ownerEmail})` : ''}.</p>}
      <ol aria-label="Luovutuksen vaiheet" className="space-y-2">
        <StepRow {...at('receive')} summary={at('receive').done ? 'Luovutus on vastaanotettu tuotantoon.' : undefined}>
          {!at('receive').done && (mine ? <>
            <p className="text-sm">Lue ohjelma ja asiakkaalle luvattu kohdasta <em>Ohjelma ja luovutuksen tiedot</em>. Vastaanota, kun otat koulutuksen työn alle.{deferred ? ' Kouluttajan ja osallistujamäärän täydennät seuraavissa vaiheissa.' : ''}</p>
            <Button id={fid('receive')} disabled={busy} onClick={() => run(() => workflow.respond(snap.id, row.order_id, true), 'Vastaanotettu ja luettu takaisin')}><Check className="mr-2 h-4 w-4" />Vastaanota luovutus</Button>
            <details className="rounded-md border p-2 text-sm"><summary className="cursor-pointer">Jotain puuttuu? Palauta myyntiin täydennettäväksi</summary>
              <div className="mt-2 space-y-2"><label htmlFor={`ct-reason-${row.id}`} className="text-xs text-muted-foreground">Palautuksen syy – mitä myynnin pitää täydentää</label><Textarea id={`ct-reason-${row.id}`} maxLength={2000} value={reason} onChange={e => setReason(e.target.value)} />
                <StepButton variant="outline" busy={busy} missing={reason.trim() ? [] : [{ label: 'Palautuksen syy – kirjoita, mitä myynnin pitää täydentää', focus: `ct-reason-${row.id}` }]} onRun={() => run(async () => workflow.respond(snap.id, row.order_id, false, reason), 'Palautettu ja luettu takaisin')}><Undo2 className="mr-2 h-4 w-4" />Palauta perustellen</StepButton></div>
            </details></> : waitingOwner)}
        </StepRow>
        <StepRow {...at('trainer')} summary={at('trainer').done ? <WorkspacePerson person={team.find(t => t.id === snap.responsible_trainer_id) ?? { id: snap.responsible_trainer_id }} name={trainerName} role="Vastuukouluttaja" /> : undefined}>
          {at('trainer').done ? (mine && deferred && <details className="text-sm"><summary className="cursor-pointer text-xs text-muted-foreground">Vaihda kouluttaja</summary><div className="mt-2">{trainerPicker}</div><p className="mt-1 text-xs text-muted-foreground">Vaihto luo ohjelmasta uuden version, ja kapasiteetti hyväksytään sille uudelleen.</p></details>)
            : !mine ? (at('trainer').current && waitingOwner) : at('trainer').current ? <><p className="text-sm">Valitse kouluttaja, kun hän on tiedossa. Jos kouluttaja ei ole vielä selvillä, voit sopia koulutuskerrat ensin.</p>{trainerPicker}</> : later('trainer', trainerPicker)}
        </StepRow>
        <StepRow {...at('sessions')} summary={at('sessions').done ? sessionsDone : undefined}>
          {at('sessions').done ? (mine && <details className="text-sm"><summary className="cursor-pointer text-xs text-muted-foreground">Muuta koulutuskertoja</summary><div className="mt-2"><SessionsStep key={snap.id} snap={snap} orderId={row.order_id} busy={busy} run={run} idPrefix={fid('sessions')} /></div></details>)
            : !mine ? (at('sessions').current && waitingOwner) : at('sessions').current ? <><p className="text-sm">Sovi asiakkaan ja kouluttajan kanssa jokaisen koulutuskerran päivä ja kellonajat. Rivit on esitäytetty tarjouksen tiedoista – tarkista, täydennä ja tallenna. Voit tallentaa keskeneräisenä; vaihe valmistuu, kun jokaisella rivillä on päivä ja kellonajat.</p><SessionsStep key={snap.id} snap={snap} orderId={row.order_id} busy={busy} run={run} idPrefix={fid('sessions')} /></> : later('sessions', <SessionsStep key={snap.id} snap={snap} orderId={row.order_id} busy={busy} run={run} idPrefix={fid('sessions')} />)}
        </StepRow>
        <StepRow {...at('capacity')} summary={at('capacity').done ? `Kapasiteetti hyväksytty${participantCount ? ` – ${participantCount} osallistujaa` : ''}.` : undefined}>
          {at('capacity').done ? (mine && <details className="text-sm"><summary className="cursor-pointer text-xs text-muted-foreground">Muuta osallistujamäärää</summary><div className="mt-2"><CompanyCapacityPanel compact programmeId={snap.id} onChanged={refresh} /></div></details>)
            : !mine ? (at('capacity').current && waitingOwner) : at('capacity').current ? <><p id={fid('capacity')} tabIndex={-1} className="text-sm">Kirjoita osallistujamäärä ja paina <strong>Tallenna ja hyväksy kapasiteetti</strong>. Muuta ei tarvita, ellei koulutuksessa käytetä koneita.</p><CompanyCapacityPanel compact programmeId={snap.id} onChanged={refresh} /></> : later('capacity', <><p id={fid('capacity')} tabIndex={-1} className="text-sm">Kirjoita osallistujamäärä ja paina <strong>Tallenna ja hyväksy kapasiteetti</strong>.</p><CompanyCapacityPanel compact programmeId={snap.id} onChanged={refresh} /></>)}
        </StepRow>
        {notifyTask && <StepRow {...at('notify')} summary={at('notify').done ? 'Asiakkaalle on ilmoitettu kouluttaja ja tehtävä on kuitattu.' : undefined}>
          {!at('notify').done && (!mine ? (at('notify').current && waitingOwner) : at('notify').current ? notifyBody : later('notify', notifyBody))}
        </StepRow>}
        <StepRow {...at('prepare')}>
          {!prepareHref ? <p className="text-sm text-muted-foreground">Toteutusta ei löydy tälle tilaukselle.</p> : at('prepare').current ? <>
            <p className="text-sm">Luovutus on valmis. Sovitut koulutuskerrat näkyvät koulutuskortilla koulutuskertoina; varaa niille kouluttajat ja hoida valmistelutehtävät.</p>
            <Button id={fid('prepare')} onClick={() => navigate(prepareHref)}>Avaa koulutuksen valmistelu<ArrowRight className="ml-2 h-4 w-4" /></Button></> : !mine ? null : before('prepare').length ? early('prepare') : <>
            <p className="text-sm">Voit avata valmistelun jo nyt. Koulutuksen käynnistys pysyy estettynä, kunnes avoimet vaiheet on tehty.</p>
            <Button id={fid('prepare')} variant="outline" size="sm" onClick={() => navigate(prepareHref)}>Avaa koulutuksen valmistelu<ArrowRight className="ml-2 h-4 w-4" /></Button></>}
        </StepRow>
      </ol>
    </>}
    <Status error={error} result={result} />
    <details data-flow-task={`receive-review-${row.id}`} open={!blocked && cur.key === 'receive' || undefined} className="rounded-md border p-3 text-sm">
      <summary className="cursor-pointer font-semibold text-keuda-blue">Ohjelma ja luovutuksen tiedot</summary>
      <div className="mt-3 space-y-3">
        <div>{snap.responsible_trainer_id ? <WorkspacePerson person={team.find(t => t.id === snap.responsible_trainer_id) ?? { id: snap.responsible_trainer_id }} name={trainerName} role="Vastuukouluttaja" /> : <Badge variant="outline">Vastuukouluttaja nimeämättä</Badge>}</div>
        <p><span className="text-muted-foreground">Ajankohta: </span>{programmeWindow(snap.programme)}{typeof snap.programme?.plannedSessions === 'number' ? ` · ${snap.programme.plannedSessions} koulutuskertaa` : ''}{typeof snap.programme?.plannedParticipants === 'number' ? ` · noin ${snap.programme.plannedParticipants} osallistujaa` : ''}</p>
        <p className="whitespace-pre-wrap">{snap.programme?.text}</p>
        {snap.promises && <p><span className="text-muted-foreground">Asiakkaalle luvattu: </span>{snap.promises}</p>}
        <div><div className="flex items-center justify-between text-xs"><span>Aloitusvalmius</span><span>{snap.readiness.ready ? 'Valmis' : `${missing.length} puutetta`}{crit.length ? ` · kriittiset ${doneN}/${crit.length}` : ''}</span></div>
          <div className="mt-1 h-2 w-full rounded bg-muted" role="meter" aria-label="Aloitusvalmius" aria-valuemin={0} aria-valuemax={100} aria-valuenow={snap.readiness.ready ? 100 : pct}><div className="h-2 rounded bg-primary" style={{ width: `${snap.readiness.ready ? 100 : pct}%` }} /></div>
          <div className="mt-2"><Missing items={missing} /></div></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><h4 className="font-semibold">Kriittiset tehtävät</h4>{crit.length ? <ul>{crit.map((t: any) => <li key={t.id}>{t.completed_at ? '✓' : '○'} {t.title}</li>)}</ul> : <p className="text-muted-foreground">Ei kriittisiä tehtäviä.</p>}</div>
          <div><h4 className="font-semibold">Puutteet</h4>{blockers.length ? <ul>{blockers.map((b: any) => <li key={b.id}>{b.resolved_at ? '✓' : '○'} {b.description}</li>)}</ul> : <p className="text-muted-foreground">Ei kirjattuja puutteita.</p>}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">{delivery && <Button size="sm" variant="outline" onClick={() => navigate(`/admin/tuotanto?${new URLSearchParams({ toteutus: delivery.id })}`)}>Avaa koulutuskortti</Button>}<span className="text-xs text-muted-foreground">Kouluttajan linkki: <span className="font-mono">/admin/tuotanto?ohjelma={snap.id}</span></span></div>
      </div>
    </details>
  </article>;
}

/** Production (or the seller) agrees the session rows; saving keeps the approvals and the handoff on the new revision. */
function SessionsStep({ snap, orderId, busy, run, idPrefix }: { snap: any; orderId: string; busy: boolean; run: (fn: () => Promise<unknown>, ok: string) => Promise<void>; idPrefix: string }) {
  const saved = readSessions(snap.programme?.sessions);
  const [rows, setRows] = useState<SessionRow[]>(() => { if (saved) return saved; const one = sessionFromWindow(local(snap.programme?.startsAt), local(snap.programme?.endsAt)); return one.length ? one : sessionsFromOffer(snap.programme?.text).rows; });
  const [initial] = useState(rows);
  const changed = JSON.stringify(storeSessions(rows)) !== JSON.stringify(storeSessions(initial));
  const clearDirty = useUnsavedChanges(changed);
  const open = openSessions(rows);
  const nothingNew = !!saved && !changed;
  return <div className="space-y-3">
    <SessionsPanel rows={rows} onChange={setRows} idPrefix={idPrefix} proposed={!saved && !changed} orderId={orderId} />
    <div className="flex flex-wrap items-center gap-2">
      <StepButton id={idPrefix} busy={busy} missing={[...(nothingNew ? [sessionsPending(snap.readiness.missing) ? 'Täytä avoimille riveille päivä ja kellonajat – muutoksia ei ole vielä tehty' : 'Koulutuskerrat on jo tallennettu – muuta rivejä ennen tallennusta'] : []), ...(rows.length ? [] : ['Vähintään yksi koulutuskerta – paina Lisää koulutuskerta']), ...sessionGaps(rows, sessionFieldId(idPrefix))]}
        onRun={() => run(async () => { await workflow.saveSessions(snap.id, storeSessions(rows)); clearDirty(); }, open ? `Koulutuskerrat tallennettu – ${open} vielä sopimatta` : 'Koulutuskerrat tallennettu ja luettu takaisin')}><Save className="mr-2 h-4 w-4" />Tallenna koulutuskerrat</StepButton>
      {changed && <Button type="button" variant="ghost" disabled={busy} onClick={() => setRows(initial)}>Peruuta muutokset</Button>}
    </div>
    {open > 0 && <p className="text-xs text-muted-foreground">{open} koulutuskertaa on vielä sopimatta. Koulutusta ei voi käynnistää ennen kuin jokaisella on päivä ja kellonajat.</p>}
  </div>;
}
