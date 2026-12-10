import { TrainingTrainers } from './TrainingTeam';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { useAuth } from '@/hooks/useAuth';
import { LeadNextStep } from './CaseNextStep';
import { ProgrammeCopy } from './TrainingCopyTools';
import { Link, useSearchParams } from 'react-router-dom';
import { salesTaskHref } from '@/lib/workspaceNextStep';
import { FLOW_REFOCUS } from '@/hooks/useFlowTaskFocus';
import { BillingPlanPanel } from './BillingPlanPanel';
import { WorkspacePerson } from "./WorkspacePerson";
import { useEffect, useState } from 'react';
import { PROMISE_EVENT } from './SalesCardParts';
import { appendPromise } from '@/lib/salesCard';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Save, Check, Send, Pencil } from 'lucide-react';
import { companyWorkflow, companyErrorText, nextRevisionInput, readinessLabel, type CompanyStaffSnapshot } from '@/lib/companyTrainingWorkflow';
import { readAll } from '@/lib/crm';
import { OrderConfirmationForm } from './OrderConfirmationForm';
import type { Contract } from '@/lib/orderReview';
import { CustomerLinkDialog } from '@/components/admin/CustomerLinkDialog';
import { CompanyCapacityPanel } from '@/components/admin/CompanyTrainingProduction';
import { helsinkiLocal as local } from '@/lib/helsinkiTime';
import { StepButton } from './StepButton';
import { upstreamDefaults } from '@/lib/offerEditing';
import { approvalNoteProposal, plannedParticipants, programmeProposal } from '@/lib/programmeDefaults';
import { productionHandoffGaps, programmeApproveGaps, programmeSaveGaps } from '@/lib/stepChecks';
import { addSession, MAX_SESSIONS, plannedSessions, readSessions, sessionFromWindow, sessionGaps, sessionsFromOffer, sessionSummary, singleWindowDay, storeSessions, type SessionRow } from '@/lib/programmeSessions';
import { SessionsPanel, sessionFieldId } from './SessionsPanel';
import { ResponsibilityGate } from './ResponsibilityGate';
import { canEditProject, editAccess } from '@/lib/responsibility';

const db = supabase as any;
// All writes go through server checkpoints; UI shows only state read back after each command.
const workflow = companyWorkflow(async (name, args) => {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(error.message || 'rpc_failed');
  return data;
});
type Team = { id: string; email: string }[];

function Pick({ label, value, onChange, options, empty = 'Valitse' }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; empty?: string }) {
  const id = `ct-${label.replace(/\W+/g, '-')}`;
  return <div><label htmlFor={id} className="text-xs text-muted-foreground">{label}</label>
    <select id={id} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={value} onChange={e => onChange(e.target.value)}>
      <option value="">{empty}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>{/kouluttaja|vastaava/i.test(label) && value && <div className="mt-2"><WorkspacePerson person={{ id: value }} name={options.find(([v]) => v === value)?.[1]} size="xs" /></div>}</div>;
}

export type CompanyPart = 'all' | 'order' | 'production';
export function CompanyTrainingSales({ leadId, refreshKey = '', part = 'all' }: { leadId?: string; refreshKey?: string; part?: CompanyPart }) {
  const [params, setParams] = useSearchParams();
  const selected = leadId ?? params.get('tapaus') ?? '';
  const setSelected = (id: string) => { const n = new URLSearchParams(params); n.set('tapaus', id); setParams(n); };
  const team = useQuery({ queryKey: ['mt_team'], queryFn: async () => { const { data, error } = await supabase.functions.invoke('admin-users', { body: { action: 'team' } }); if (error) throw error; return data.users as Team; } });
  const cases = useQuery({ enabled: !leadId, queryKey: ['company_cases'], queryFn: async () => readAll((f, t) => db.from('booking_requests').select('id,name,organization').eq('mt_personal', false).not('organization', 'is', null).order('organization').order('id').range(f, t)) as Promise<any[]> });
  return <section className="space-y-4 border-t pt-5">
    <h2 className="text-lg font-semibold text-keuda-blue">{part === 'order' ? 'Tilauksen vahvistus ja laskutus' : part === 'production' ? 'Ohjelma ja tuotanto' : 'Yrityskoulutuksen ohjelma'}</h2>
    {!leadId && <Pick label="Yrityskoulutuksen asiakas" value={selected} onChange={setSelected} options={(cases.data ?? []).map(c => [c.id, c.organization ?? c.name])} />}
    {!leadId && cases.isPending && <p role="status" className="text-sm text-muted-foreground">Ladataan yritysasiakkaita…</p>}
    {!leadId && cases.isError && <p role="alert" className="text-sm text-destructive">Yritysasiakkaita ei voitu hakea.</p>}
    {!leadId && cases.isSuccess && cases.data.length === 0 && <p className="text-sm text-muted-foreground">Ei yritysasiakkaita.</p>}
    {team.isError && <p role="alert" className="text-sm text-destructive">Tiimihakemistoa ei saatu. Vain jo tallennetut vastuuhenkilöt voidaan säilyttää.</p>}
    {selected && !leadId && <LeadNextStep leadId={selected} person={id => team.data?.find(t => t.id === id)?.email ?? 'Nimi ei saatavilla'} />}
    {selected && <CaseProgramme key={selected} leadId={selected} team={team.data ?? []} refreshKey={refreshKey} part={part} />}
  </section>;
}

function CaseProgramme({ leadId, team, refreshKey, part = 'all' }: { leadId: string; team: Team; refreshKey: string; part?: CompanyPart }) {
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const key = ['company_case', leadId, refreshKey];
  const q = useQuery({ queryKey: key, queryFn: async () => {
    const lead = await db.from('booking_requests').select('id,name,email,organization,organization_id,contact_id,owner_id,mt_personal,company_programme_id,service_key').eq('id', leadId).maybeSingle();
    if (lead.error) throw lead.error;
    const orders = await db.from('crm_orders').select('id,created_at,starts_on,ends_on,offer_version_id').eq('lead_id', leadId).order('created_at');
    if (orders.error) throw orders.error;
    // The confirmed order carries the content and dates the customer approved; a new programme starts from them.
    const orderVersionIds = orders.data.map((o: any) => o.offer_version_id).filter(Boolean);
    const orderContents = orderVersionIds.length ? await db.from('crm_offer_versions').select('id,content').in('id', orderVersionIds) : { data: [], error: null };
    if (orderContents.error) throw orderContents.error;
    for (const o of orders.data as any[]) o.content = (orderContents.data as any[]).find(v => v.id === o.offer_version_id)?.content ?? null;
    const lastOwner = await db.from('prod_programme_versions').select('production_owner_id').not('production_owner_id', 'is', null).order('created_at', { ascending: false }).limit(1);
    const defaultReceiver: string = lastOwner.error ? '' : lastOwner.data?.[0]?.production_owner_id ?? '';
    const snapshot = lead.data?.company_programme_id ? await workflow.read(lead.data.company_programme_id) as CompanyStaffSnapshot : null;
    const handoffs = orders.data.length ? await db.from('crm_production_handoffs').select('order_id,company_programme_id,company_state,company_return_reason,company_deferred_at,company_deferred_reason').in('order_id', orders.data.map((o: any) => o.id)) : { data: [], error: null };
    if (handoffs.error) throw handoffs.error;
    const deliveries = orders.data.length ? await db.from('prod_deliveries').select('id,order_id,company_programme_id,production_status').in('order_id', orders.data.map((o: any) => o.id)) : { data: [], error: null };
    if (deliveries.error) throw deliveries.error;
    const templates = await db.from('prod_templates').select('key,name');
    const offers = await db.from('crm_offers').select('id,title,amount,status,expected_close').eq('lead_id', leadId).eq('status', 'accepted').order('created_at');
    if (offers.error) throw offers.error;
    const offerIds = (offers.data ?? []).map((o: any) => o.id);
    const versions = offerIds.length ? await db.from('crm_offer_versions').select('*').in('offer_id', offerIds).order('version_no', { ascending: false }) : { data: [], error: null };
    if (versions.error) throw versions.error;
    const versionIds = versions.data.map((v: any) => v.id);
    const lines = versionIds.length ? await db.from('crm_offer_version_lines').select('*').in('version_id', versionIds).order('line_no') : { data: [], error: null };
    if (lines.error) throw lines.error;
    const toContract = (v: any): Contract => { const rows = lines.data.filter((l: any) => l.version_id === v.id); return { amount: rows.reduce((sum: number,l: any) => sum + Number(l.quantity)*Number(l.unit_price),0), vat_basis: v.vat_basis, vat_rate: v.vat_rate === null ? null : Number(v.vat_rate), vat_reason: v.vat_reason, content: v.content, lines: rows.map((l: any) => ({line_no:l.line_no,description:l.description,quantity:Number(l.quantity),unit_price:Number(l.unit_price)})), starts_on:v.starts_on, ends_on:v.ends_on, terms:v.terms, payment_terms:v.payment_terms, billing_mode:v.billing_mode, billing_installments:v.billing_installments ?? [] }; };
    // Only a human-approved version can back an order; the newest unapproved version is offered for approval instead.
    const acceptedOffers = (offers.data ?? []).map((o: any) => { const own = versions.data.filter((v: any) => v.offer_id === o.id); const v = own.find((v: any) => v.approved_at); const p = own.find((candidate: any) => !candidate.approved_at && (!v || candidate.version_no > v.version_no)); return { ...o, versionId: v?.id ?? null, serviceKey: v?.service_key ?? null, approvalMethod: v?.approval_method ?? null, approvalNote: v?.approval_note ?? null, contract: v ? toContract(v) : null, pending: p ? { id: p.id, versionNo: p.version_no, contract: toContract(p) } : null }; });
    const org = lead.data?.organization_id ? await db.from('crm_organizations').select('id,name,business_id').eq('id', lead.data.organization_id).maybeSingle() : { data: null, error: null };
    if (org.error) throw org.error;
    const contact = lead.data?.contact_id ? await db.from('crm_contacts').select('id,name,email').eq('id', lead.data.contact_id).maybeSingle() : { data: null, error: null };
    if (contact.error) throw contact.error;
    return { defaultReceiver, buyer: org.data, buyerContact: contact.data, lead: lead.data, orders: orders.data as any[], snapshot, handoffs: handoffs.data as any[], deliveries: deliveries.data as any[], templates: (templates.data ?? []) as any[], offers: acceptedOffers };
  } });
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [result, setResult] = useState('');
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setError(''); setResult('');
    try { await fn(); qc.invalidateQueries({ queryKey: ['sales_card_facts', leadId] }); qc.invalidateQueries({ queryKey: ['sales_conflicts'] }); qc.invalidateQueries({ queryKey: ['crm_pipeline_orders'] }); qc.invalidateQueries({ queryKey: ['mkt_leads'] }); await qc.invalidateQueries({ queryKey: ['customer_register'] }); await qc.invalidateQueries({ queryKey: ['next_step_programme'] }); await qc.invalidateQueries({ queryKey: key }); await qc.refetchQueries({ queryKey: key }); setResult(ok); }
    catch (e) { setError(companyErrorText(e)); await qc.invalidateQueries({ queryKey: key }); }
    finally { setBusy(false); }
  };
  if (q.isPending) return <p role="status" className="text-sm">Ladataan yrityskoulutuksen ohjelmaa…</p>;
  if (q.isError) return <p role="alert" className="text-sm text-destructive">{companyErrorText(q.error)}</p>;
  const { lead, orders, snapshot, handoffs, deliveries, templates, offers, buyer, buyerContact, defaultReceiver } = q.data;
  if (!lead || lead.mt_personal) return null;
  if (params.get('tehtava') === 'order' && params.get('tarjous') && !offers.some(o => o.id === params.get('tarjous'))) return <p role="alert">Valittua hyväksyttyä tarjousta ei löydy tästä myyntimahdollisuudesta. Tilauslomaketta ei avattu toiselle tarjoukselle.</p>;
  if (params.get('tilaus') && !orders.some(o => o.id === params.get('tilaus'))) return <p role="alert">Valittu tilaus ei kuulu tähän myyntimahdollisuuteen.</p>;
  const selectedOrders = orders.filter(o => !params.get('tilaus') || o.id === params.get('tilaus'));
  const showOrder = part !== 'production'; const showProduction = part !== 'order';
  return <>{showOrder && <><div id={orders.length ? 'order-review' : undefined} tabIndex={-1} className={orders.length ? 'space-y-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md' : 'hidden'}>{selectedOrders.map((o: { id: string }) => <div key={o.id} data-flow-task={params.get('tilaus') === o.id || selectedOrders.length === 1 ? 'order' : `order-${o.id}`}><BillingPlanPanel orderId={o.id} /></div>)}</div>{orders.length > 0 && <p className="rounded-md border bg-muted/40 p-2 text-sm">Tilaus on vahvistettu: sovittu sisältö, hinta, ALV ja sopimuspäivät säilyvät lukittuina. Tuotannon ohjelmaa ja toteutusaikoja voi täydentää omissa osioissaan; ne eivät muuta tilaussopimusta.</p>}{orders.length === 0 && offers.length === 0 && <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed p-2 text-sm text-muted-foreground"><span>Tilauksen vahvistus avautuu tähän, kun asiakkaan hyväksyntä on kirjattu tarjoukselle.</span><Button asChild variant="outline" size="sm"><Link to={salesTaskHref(lead.id, 'offers')} onClick={() => window.dispatchEvent(new Event(FLOW_REFOCUS))}>Tarkista tarjous ja kirjaa hyväksyntä</Link></Button></div>}{orders.length === 0 && offers.length > 0 && <div data-flow-task="order"><OrderConfirmationForm key={params.get('tarjous') ?? 'choose'} initialOfferId={params.get('tarjous')} lead={lead} buyer={buyer} buyerContact={buyerContact} offers={offers} busy={busy} run={run} error={error} onLinked={() => qc.invalidateQueries({ queryKey: key })} /></div>}</>}{showProduction && <ProgrammeForm defaultReceiver={defaultReceiver} hasOffer={offers.length > 0} key={`${snapshot?.id ?? 'new'}:${params.get('tilaus') ?? ''}`} lead={lead} snapshot={snapshot} team={team} orders={orders} handoffs={handoffs} deliveries={deliveries} templates={templates} busy={busy} run={run} error={error} result={result} />}</>;
}

function ProgrammeForm({ defaultReceiver, hasOffer, lead, snapshot, team, orders, handoffs, deliveries, templates, busy, run, error, result }: any) {
  const [params] = useSearchParams();
  const s = snapshot as CompanyStaffSnapshot | null;
  const sourceOrder = (orders as any[]).find(o => o.id === params.get('tilaus')) ?? (orders.length === 1 ? orders[0] : null);
  const proposal = programmeProposal(sourceOrder);
  // Sales gives whole days only; day times live on the session rows.
  const pStart = proposal.start.slice(0, 10), pEnd = proposal.end.slice(0, 10);
  const { user } = useAuth();
  const [acting, setActing] = useState(false);
  const access = editAccess(user?.id, lead.owner_id, acting);
  const canEdit = canEditProject(access);
  const [editing, setEditing] = useState(!s);
  const [kept, setKept] = useState<Record<string, string>>({});
  const team0 = team as Team;
  const [text, setText] = useState(s?.programme?.text ?? proposal.text);
  const [promises, setPromises] = useState(s?.promises ?? '');
  // A reviewed suggestion is appended (never replacing existing text); saving stays the form's own button.
  useEffect(() => {
    const onDraft = (e: Event) => { const d = (e as CustomEvent<{ text: string; handled: boolean }>).detail; setPromises(p => appendPromise(p, d.text)); d.handled = true; window.setTimeout(() => document.getElementById('ct-promises')?.focus(), 0); };
    window.addEventListener(PROMISE_EVENT, onDraft);
    return () => window.removeEventListener(PROMISE_EVENT, onDraft);
  }, []);
  const [start, setStart] = useState(s ? local(s.programme?.startsAt).slice(0, 10) : pStart); const [end, setEnd] = useState(s ? local(s.programme?.endsAt).slice(0, 10) : pEnd);
  const offerText = sourceOrder?.content ?? s?.programme?.text ?? '';
  const numText = (v: unknown) => typeof v === 'number' && v > 0 ? String(v) : '';
  const [sessionCount, setSessionCount] = useState(numText(s?.programme?.plannedSessions) || numText(plannedSessions(offerText)));
  const [participantCount, setParticipantCount] = useState(numText(s?.programme?.plannedParticipants) || numText(plannedParticipants(offerText)));
  // Saved rows win; otherwise a one-day programme or the offer's own days and times are shown as an unsaved proposal.
  const savedSessions = readSessions(s?.programme?.sessions);
  const [sessions, setSessions] = useState<SessionRow[]>(() => { if (savedSessions) return savedSessions; const one = s ? sessionFromWindow(local(s.programme?.startsAt), local(s.programme?.endsAt)) : []; return one.length ? one : sessionsFromOffer(offerText, { start, end }).rows; });
  const [receiver, setReceiver] = useState(s?.production_owner_id ?? (team0.some(t => t.id === defaultReceiver) ? defaultReceiver : '')); const [trainer, setTrainer] = useState(s?.responsible_trainer_id ?? '');
  const [note, setNote] = useState(() => s && s.state !== 'approved' ? approvalNoteProposal(sourceOrder, { text: s.programme?.text ?? '', start: local(s.programme?.startsAt), end: local(s.programme?.endsAt) }) : '');
  const noteProposed = useState(note)[0]; const [message, setMessage] = useState(''); const [order, setOrder] = useState(orders.find((o: { id: string }) => o.id === params.get('tilaus'))?.id ?? (orders.length === 1 ? orders[0].id : '')); const [template, setTemplate] = useState(templates.some((t: any) => t.key === 'yrityskoulutus_tilaus') ? 'yrityskoulutus_tilaus' : '');
  const known = new Set((team as Team).map(t => t.id));
  const options: [string, string][] = [...(team as Team).map(t => [t.id, t.email] as [string, string]),
    ...[s?.production_owner_id, s?.responsible_trainer_id].filter((id, i, a): id is string => !!id && !known.has(id) && a.indexOf(id) === i).map(id => [id, `Tallennettu vastuuhenkilö ${id.slice(0, 8)}`] as [string, string])];
  const email = (id?: string | null) => (team as Team).find(t => t.id === id)?.email ?? (id ? `Tunnus ${id.slice(0, 8)}` : 'Ei valittu');
  const delivery = deliveries.find((d: any) => d.order_id === order && d.company_programme_id === s?.id);
  const handoff = handoffs.find((h: any) => h.order_id === order);
  const deferred = !!handoff?.company_deferred_at && handoff?.company_programme_id === s?.id;
  const handoffText = handoff?.company_programme_id === s?.id ? ({ submitted: 'Luovutettu, odottaa tuotannon vastaanottoa', accepted: deferred ? 'Tuotanto vastaanotti ja täydentää' : 'Tuotanto vastaanotti', returned: 'Palautettu täydennettäväksi' } as Record<string, string>)[handoff?.company_state] : undefined;
  const count = (v: string) => /^\d+$/.test(v.trim()) ? Number(v) : null;
  // The offered number of sessions gives that many rows; rows without a day stay open for production.
  const rowsToSave = () => { let rows = sessions; const n = Math.min(count(sessionCount) ?? 0, MAX_SESSIONS); while (rows.length < n) rows = addSession(rows, { date: singleWindowDay(start, end) }); return storeSessions(rows); };
  const save = () => run(async () => { await workflow.save(nextRevisionInput({ caseId: lead.id, current: s, text, promises, startsAt: start, endsAt: end, receiverId: receiver, trainerId: trainer, trainers: trainer ? [email(trainer)] : [], sessions: rowsToSave(), plannedSessions: count(sessionCount), plannedParticipants: count(participantCount) })); clearDirty(); }, s ? 'Uusi revisio tallennettu ja luettu takaisin' : 'Ohjelmaluonnos tallennettu ja luettu takaisin');
  const [initial] = useState({ text, promises, start, end, receiver, trainer, sessionCount, participantCount });
  const [initialSessions] = useState(sessions);
  const unsaved = JSON.stringify({ text, promises, start, end, receiver, trainer, sessionCount, participantCount }) !== JSON.stringify(initial);
  const sessionsChanged = JSON.stringify(storeSessions(sessions)) !== JSON.stringify(storeSessions(initialSessions));
  // Rows that exist only as a proposal are saved with their own button, so the approved content keeps its approval.
  const sessionsUnsaved = sessionsChanged || (!!s && !savedSessions && sessions.length > 0);
  const clearDirty = useUnsavedChanges(unsaved || sessionsChanged || note !== noteProposed || !!message.trim());
  const cancel = () => { setText(initial.text); setPromises(initial.promises); setStart(initial.start); setEnd(initial.end); setReceiver(initial.receiver); setTrainer(initial.trainer); setSessionCount(initial.sessionCount); setParticipantCount(initial.participantCount); setSessions(initialSessions); setEditing(!s); };
  useEffect(() => {
    const touched = new Set<'text' | 'start' | 'end'>();
    if (text !== initial.text) touched.add('text');
    if (start !== initial.start) touched.add('start');
    if (end !== initial.end) touched.add('end');
    const current = { text, start, end };
    const next = upstreamDefaults(current, { text: proposal.text, start: pStart, end: pEnd }, touched);
    if (next.text !== text) setText(next.text);
    if (next.start !== start) setStart(next.start);
    if (next.end !== end) setEnd(next.end);
    // Upstream changes never replace a value or a field cleared by a person.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposal.text, pStart, pEnd]);
  const sourceChanges = [
    { key: 'text', label: 'Sisältö', current: text, value: proposal.text, apply: setText, different: text.trim() !== proposal.text.trim() },
    { key: 'start', label: 'Alkaa', current: start, value: pStart, apply: setStart, different: start !== pStart },
    { key: 'end', label: 'Päättyy', current: end, value: pEnd, apply: setEnd, different: end !== pEnd },
  ].filter(c => c.value && c.different && kept[c.key] !== c.value);

  const awaitingApproval = !!s && s.state !== 'approved';
  const submitted = handoff?.company_programme_id === s?.id && ['submitted', 'accepted'].includes(handoff?.company_state);
  const started = deliveries.some((d: any) => d.company_programme_id === s?.id && d.production_status && d.production_status !== 'suunnittelu');
  const fid = sessionFieldId('ct-session');
  const editField = (id: string) => {
    if (!canEdit) return;
    setEditing(true);
    window.setTimeout(() => {
      const field = document.getElementById(id);
      field?.scrollIntoView({ block: 'center', behavior: 'instant' });
      field?.focus({ preventScroll: true });
    }, 0);
  };
  return <div data-flow-task={awaitingApproval ? undefined : 'programme'} className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-keuda-blue">Koulutusohjelma</h3>{canEdit && <Button type="button" variant="outline" size="sm" onClick={() => editField('ct-text')}><Pencil className="mr-2 h-4 w-4" />Muokkaa ohjelmaa</Button>}</div>
    <ResponsibilityGate access={access} side="sales" caseId={lead.id} ownerName={lead.owner_id ? email(lead.owner_id) : null} onAct={() => setActing(true)} onTaken={() => run(async () => undefined, 'Projektin myyntivastuu on nyt sinulla.')} />
    {canEdit && !editing && <div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" size="sm" onClick={() => editField('ct-start')}><Pencil className="mr-2 h-4 w-4" />Muokkaa ajankohtaa</Button></div>}
    {sourceChanges.length > 0 && <section aria-label="Tilauksen ja ohjelman erot" className="space-y-2 border-l-2 border-primary pl-3"><h4 className="text-sm font-semibold">Tilauksen tieto eroaa ohjelmasta</h4>{sourceChanges.map(c => <div key={c.key} className="space-y-1 text-sm"><p className="font-medium">{c.label}</p><div className="grid gap-2 sm:grid-cols-2"><p className="whitespace-pre-wrap break-words"><span className="block text-xs text-muted-foreground">Ohjelmassa</span>{c.current || 'Ei täytetty'}</p><p className="whitespace-pre-wrap break-words"><span className="block text-xs text-muted-foreground">Vahvistetussa tilauksessa</span>{c.value}</p></div>{canEdit && <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" onClick={() => { setEditing(true); c.apply(c.value); }}>Ota tilauksen tieto</Button><Button type="button" variant="ghost" size="sm" onClick={() => setKept(k => ({ ...k, [c.key]: c.value }))}>Säilytä ohjelman tieto</Button></div>}</div>)}</section>}
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {s ? <><Badge variant="outline">Revisio {s.revision}</Badge><Badge variant={s.state === 'approved' ? 'default' : 'secondary'}>{s.state === 'approved' ? 'Ohjelma hyväksytty' : 'Luonnos'}</Badge>{s.readiness.ready ? <Badge>Aloitusvalmis</Badge> : null}</> : <span className="text-muted-foreground">Ohjelmaa ei ole vielä tallennettu.</span>}
    </div>
    {s && <div className="flex flex-wrap gap-4 text-sm">{[[s.sales_owner_id, "Myyjä"], [s.responsible_trainer_id, "Kouluttaja"], [s.production_owner_id, "Tuotanto"]].map(([id, role]) => <WorkspacePerson key={role} person={(team as Team).find(t => t.id === id)} name={email(id)} role={role} />)}</div>}
    <TrainingTrainers caseId={lead.id} responsibleId={s?.responsible_trainer_id} responsibleName={s?.programme?.trainers?.[0]} team={team as Team} />
    <fieldset disabled={!editing || !canEdit} className="space-y-3"><div className="grid gap-3 sm:grid-cols-2">
      <div><label className="text-xs text-muted-foreground">Myyjä (asiakkaan vastuuhenkilö)</label><div className="mt-2"><WorkspacePerson person={(team as Team).find(t => t.id === lead.owner_id)} name={email(lead.owner_id)} /></div></div>
      <Pick label="Vastuukouluttaja" value={trainer} onChange={setTrainer} options={options} empty="Kouluttaja avoin – tuotanto nimeää" />
      <Pick label="Tuotantovastaava" value={receiver} onChange={setReceiver} options={options} />
      <div />
      <div><label htmlFor="ct-start" className="text-xs text-muted-foreground">Alkaa (ensimmäinen päivä)</label><Input id="ct-start" type="date" value={start} onChange={e => setStart(e.target.value)} /></div>
      <div><label htmlFor="ct-end" className="text-xs text-muted-foreground">Päättyy (viimeinen päivä)</label><Input id="ct-end" type="date" value={end} onChange={e => setEnd(e.target.value)} /></div>
      <div><label htmlFor="ct-planned-sessions" className="text-xs text-muted-foreground">Koulutuskertoja</label><Input id="ct-planned-sessions" inputMode="numeric" placeholder="esim. 4" value={sessionCount} onChange={e => setSessionCount(e.target.value)} /></div>
      <div><label htmlFor="ct-planned-participants" className="text-xs text-muted-foreground">Osallistujia (arvio riittää)</label><Input id="ct-planned-participants" inputMode="numeric" placeholder="esim. 26" value={participantCount} onChange={e => setParticipantCount(e.target.value)} /></div>
      <p className="text-xs text-muted-foreground sm:col-span-2">{!s && proposal.fromOrder.dates && start === pStart && end === pEnd ? 'Päivät on tuotu vahvistetusta tilauksesta – muuta, jos sovittu ajankohta on toinen. ' : ''}Kellonaikoja ei tarvita tässä: yksittäisten koulutuskertojen päivät ja kellonajat sovitaan Koulutuskerrat-listassa, jonka tuotanto täydentää luovutuksen jälkeen.</p>
    </div>
    {editing && canEdit && !submitted && <ProgrammeCopy caseId={lead.id} hasText={!!text.trim()} onCopy={(t, p) => { setText(t); if (p !== null) setPromises(p); window.setTimeout(() => document.getElementById('ct-text')?.focus(), 0); }} />}
    <div><label htmlFor="ct-text" className="text-xs text-muted-foreground">Ohjelma</label><Textarea id="ct-text" rows={6} maxLength={20000} value={text} onChange={e => setText(e.target.value)} />{!s && proposal.fromOrder.text && text.trim() === proposal.text && <p className="mt-1 text-xs text-keuda-blue">Ehdotus: asiakkaan hyväksymän tarjouksen sisältö. Voit tallentaa sen sellaisenaan tai täydentää ohjelmaa.</p>}</div>
    <div><label htmlFor="ct-promises" className="text-xs text-muted-foreground">Asiakkaalle luvattu (näkyy tuotannolle)</label><Textarea id="ct-promises" rows={2} maxLength={4000} value={promises} onChange={e => setPromises(e.target.value)} /></div>
    </fieldset>
    <details open={sessions.length > 0 && sessions.length <= 8 || undefined} className="rounded-md border p-3"><summary className="cursor-pointer text-sm font-semibold text-keuda-blue">Koulutuskerrat – {sessionSummary(sessions)}</summary>
      <div className="space-y-3 pt-3">
        <p className="text-xs text-muted-foreground">Valinnainen myynnille. Jos päivät ja kellonajat on jo sovittu asiakkaan kanssa, tarkista ne tässä. Avoimet rivit jäävät tuotannon sovittaviksi eivätkä estä ohjelman hyväksyntää tai luovutusta.</p>
        <SessionsPanel rows={sessions} onChange={setSessions} idPrefix="ct-session" disabled={!canEdit || started} proposed={!savedSessions && !sessionsChanged} orderId={sourceOrder?.id} defaultDate={singleWindowDay(start, end)} />
        {s && canEdit && !started && sessionsUnsaved && <div className="space-y-1"><StepButton variant="outline" size="sm" busy={busy} missing={[...(unsaved ? [{ label: 'Lomakkeella on muitakin muutoksia – tallenna ne painikkeesta Tallenna uusi revisio', focus: 'ct-save' }] : []), ...sessionGaps(sessions, fid)]} onMissing={() => setEditing(true)} onRun={() => run(async () => { await workflow.saveSessions(s.id, storeSessions(sessions)); clearDirty(); }, 'Koulutuskerrat tallennettu ja luettu takaisin')}><Save className="mr-2 h-4 w-4" />Tallenna koulutuskerrat</StepButton><p className="text-xs text-muted-foreground">Ohjelman sisällön hyväksyntä säilyy; vain koulutuskerrat päivittyvät.</p></div>}
      </div>
    </details>
    {editing && canEdit && <div className="flex flex-wrap gap-2"><StepButton id="ct-save" busy={busy} missing={[...programmeSaveGaps({ text, start, end, receiver, trainer, plannedSessions: sessionCount, plannedParticipants: participantCount }), ...sessionGaps(sessions, fid)]} onRun={save}><Save className="mr-2 h-4 w-4" />{s ? 'Tallenna uusi revisio' : 'Tallenna ohjelmaluonnos'}</StepButton><Button type="button" variant="ghost" disabled={busy} onClick={cancel}>Peruuta muutokset</Button></div>}
    {editing && s && <p className="text-xs text-muted-foreground">Tallennus tekee uuden ohjelmarevision, jonka sisältö hyväksytään uudelleen; tilaussopimus ei muutu.</p>}
    {s && <>
      {s.state !== 'approved' && <div data-flow-task="programme" className="scroll-mt-48 space-y-2 border-t pt-3 focus-visible:outline-none"><h3 className="text-sm font-semibold">Ohjelman hyväksyntä</h3><p className="text-xs text-muted-foreground">Hyväksynnällä vahvistat, että sisältö ja laajuus vastaavat asiakkaan hyväksymää tarjousta. Kirjoita lyhyt tarkistusmerkintä ja paina Hyväksy ohjelma. Kellonaikoja ei tarvitse tarkistaa tässä.</p><div className="flex flex-wrap items-end gap-2"><div className="flex-1 min-w-[12rem]"><label htmlFor="ct-note" className="text-xs text-muted-foreground">Tarkistusmerkintä</label><Input id="ct-note" maxLength={1000} value={note} onChange={e => setNote(e.target.value)} />{noteProposed && note === noteProposed && <p className="mt-1 text-xs text-keuda-blue">Ehdotus – ohjelma vastaa vahvistettua tilausta. Muuta tarvittaessa.</p>}</div><StepButton busy={busy} missing={programmeApproveGaps({ note, unsaved, missing: s.readiness.missing })} onMissing={() => { if (canEdit) setEditing(true); }} onRun={() => run(() => workflow.approveProgramme(s.id, note.trim()), 'Ohjelma hyväksytty ja luettu takaisin')}><Check className="mr-2 h-4 w-4" />Hyväksy ohjelma</StepButton></div></div>}
      <div data-flow-task="handoff" className="space-y-3 border-t pt-3">
        <h3 className="text-sm font-semibold">Luovutus tuotantoon</h3>
        {orders.length === 0 && <p className="text-sm text-muted-foreground">Asiakkaalla ei ole vahvistettua tilausta.</p>}
        {!submitted && <p className="text-xs text-muted-foreground">Luovuta heti, kun tilaus on vahvistettu ja ohjelman sisältö hyväksytty. Tuotanto nimeää kouluttajan, sopii koulutuskertojen päivät ja kellonajat, hyväksyy kapasiteetin ja ilmoittaa asiakkaalle. Koulutusta ei voi käynnistää ennen niitä.</p>}
        {!submitted && (orders.length > 1 || (!delivery && !template)) && <div className="grid gap-3 sm:grid-cols-2">
          {orders.length > 1 && <Pick label="Vahvistettu tilaus" value={order} onChange={setOrder} options={orders.map((o: any) => [o.id, `Tilaus ${new Date(o.created_at).toLocaleDateString('fi-FI')} · ${o.id.slice(0, 8)}`])} />}
          {!delivery && <Pick label="Toteutuspohja" value={template} onChange={setTemplate} options={templates.map((t: any) => [t.key, t.name])} />}
        </div>}
        {!submitted && <div><label htmlFor="ct-handoff-message" className="text-xs text-muted-foreground">Viesti tuotannolle (vapaaehtoinen)</label><Textarea id="ct-handoff-message" rows={2} maxLength={2000} placeholder="Esim. Asiakas toivoo aamupäiviä; kouluttajatoive Juha" value={message} onChange={e => setMessage(e.target.value)} /></div>}
        <div className="flex flex-wrap items-center gap-2">
          {submitted ? <Button disabled><Send className="mr-2 h-4 w-4" />Luovutettu tuotantoon</Button> : <StepButton busy={busy} missing={productionHandoffGaps({ approved: s.state === 'approved', unsaved, missing: s.readiness.missing, orderCount: orders.length, order, template, attached: !!delivery })} onMissing={() => { if (canEdit && unsaved) setEditing(true); }} onRun={() => run(async () => { await workflow.handoffToProduction(s.id, order, template, message); setMessage(''); clearDirty(); }, 'Luovutettu tuotantoon ja luettu takaisin')}><Send className="mr-2 h-4 w-4" />Luovuta tuotantoon</StepButton>}
          {handoffText && <Badge variant="outline">{handoffText}</Badge>}
        </div>
        {deferred && handoff.company_deferred_reason && <p className="rounded-md border bg-muted/40 p-2 text-sm"><span className="text-muted-foreground">Viesti tuotannolle: </span>{handoff.company_deferred_reason}</p>}
        {handoff?.company_state === 'returned' && handoff.company_programme_id === s.id && <p className="text-sm text-destructive">Palautuksen syy: {handoff.company_return_reason}</p>}
      </div>
      <details id="ct-capacity" tabIndex={-1} data-flow-task="capacity" open={params.get('tehtava') === 'capacity' || undefined} className="rounded-md border p-2"><summary className="cursor-pointer text-sm font-medium">Kapasiteetti (tuotanto hyväksyy luovutuksen jälkeen)</summary><div className="pt-3"><CompanyCapacityPanel programmeId={s.id} onChanged={() => run(async () => {}, 'Kapasiteetti päivitetty')} /></div></details>
      {s.readiness.missing.length > 0 && <details className="text-xs text-muted-foreground"><summary>Mitä koulutuksen käynnistäminen vielä vaatii ({s.readiness.missing.length})</summary><ul className="list-disc pl-5">{s.readiness.missing.map((m, i) => <li key={i}>{readinessLabel(m)}</li>)}</ul></details>}
    </>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {result && <p role="status" className="text-sm text-primary">{result}</p>}
  </div>;
}
