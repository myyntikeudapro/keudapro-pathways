import { ListExport } from '@/components/admin/ListExport';
import { NextStep } from '@/components/admin/NextStep';
import { CustomerFiles } from '@/components/admin/CustomerFiles';
import { ProductionFunnel } from '@/components/admin/ProductionFunnel';
import { FrameworksPanel } from '@/components/admin/Frameworks';
import { productionNextStep } from '@/lib/workspaceNextStep';
import { productionTotals } from '@/lib/productionTotals';
import { useFlowTaskFocus } from '@/hooks/useFlowTaskFocus';
import { BillingPlanPanel } from '@/components/admin/BillingPlanPanel';
import { TrainingTeamByProgramme, useProgrammeCase } from '@/components/admin/TrainingTeam';
import { useTrainerQualification } from '@/lib/trainerQualificationData';
import { helsinkiDay } from '@/lib/trainerQualification';
import { QualificationSummary, qualificationOption } from '@/components/admin/TrainerQualification';
import { WorkspaceHeader, headerGhost } from '@/components/admin/WorkspaceHeader';
import { WorkspaceNav } from "@/components/admin/WorkspaceNav";
import { AttendancePanel } from '@/components/admin/AttendancePanel';
import { stateUpdate } from '@/lib/prepTasks';
import { SessionCopy, TrainingNameEdit } from '@/components/admin/TrainingCopyTools';
import { PrepTasks, BLOCKERS_ID, gapAction, gapTab } from '@/components/admin/PrepTasks';
import { WorkspacePerson } from "@/components/admin/WorkspacePerson";
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import NetvisorConnectionCheck from '@/components/admin/NetvisorConnectionCheck';
import { BillingReadyList } from '@/components/admin/BillingReadyList';
import { VatRatesPanel } from '@/components/admin/VatRatesPanel';
import { useProductionData } from '@/hooks/useProductionData';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Choice } from '@/components/admin/CrmWorkspace';
import { ActualUndo, BlockerList, ParticipantList } from '@/components/admin/CorrectionTools';
import { actualUndoBlock, correctionError } from '@/lib/correctionRules';
import { SEO } from '@/components/seo/SEO';
import { dateTime, projectNo, readAll } from '@/lib/crm';
import { BACKLOG_QUEUE, backlogEuro, orderBacklog } from '@/lib/orderBacklog';
import { OrderBacklogList } from '@/components/admin/OrderBacklogList';
import { EMPTY_PRODUCTION, EXCEPTION_LABEL, PRODUCTION_QUEUES, exceptions, productionQueue, readiness, responsibleCovers, withoutArchived, type Delivery } from '@/lib/productionCenter';
import { AlertTriangle, ArrowLeft, CheckCircle2, ClipboardList, Activity, ArchiveRestore, Loader2, LogOut, RefreshCw, ChevronDown, Users, Layers, Pencil, Trash2, X, type LucideIcon } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { ProductionDaily, TrainerLoad } from '@/components/admin/ProductionDaily';
import { PAYMENT_LABEL, PRODUCTION_SECTIONS, productionSection } from '@/lib/productionStatus';
import { daySessions, groupTasks, hkiDay } from '@/lib/productionDaily';
import { CompanyTrainingSales } from '@/components/admin/CompanyTrainingSales';
import { CompanyTrainerCapacity, CompanyHandoffsPanel } from '@/components/admin/CompanyTrainingProduction';
import { helsinkiIso as local, helsinkiLocal } from '@/lib/helsinkiTime';
import { sessionInput, bookingToReuse } from '@/lib/productionSession';
import { billingEligible } from '@/lib/billingReadiness';
import { STAGE_LABEL, boardRow, boardRows, ganttBar, ganttWeeks, timeline, type BoardRow, type CardTab, type Tone } from '@/lib/productionBoard';

type Member = { id: string; email: string; kind?: string };
const db = supabase as any;
const STATUS: [string, string][] = [['suunnittelu', 'Suunnittelu'], ['käynnissä', 'Käynnissä'], ['päättynyt', 'Päättynyt'], ['peruttu', 'Peruttu']];
const COMPLETION: [string, string][] = [['ilmoittautunut', 'Ilmoittautunut'], ['kesken', 'Kesken'], ['suoritettu', 'Suoritettu'], ['keskeytynyt', 'Keskeytynyt']];
const CERT: [string, string][] = [['ei_aloitettu', 'Ei aloitettu'], ['valmisteilla', 'Valmisteilla'], ['myönnetty', 'Myönnetty'], ['ei_oikeutta', 'Ei oikeutta']];
const PAYMENT: [string, string][] = Object.entries(PAYMENT_LABEL);

function Section({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) {
  return <details open={open} className="group rounded-xl border bg-card shadow-card"><summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-4 sm:px-5"><h3 className="text-base font-semibold text-keuda-navy-section">{title}</h3><ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden /></summary><div className="space-y-3 border-t p-4 sm:p-5">{children}</div></details>;
}

function Zone({ title, icon: Icon, tint, open = false, children }: { title: string; icon: LucideIcon; tint?: boolean; open?: boolean; children: ReactNode }) {
  return <details open={open} className={`group rounded-2xl ${tint ? 'border border-border/70 bg-ws-tint' : 'border border-transparent'}`}>
    <summary className={`flex cursor-pointer list-none items-center justify-between gap-2 rounded-2xl py-3 ${tint ? 'px-4 sm:px-5' : 'px-1'} hover:bg-ws-tint`}><h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-ws-area"><Icon className="h-4 w-4" aria-hidden />{title}</h2><span className="flex items-center gap-1 text-xs text-muted-foreground"><span className="group-open:hidden">Avaa</span><span className="hidden group-open:inline">Sulje</span><ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden /></span></summary>
    <div className={`space-y-4 ${tint ? 'px-4 pb-4 sm:px-5 sm:pb-5' : 'pb-2'}`}>{children}</div>
  </details>;
}

function Card({ children }: { children: ReactNode }) {
  return <div data-ui="card" className="rounded-xl border bg-card p-4 shadow-card sm:p-5">{children}</div>;
}

export default function AdminProductionPage() {
  const { user, loading, roleLoading, isEditor, hasRole, signOut } = useAuth();
  if (loading || roleLoading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" aria-label="Tarkistetaan käyttöoikeutta" /></div>;
  if (!user) return <Navigate to="/admin/login" replace />;
  if (!hasRole) return <main className="mx-auto max-w-lg space-y-4 p-6"><h1 className="text-xl font-semibold">Ei käyttöoikeutta työtilaan</h1><p className="text-sm">Tunnuksellasi ei ole pääsyä KeudaPROn sisäiseen työtilaan. Asiantuntijaverkoston omat tiedot löytyvät asiantuntijaportaalista.</p><div className="flex flex-wrap gap-2"><Button asChild><Link to="/asiantuntijat/profiili">Avaa asiantuntijaportaali</Link></Button><Button variant="outline" onClick={signOut}>Kirjaudu ulos</Button></div></main>;
  return <div className="ws-page ws-with-nav ws-area-production"><WorkspaceNav />
    <SEO title="Tuotanto – KeudaPRO" description="Koulutustuotannon työtila." path="/admin/tuotanto" />
    <WorkspaceHeader title="Koulutustuotanto" />
    <main className="container mx-auto space-y-8 px-4 py-8">{isEditor ? <StaffView userId={user.id} /> : <TrainerView />}</main>
  </div>;
}

function useAct() {
  const qc = useQueryClient(); const { toast } = useToast();
  return useMutation({
    mutationFn: async (fn: () => PromiseLike<{ error: { message: string } | null }>) => { const { error } = await fn(); if (error) throw new Error(error.message); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['production_data'] }); qc.invalidateQueries({ queryKey: ['prod_detail'] }); qc.invalidateQueries({ queryKey: ['trainer_view'] }); qc.invalidateQueries({ queryKey: ['attendance'] }); qc.invalidateQueries({ queryKey: ['company_handoffs'] }); qc.invalidateQueries({ queryKey: ['flow_board'] }); qc.invalidateQueries({ queryKey: ['customer_register'] }); },
    onError: (e: Error) => toast({ title: 'Tallennus ei onnistunut', description: correctionError(e.message) ?? (e.message.includes('PROD_SESSION_NOT_ENDED') ? 'Toteuman voi kirjata vasta koulutuskerran päätyttyä.' : e.message.includes('PROD_BILLING_ACTUALS_REQUIRED') ? 'Laskutusvalmius vaatii kaikkien päättyneiden koulutuskertojen toteumat.' : e.message.includes('PROD_ARCHIVE_BILLING_OPEN') ? 'Laskutus on kesken. Merkitse laskutetuksi ennen arkistointia.' : e.message.includes('PROD_ARCHIVE_NOT_ENDED') ? 'Arkistoida voi vasta, kun kaikki koulutuskerrat ovat päättyneet ja toteumat on kirjattu.' : e.message.includes('PROD_ARCHIVE') ? 'Arkistointi ei onnistunut. Tarkista käyttöoikeus ja yritä uudelleen.' : e.message), variant: 'destructive' }),
  });
}

function StaffView({ userId }: { userId: string }) {
  useFlowTaskFocus();
  const [params, setParams] = useSearchParams();
  const query = useProductionData(true, true);
  const act = useAct(); const { toast } = useToast();
  // Archived trainings stay readable (card, archive list) but leave every work view.
  const raw = query.data ?? EMPTY_PRODUCTION;
  const data = withoutArchived(raw);
  const archived = raw.deliveries.filter(d => d.archived_at);
  const team = useQuery({ queryKey: ['prod_team'], queryFn: async () => { const { data, error } = await supabase.functions.invoke('admin-users', { body: { action: 'team' } }); if (error) throw error; return data.users as Member[]; } });
  const { user, isAdmin } = useAuth();
  const email = (id: string | null) => (id === user?.id ? user?.email : id && team.data?.find(m => m.id === id)?.email) || (id ? 'Käyttäjä (hakemistotieto puuttuu)' : 'Ei vastuuhenkilöä');
  const at = params.get('hetki');
  const now = at && Number.isFinite(Date.parse(at)) ? new Date(at) : new Date();
  const queue = params.get('jono'); const mine = params.get('omat') === '1'; const selected = params.get('toteutus');
  if (query.isPending) return <p role="status" className="flex items-center gap-2"><Loader2 className="h-5 w-5 animate-spin" />Ladataan…</p>;
  if (query.isError) return <p role="alert" className="text-destructive">Tuotannon tietoja ei voitu hakea.</p>;
  if (selected) return <DeliveryDetail id={selected} data={raw} team={team.data ?? []} email={email} back={() => { const n = new URLSearchParams(params); n.delete('toteutus'); n.delete('valilehti'); setParams(n); }} />;
  const osio = productionSection(params.get('osio'));
  const go = (k: string) => setParams(k === 'projektit' ? {} : { osio: k });
  const exc = exceptions(data, now);
  const queueData = { ...data, orders: data.orders?.filter(o => !params.get('palvelu') || params.get('palvelu') === 'all' || o.service_key === params.get('palvelu')) };
  const rows = queue ? productionQueue(queueData, queue, now, mine ? userId : undefined) : null;
  const qn = (k: string) => productionQueue(queueData, k, now, mine ? userId : undefined).length;
  const archive = (id: string) => act.mutate(() => db.rpc('prod_delivery_archive', { p_delivery: id }), { onSuccess: () => toast({ title: 'Koulutus arkistoitu', description: 'Löydät sen suppilon alla olevalla Näytä arkistoidut -valinnalla.' }) });
  const unarchive = (id: string) => act.mutate(() => db.rpc('prod_delivery_unarchive', { p_delivery: id }), { onSuccess: () => toast({ title: 'Koulutus palautettu arkistosta' }) });
  const openD = (id: string) => { const n = new URLSearchParams(params); n.set('toteutus', id); n.set('valilehti', 'yhteenveto'); setParams(n); };
  const tabs = <nav aria-label="Tuotannon osiot" className="flex gap-1 overflow-x-auto rounded-xl border bg-card p-1 shadow-card">{PRODUCTION_SECTIONS.map(([k, label]) => <Button key={k} size="sm" aria-current={!queue && osio === k ? 'page' : undefined} variant={!queue && osio === k ? 'default' : 'ghost'} className="shrink-0" onClick={() => go(k)}>{label}{k === 'laskutus' && qn('billingReady') > 0 && <span className="ml-1.5 rounded-full bg-muted px-1.5 text-xs tabular-nums text-foreground">{qn('billingReady')}</span>}</Button>)}
    <Button size="sm" variant="outline" className="ml-auto shrink-0 border-ws-bronze/50 text-ws-bronze hover:bg-ws-bronze-light hover:text-ws-bronze" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw className={`mr-2 h-4 w-4 ${query.isFetching ? 'animate-spin' : ''}`} />Päivitä</Button></nav>;
  // Queues stay URL-addressable for links from the operations centre; the main page no longer lists them.
  const queueBar = <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 shadow-card"><h2 className="mr-auto text-base font-semibold text-keuda-navy-section">{queue === BACKLOG_QUEUE ? 'Avoin tilauskanta · alv 0 %' : <>{PRODUCTION_QUEUES[queue ?? ''] ?? 'Jono'}{mine ? ' · omat vastuut' : ''}</>}</h2>
      <Button size="sm" variant="outline" onClick={() => setParams({})}><ArrowLeft className="mr-1.5 h-4 w-4" aria-hidden />Takaisin suppiloon</Button></div>;
  const queueProject = (deliveryId: string | null) => projectNo(data.projectNumbers?.[data.deliveries.find(d => d.id === deliveryId)?.order_id ?? '']);
  const queueList = (r: ReturnType<typeof productionQueue>, label?: string) => <section aria-label={label} className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">{r.length > 0 && <div className="flex justify-end p-2"><ListExport title={label ?? 'Tuotannon jono'} headers={['Projektinumero', 'Kohde', 'Tiedot', 'Vastuuhenkilö']} criteria={`${r.length} riviä${mine ? ' · omat vastuut' : ''}.`} rows={() => r.map(x => [queueProject(x.deliveryId) ?? '', x.title, x.detail, email(x.ownerId)])} /></div>}{r.length === 0 && <p className="p-4 text-sm text-muted-foreground">Ei rivejä.</p>}{r.map(x => <Button variant="ghost" key={x.id} className="h-auto w-full justify-start whitespace-normal rounded-none p-4 text-left" asChild={Boolean(x.href)} onClick={() => { if (!x.href && x.deliveryId) openD(x.deliveryId); }}>{x.href ? <Link to={x.href}><span><span className="block font-semibold text-keuda-navy-section">{queueProject(x.deliveryId)} {x.title}</span><span className="block text-xs text-muted-foreground">{x.detail} · <WorkspacePerson person={team.data?.find(m => m.id === x.ownerId)} name={email(x.ownerId)} size="xs" /></span></span></Link> : <span><span className="block font-semibold text-keuda-navy-section">{queueProject(x.deliveryId)} {x.title}</span><span className="block text-xs text-muted-foreground">{x.detail} · <WorkspacePerson person={team.data?.find(m => m.id === x.ownerId)} name={email(x.ownerId)} size="xs" /></span></span>}</Button>)}</section>;
  if (queue === BACKLOG_QUEUE) return <>{tabs}{queueBar}<OrderBacklogList data={raw} now={now} email={email} open={openD} /></>;
  if (rows) return <>{tabs}{queueBar}{queueList(rows, PRODUCTION_QUEUES[queue ?? ''])}</>;
  return <>
    {tabs}
    {osio !== 'luovutukset' && osio !== 'puitesopimukset' && <p className="text-sm text-muted-foreground">Valitse koulutus tai luovutus avataksesi sen seuraavan tehtävän.</p>}
    {osio === 'projektit' && <>
      <TotalsStrip data={data} all={raw} now={now} />
      <TodayStrip data={data} now={now} userId={userId} open={openD} more={() => go('paiva')} />
      {exc.length > 0 && <div className="rounded-xl border border-destructive/40 border-l-4 border-l-destructive bg-ws-risk-light p-4 shadow-card sm:p-5">
        <h3 className="flex items-center gap-2 text-lg font-semibold text-destructive"><AlertTriangle className="h-5 w-5" />Poikkeamat ({exc.length})</h3>
        <ul className="mt-3 divide-y divide-destructive/15 text-sm">{exc.slice(0, 8).map(e => <li key={e.key} className="flex flex-wrap items-center gap-2 py-2"><Badge variant="destructive">{EXCEPTION_LABEL[e.kind]}</Badge><button className="font-medium text-foreground underline-offset-2 hover:underline" onClick={() => openD(e.deliveryId)}>{e.label}</button><span className="text-xs text-muted-foreground">· <WorkspacePerson person={team.data?.find(m => m.id === e.ownerId)} name={email(e.ownerId)} size="xs" /></span></li>)}</ul>
        {exc.length > 8 && <Button size="sm" variant="outline" className="mt-2" onClick={() => setParams({ jono: 'exceptions' })}>Näytä kaikki {exc.length}</Button>}
      </div>}
      <WorkList data={data} now={now} mineId={mine ? userId : undefined} team={team.data ?? []} email={email} open={openD} archived={archived} unarchive={unarchive} onArchive={archive} busy={act.isPending} />
    </>}
    {osio === 'paiva' && <ProductionDaily data={data} team={team.data ?? []} userId={userId} email={email} open={openD} />}
    {osio === 'luovutukset' && <>
      <Card><CompanyHandoffsPanel userId={userId} team={team.data ?? []} /></Card>
      <Zone title="Uusi toteutus vahvistetusta tilauksesta" icon={Activity} tint><Card><CreateDelivery /></Card></Zone>
      <Zone title="Yrityskoulutuksen ohjelma ja kapasiteetti" icon={Layers}><Card><CompanyTrainingSales /></Card></Zone>
    </>}
    {osio === 'puitesopimukset' && <Card><FrameworksPanel data={raw} now={now} team={team.data ?? []} email={email} /></Card>}
    {osio === 'resurssit' && <>
      <Card><TrainerLoad data={data} team={team.data ?? []} email={email} /></Card>
      <WorkList data={data} now={now} mineId={mine ? userId : undefined} team={team.data ?? []} email={email} open={openD} fixedView="aikajana" />
    </>}
    {osio === 'laskutus' && <>
      <p className="text-sm text-muted-foreground">Sopimuksen mukaan laskutuspäivään tulleet avoimet erät. Netvisor-lasku näyttää erän laskun esikatselun; maksutila merkitään muuten käsin.</p>
      <BillingReadyList rows={productionQueue(queueData, 'billingReady', now, mine ? userId : undefined)} label={PRODUCTION_QUEUES.billingReady} project={queueProject} ownerName={email} owner={id => <WorkspacePerson person={team.data?.find(m => m.id === id)} name={email(id)} size="xs" />} />
      <VatRatesPanel isAdmin={isAdmin} now={now} />
      {isAdmin && <NetvisorConnectionCheck />}
    </>}
  </>;
}

/** Small totals row above the funnel: figures the funnel columns do not show. */
function TotalsStrip({ data, all, now }: { data: typeof EMPTY_PRODUCTION; all: typeof EMPTY_PRODUCTION; now: Date }) {
  const t = productionTotals(data, all, now);
  const b = orderBacklog(all, now); const listed = b.open.length + b.missing.length + b.partial.length;
  // One euro figure only: orders whose remaining value is unknown are named beside it, never added to it.
  const backlogMeta = ['alv 0 %', `${b.open.length} ${b.open.length === 1 ? 'tilaus' : 'tilausta'}`, b.missing.length ? `${b.missing.length} ilman vahvistettua arvoa` : '', b.partial.length ? `${b.partial.length} osittain toimitettua ei mukana` : ''].filter(Boolean).join(' · ');
  const item = (label: string, value: number | string, meta: string, href?: string, risk?: boolean) => {
    const body = <><dt className="text-xs text-muted-foreground">{label}</dt><dd className="flex flex-wrap items-baseline gap-x-2"><span className={`text-2xl font-bold tabular-nums ${risk ? 'text-destructive' : 'text-keuda-navy-section'}`}>{value}</span><span className="text-xs text-muted-foreground">{meta}</span></dd></>;
    return href ? <Link to={href} className="block rounded-md px-4 py-3 hover:bg-ws-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">{body}</Link> : <div className="px-4 py-3">{body}</div>;
  };
  return <dl aria-label="Tuotannon luvut" className="grid divide-y rounded-xl border bg-card shadow-card sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-y-0">
    {item('Avoin tilauskanta', backlogEuro(b.total), backlogMeta, listed ? `/admin/tuotanto?jono=${BACKLOG_QUEUE}` : undefined)}
    {item('Alkaa 30 päivän sisällä', t.upcoming, t.upcoming ? `${t.upcomingReady} aloitusvalmiina · ${t.upcoming - t.upcomingReady} ei vielä` : 'Ei alkavia koulutuksia', t.upcoming ? `/admin/tuotanto?jono=${t.upcoming > t.upcomingReady ? 'upcomingNotReady' : 'upcomingReady'}` : undefined)}
    {item(`Toteutettu vuonna ${t.year}`, t.heldTrainings, t.heldSessions ? `${t.heldSessions} pidettyä koulutuskertaa` : 'Ei kirjattuja toteumia')}
    {item('Huomiota vaativat koulutukset', t.attention, t.openExceptions ? `${t.openExceptions} avointa poikkeamaa` : 'Ei avoimia poikkeamia', t.openExceptions ? '/admin/tuotanto?jono=exceptions' : undefined, t.attention > 0)}
  </dl>;
}

function TodayStrip({ data, now, userId, open, more }: { data: typeof EMPTY_PRODUCTION; now: Date; userId: string; open: (id: string) => void; more: () => void }) {
  const g = groupTasks(data, now, userId); const tasks = [...g.myohassa, ...g.tanaan].slice(0, 3);
  const sessions = daySessions(data, hkiDay(now.toISOString()));
  if (!tasks.length && !sessions.length) return null;
  const hm = (iso: string) => helsinkiLocal(iso).slice(11, 16).replace(':', '.');
  return <section aria-label="Tänään" className="flex flex-wrap items-start gap-x-6 gap-y-2 rounded-xl border bg-card p-4 text-sm shadow-card">
    <h3 className="w-full font-semibold text-keuda-navy-section sm:w-auto">Tänään</h3>
    {tasks.length > 0 && <ul className="min-w-0 flex-1 space-y-1">{tasks.map(t => <li key={t.id}><button className="text-left hover:underline" onClick={() => open(t.delivery_id)}><span className={g.myohassa.includes(t) ? 'text-destructive' : ''}>{g.myohassa.includes(t) ? 'Myöhässä: ' : ''}{t.title}</span></button></li>)}</ul>}
    {sessions.length > 0 && <ul className="min-w-0 flex-1 space-y-1">{sessions.map(s => <li key={s.id}><button className="text-left hover:underline" onClick={() => open(s.delivery_id)}>{hm(s.starts_at)}–{hm(s.ends_at)} {s.delivery.title}</button></li>)}</ul>}
    <Button size="sm" variant="ghost" onClick={more}>Päivän työ</Button>
  </section>;
}

const TONE: Record<Tone, { dot: string; text: string; label: string }> = {
  ok: { dot: 'bg-ws-ok', text: 'text-ws-ok', label: 'Kunnossa' }, warn: { dot: 'bg-ws-warn', text: 'text-ws-warn', label: 'Seurattava' }, risk: { dot: 'bg-destructive', text: 'text-destructive', label: 'Este' },
};
function Light({ tone }: { tone: Tone }) { return <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${TONE[tone].dot}`} aria-label={TONE[tone].label} />; }

function WorkList({ data, now, mineId, team, email, open, fixedView, archived = [], unarchive, onArchive, busy }: { data: typeof EMPTY_PRODUCTION; now: Date; mineId?: string; team: Member[]; email: (id: string | null) => string; open: (id: string) => void; fixedView?: 'aikajana'; archived?: Delivery[]; unarchive?: (id: string) => void; onArchive?: (id: string) => void; busy?: boolean }) {
  const [params, setParams] = useSearchParams();
  const onlyUnscheduled = params.get('vaihe') === 'aikatauluttamatta';
  // The funnel is the main view; list, Gantt and weekly sessions are alternatives of the same filtered set.
  const view = fixedView ?? (['suppilo', 'lista', 'gantt', 'aikajana'] as const).find(v => v === params.get('nakyma')) ?? (onArchive && !onlyUnscheduled ? 'suppilo' : 'lista');
  const funnel = view === 'suppilo' && !!onArchive;
  const showDone = params.get('valmiit') === '1';
  const showArchived = !!unarchive && params.get('arkisto') === '1';
  const owner = params.get('vastuu') ?? '';
  const search = (params.get('haku') ?? '').trim().toLowerCase();
  const all = boardRows(data, now, mineId, showDone);
  const rows = all.filter(r => (!onlyUnscheduled || r.stage === 'aikatauluttamatta') && (!owner || r.ownerId === owner) && (!search || r.title.toLowerCase().includes(search) || !!projectNo(r.projectNo)?.includes(search)));
  const unscheduled = all.filter(r => r.stage === 'aikatauluttamatta').length;
  const owners = [...new Set(all.map(r => r.ownerId).filter(Boolean))];
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(params); v ? n.set(k, v) : n.delete(k); setParams(n, { replace: k === 'haku' }); };
  const person = (id: string) => <WorkspacePerson person={team.find(m => m.id === id)} name={email(id)} size="xs" />;
  const views = fixedView ? [] : [...(onArchive ? [['suppilo', 'Suppilo']] : []), ['lista', 'Lista'], ['gantt', 'Gantt'], ['aikajana', 'Koulutuskerrat viikoittain']] as [string, string][];
  const defaultView = onArchive ? 'suppilo' : 'lista';
  return <section className="rounded-xl border bg-card shadow-card">
    <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3"><h3 className="mr-auto text-base font-semibold text-keuda-navy-section">Koulutukset <span className="text-xs font-normal text-muted-foreground">{funnel ? (mineId ? 'omat' : 'luovutuksesta arkistointiin') : `${rows.length} kpl${mineId ? ' · omat' : ''}`}</span></h3>
      <div className="inline-flex rounded-md border p-0.5" role="group" aria-label="Näkymä">{views.map(([v, l]) => <Button key={v} size="sm" variant={view === v ? 'secondary' : 'ghost'} aria-pressed={view === v} onClick={() => { const n = new URLSearchParams(params); v === defaultView ? n.delete('nakyma') : n.set('nakyma', v); if (v === 'suppilo') { n.delete('vaihe'); n.delete('valmiit'); } setParams(n); }}>{l}</Button>)}</div>
      <ListExport title="Koulutukset" headers={['Projektinumero', 'Koulutus', 'Vaihe', 'Tilanne', 'Seuraava tehtävä', 'Alkaa', 'Päättyy', 'Vastuuhenkilö', 'Tehtäviä valmiina']} criteria={`Haun ja rajauksen koulutukset: ${rows.length} kpl${mineId ? ' · omat' : ''}${showDone ? '' : ' · ilman toteumiltaan valmiita'}.`} rows={() => rows.map(r => [projectNo(r.projectNo) ?? '', r.title, STAGE_LABEL[r.stage], r.reason, r.next, r.firstStart ? dateTime(r.firstStart) : '', r.lastEnd ? dateTime(r.lastEnd) : '', email(r.ownerId), `${r.done} / ${r.total}`])} /></div>
    <div className="flex flex-wrap items-center gap-2 border-b bg-ws-tint/40 px-4 py-2">
      <Input type="search" aria-label="Hae koulutusta" placeholder="Hae koulutusta" className="h-8 w-full sm:w-56" defaultValue={params.get('haku') ?? ''} onChange={e => set('haku', e.target.value || null)} />
      <select aria-label="Vastuuhenkilö" className="h-8 rounded-md border bg-background px-2 text-sm" value={owner} onChange={e => set('vastuu', e.target.value || null)}><option value="">Kaikki vastuuhenkilöt</option>{owners.map(id => <option key={id} value={id}>{email(id)}</option>)}</select>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={!!mineId} onChange={e => set('omat', e.target.checked ? '1' : null)} />Vain omat</label>
      {!funnel && <Button size="sm" variant={onlyUnscheduled ? 'default' : 'outline'} onClick={() => set('vaihe', onlyUnscheduled ? null : 'aikatauluttamatta')}>Aikatauluttamattomat <span className="ml-1.5 rounded-full bg-muted px-1.5 text-xs tabular-nums text-foreground">{unscheduled}</span></Button>}
      {!funnel && <label className="ml-auto flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-primary" checked={showDone} onChange={e => set('valmiit', e.target.checked ? '1' : null)} />Näytä toteumiltaan valmiit</label>}</div>
    {!funnel && rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">Ei koulutuksia tällä rajauksella.</p>}
    {funnel ? <div className="p-3 sm:p-4"><ProductionFunnel data={data} now={now} mineId={mineId} team={team} email={email} onArchive={onArchive} busy={!!busy} /></div> : view === 'gantt' ? rows.length > 0 && <Gantt rows={rows} now={now} open={open} /> : view === 'lista' ? <ul className="divide-y">{rows.map(r => <li key={r.id}><button className="grid w-full gap-1 p-4 text-left hover:bg-ws-tint md:grid-cols-[minmax(0,2fr)_9rem_8rem_minmax(0,1fr)_minmax(0,2fr)] md:items-center md:gap-3" onClick={() => open(r.id)}>
      <span className="flex min-w-0 items-center gap-2"><Light tone={r.tone} /><span className="min-w-0 break-words font-semibold text-keuda-blue">{r.projectNo && <span className="mr-1.5 text-xs font-normal text-muted-foreground">{projectNo(r.projectNo)}</span>}{r.title}</span></span>
      <span><Badge variant="outline">{STAGE_LABEL[r.stage]}</Badge></span>
      <span className="text-xs text-muted-foreground">{r.firstStart ? dateTime(r.firstStart) : 'Ei aikataulua'}</span>
      <span className="text-xs">{person(r.ownerId)}</span>
      <span className="text-xs"><span className={`block font-medium ${TONE[r.tone].text}`}>{r.reason}</span><span className="block text-muted-foreground">Seuraavaksi: {r.next}{r.total ? ` · kriittiset ${r.done}/${r.total}` : ''}</span></span>
    </button></li>)}</ul>
    : <div className="space-y-4 p-4">{(() => { const weeks = timeline(data, new Set(rows.map(r => r.id))); const byId = new Map(rows.map(r => [r.id, r]));
        if (!weeks.length) return <p className="text-sm text-muted-foreground">Ei aikataulutettuja koulutuskertoja.{unscheduled ? ` ${unscheduled} koulutusta odottaa aikataulutusta.` : ''}</p>;
        return weeks.map(([wk, items]) => { const trainerCount = new Map<string, number>(); items.forEach(i => i.trainers.forEach(t => trainerCount.set(t, (trainerCount.get(t) ?? 0) + 1)));
          return <div key={wk}><h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Viikko alkaen {new Date(`${wk}T12:00:00`).toLocaleDateString('fi-FI')}</h4>
            <ul className="divide-y rounded-lg border">{items.map(i => { const r = byId.get(i.deliveryId)!; return <li key={i.sessionId}><button className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 p-3 text-left text-sm hover:bg-ws-tint" onClick={() => open(i.deliveryId)}><Light tone={r.tone} /><span className="w-40 shrink-0 text-xs tabular-nums text-muted-foreground">{dateTime(i.starts_at)}–{new Date(i.ends_at).toLocaleTimeString('fi-FI', { timeZone: 'Europe/Helsinki', hour: '2-digit', minute: '2-digit' })}</span><span className="min-w-0 flex-1 break-words"><strong>{r.title}</strong> · {i.title}</span><span className="text-xs">{i.trainers.length ? i.trainers.map(t => <span key={t} className="mr-2">{person(t)}{(trainerCount.get(t) ?? 0) > 1 ? <span className="ml-1 text-muted-foreground">({trainerCount.get(t)} koulutuskertaa viikolla)</span> : null}</span>) : <span className="text-destructive">Kouluttaja puuttuu</span>}</span></button></li>; })}</ul></div>; }); })()}</div>}
    {unarchive && <div className="flex justify-end border-t px-4 py-2"><Button size="sm" variant="link" className="h-auto p-0 text-sm" aria-expanded={showArchived} onClick={() => set('arkisto', showArchived ? null : '1')}>{showArchived ? 'Piilota arkistoidut' : `Näytä arkistoidut (${archived.length})`}</Button></div>}
    {showArchived && <div className="border-t bg-ws-tint/40 p-4"><h4 className="text-sm font-semibold text-keuda-navy-section">Arkistoidut koulutukset</h4>
      {archived.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">Ei arkistoituja koulutuksia.</p> : <ul className="mt-2 divide-y rounded-lg border bg-background">{archived.map(a => <li key={a.id} className="flex flex-wrap items-center gap-2 p-3 text-sm"><span className="min-w-0 flex-1"><span className="block break-words font-medium">{a.title}</span><span className="block text-xs text-muted-foreground">Arkistoitu {a.archived_at ? dateTime(a.archived_at) : ''} · {email(a.production_owner_id)}</span></span><Button size="sm" variant="ghost" onClick={() => open(a.id)}>Avaa</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => unarchive?.(a.id)}><ArchiveRestore className="mr-1.5 h-4 w-4" aria-hidden />Palauta arkistosta</Button></li>)}</ul>}</div>}
  </section>;
}

function Gantt({ rows, now, open }: { rows: BoardRow[]; now: Date; open: (id: string) => void }) {
  const weeks = ganttWeeks(now); const today = weeks.indexOf(weeks.find((_, i) => i === 2)!);
  const dayOffset = ((now.getDay() + 6) % 7) / 7;
  const cols = { gridTemplateColumns: `repeat(${weeks.length}, minmax(3.25rem, 1fr))` };
  const wn = (iso: string) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7)); const y = new Date(d.getFullYear(), 0, 4); return 1 + Math.round(((d.getTime() - y.getTime()) / 86400000 - 3 + ((y.getDay() + 6) % 7)) / 7); };
  const bar: Record<Tone, string> = { ok: 'bg-ws-ok', warn: 'bg-ws-warn', risk: 'bg-destructive' };
  return <div className="grid grid-cols-[minmax(12rem,22rem)_1fr] overflow-hidden">
    <div className="border-r">
      <div className="flex h-12 items-end justify-between border-b bg-ws-tint px-3 pb-1.5 text-xs font-semibold text-keuda-navy-section"><span>Koulutus</span><span>Kriittiset</span></div>
      {rows.map(r => <button key={r.id} onClick={() => open(r.id)} className="flex h-14 w-full items-center gap-2 border-b px-3 text-left hover:bg-ws-tint">
        <Light tone={r.tone} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-keuda-blue">{r.projectNo && <span className="mr-1.5 text-xs font-normal text-muted-foreground">{projectNo(r.projectNo)}</span>}{r.title}</span><span className="block truncate text-xs text-muted-foreground">{STAGE_LABEL[r.stage]} · {r.reason}</span></span>
        <span className="flex shrink-0 items-center gap-1 text-xs tabular-nums text-muted-foreground"><ClipboardList className="h-3.5 w-3.5" />{r.done}/{r.total}</span></button>)}
    </div>
    <div className="overflow-x-auto"><div className="relative min-w-[44rem]">
      <div className="grid h-12 border-b bg-ws-tint text-center text-[11px] leading-tight" style={cols}>{weeks.map((w, i) => <div key={w} className={`flex flex-col justify-end border-l pb-1.5 ${i === today ? 'font-semibold text-keuda-navy-section' : 'text-muted-foreground'}`}><span>{new Date(`${w}T12:00:00`).toLocaleDateString('fi-FI', { day: 'numeric', month: 'numeric' })}</span><span>vk {wn(w)}</span></div>)}</div>
      {rows.map(r => { const b = ganttBar(weeks, r.firstStart, r.lastEnd); return <div key={r.id} className="relative grid h-14 border-b" style={cols}>{weeks.map(w => <div key={w} className="border-l" />)}
        {b ? <button onClick={() => open(r.id)} title={`${r.title}: ${r.firstStart ? dateTime(r.firstStart) : ''}${r.lastEnd ? ` – ${dateTime(r.lastEnd)}` : ''}`} className={`absolute top-1/2 h-5 -translate-y-1/2 rounded-full ${bar[r.tone]} opacity-90 shadow-sm hover:opacity-100`} style={{ left: `calc(${(b.start / weeks.length) * 100}% + 4px)`, width: `calc(${(b.span / weeks.length) * 100}% - 8px)` }}><span className="sr-only">{r.title}</span></button>
          : <span className="absolute inset-y-0 left-2 flex items-center text-xs text-muted-foreground">{r.firstStart ? 'Aikajanan ulkopuolella' : 'Ei aikataulua'}</span>}</div>; })}
      <div aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-destructive" style={{ left: `${((today + dayOffset) / weeks.length) * 100}%` }}><span className="absolute top-11 -left-1 h-2 w-2 rounded-full bg-destructive" /></div>
    </div></div>
  </div>;
}

function CreateDelivery() {
  const act = useAct(); const [order, setOrder] = useState(''); const [tpl, setTpl] = useState('A');
  const orders = useQuery({ queryKey: ['prod_orders'], queryFn: async () => {
    const [o, d] = await Promise.all([readAll((f, t) => db.from('crm_orders').select('id,service_key,starts_on,organization_id,crm_organizations(name)').order('created_at').range(f, t)), readAll((f, t) => db.from('prod_deliveries').select('order_id').range(f, t))]);
    const used = new Set((d as any[]).map(x => x.order_id)); return (o as any[]).filter(x => !used.has(x.id));
  } });
  const templates = useQuery({ queryKey: ['prod_templates'], queryFn: async () => { const { data, error } = await db.from('prod_templates').select('key,name').order('key'); if (error) throw error; return data as { key: string; name: string }[]; } });
  if (!orders.data?.length) return <p className="text-sm text-muted-foreground">Kaikista vahvistetuista tilauksista on jo toteutus.</p>;
  return <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={(e: FormEvent) => { e.preventDefault(); act.mutate(() => db.rpc('prod_create_delivery', { p_order_id: order, p_template_key: tpl })); setOrder(''); }}>
    <Choice label="Vahvistettu tilaus" value={order} onChange={setOrder} options={orders.data.map(o => [o.id, `${o.crm_organizations?.name ?? 'Asiakas'} · ${o.service_key} · ${o.starts_on}`])} />
    <Choice label="Toteutuspohja" value={tpl} onChange={setTpl} options={(templates.data ?? []).map(t => [t.key, `${t.key} · ${t.name}`])} />
    <Button disabled={!order || act.isPending}>Luo toteutus</Button>
  </form>;
}

function DeliveryDetail({ id, data, team, email, back }: { id: string; data: typeof EMPTY_PRODUCTION; team: Member[]; email: (id: string | null) => string; back: () => void }) {
  const act = useAct();
  const d = data.deliveries.find(x => x.id === id);
  const extra = useQuery({ queryKey: ['prod_detail', id], queryFn: async () => {
    const [p, m, f] = await Promise.all(['prod_participants', 'prod_message_drafts', 'prod_feedback'].map(t => db.from(t).select('*').eq('delivery_id', id).order('created_at')));
    for (const r of [p, m, f]) if (r.error) throw r.error; return { participants: p.data as any[], drafts: m.data as any[], feedback: f.data as any[] };
  } });
  const [s, setS] = useState({ title: '', start: '', end: '' }); const [editingSession, setEditingSession] = useState<string | null>(null); const [q, setQ] = useState({ severity: 'keskitaso', description: '' });
  const [params, setParams] = useSearchParams();
  const tab = (params.get('valilehti') as CardTab | null) ?? 'yhteenveto';
  const goTab = (t: CardTab) => { const n = new URLSearchParams(params); n.set('valilehti', t); setParams(n); };
  const [draft, setDraft] = useState({ audience: 'Osallistujat', subject: '', body: '' }); const [fb, setFb] = useState({ score: '5', comment: '' });
  // The same advisory qualification reading as in sales and the handoff, here per training occasion on its own day.
  const { isEditor } = useAuth(); const programme = useProgrammeCase((d as any)?.company_programme_id);
  const qual = useTrainerQualification({ trainingKey: programme.data?.case_lead_id, templateKey: d?.template_key, named: data.bookings.filter(b => b.status !== 'peruttu' && data.sessions.some(x => x.id === b.session_id && x.delivery_id === id)).map(b => b.trainer_id), enabled: isEditor && !d?.archived_at });
  if (!d) return <div><Button variant="ghost" onClick={back}><ArrowLeft className="mr-2 h-4 w-4" />Takaisin</Button><p>Toteutusta ei löydy tai sinulla ei ole siihen oikeutta.</p></div>;
  const sessions = data.sessions.filter(x => x.delivery_id === id).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const tasks = data.tasks.filter(x => x.delivery_id === id).sort((a, b) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9'));
  const r = readiness(data, id); const exc = exceptions(data, new Date()).filter(e => e.deliveryId === id);
  const billing = data.billing.find(b => b.delivery_id === id);
  const canBill = billingEligible(sessions, data.actuals);
  const undoBlock = actualUndoBlock(d, billing?.payment_status);
  const row = boardRow(data, id, new Date());
  const TABS: [CardTab, string][] = [['yhteenveto', 'Yhteenveto'], ['aikataulu', `Aikataulu ja kouluttajat (${sessions.length})`], ['tehtavat', `Tehtävät ja esteet (${tasks.filter(t => !t.completed_at).length})`], ['osallistujat', 'Osallistujat'], ['toteumat', 'Toteumat ja laskutus'], ['laatu', 'Laatu, viestit ja palaute'], ['tiedostot', 'Tiedostot']];
  const show = (t: CardTab) => tab === t;
  const people: [string, string][] = team.map(m => [m.id, `${m.email}${m.kind === 'trainer' ? ' (kouluttaja)' : ''}`]);
  const staff: [string, string][] = team.filter(m => m.kind !== 'trainer').map(m => [m.id, m.email]);
  return <article className="space-y-5">
    <Button variant="ghost" onClick={back}><ArrowLeft className="mr-2 h-4 w-4" />Kaikki toteutukset</Button>
    <NextStep step={productionNextStep(row, data.orders.find(o => o.id === d.order_id) ? `/admin/tuotanto?${new URLSearchParams({ toteutus: id, valilehti: 'toteumat' })}` : undefined)} owner={email(d.production_owner_id)} />
    <header className="rounded-xl border border-l-4 border-l-keuda-blue bg-card p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="min-w-0 break-words text-xl font-bold text-keuda-navy-section sm:text-2xl">{data.projectNumbers?.[d.order_id] && <span className="mr-2 text-base font-medium text-muted-foreground">{projectNo(data.projectNumbers[d.order_id])}</span>}{d.title}</h2>
        {!d.archived_at && <TrainingNameEdit key={d.title} delivery={d} pending={act.isPending} onSave={title => act.mutate(() => db.from('prod_deliveries').update({ title }).eq('id', id))} />}</div>
      {d.archived_at && <Badge variant="outline" className="mt-1">Arkistoitu {dateTime(d.archived_at)}</Badge>}
      <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-3 text-sm">
        <div><dt className="text-xs text-muted-foreground">Alkaa</dt><dd className="font-medium">{r.firstStart ? dateTime(r.firstStart) : 'Ei aikataulua'}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Tuotannon tila</dt><dd className="font-medium">{STATUS.find(x => x[0] === d.production_status)?.[1] ?? d.production_status}</dd></div>
        <div><dt className="text-xs text-muted-foreground">Vastuuhenkilö</dt><dd className="font-medium"><WorkspacePerson person={team.find(m => m.id === d.production_owner_id)} name={email(d.production_owner_id)} size="xs" /></dd></div>
        <div><dt className="text-xs text-muted-foreground">Aloitusvalmius</dt><dd>{r.ready ? <span className="inline-flex items-center gap-1 font-medium text-ws-ok"><CheckCircle2 className="h-4 w-4" />Valmis</span>
          : <Button variant="link" className="h-auto p-0 font-semibold text-ws-warn" onClick={() => goTab(gapTab(r.gaps[0]))}><AlertTriangle className="mr-1 h-4 w-4" />{r.gaps.length} puuttuu – näytä</Button>}</dd></div>
        {exc.length > 0 && <div><dt className="text-xs text-muted-foreground">Poikkeamat</dt><dd><Button variant="link" className="h-auto p-0 font-semibold text-destructive" onClick={() => goTab('yhteenveto')}>{exc.length} avointa – näytä</Button></dd></div>}
      </dl>
      <details className="mt-3 border-t pt-3 text-sm"><summary className="cursor-pointer text-muted-foreground">Muuta tilaa tai vastuuhenkilöä</summary>
        <div className="mt-3 grid max-w-xl gap-2 sm:grid-cols-2"><Choice label="Tuotannon tila" value={d.production_status} onChange={v => act.mutate(() => db.from('prod_deliveries').update({ production_status: v }).eq('id', id))} options={STATUS} /><Choice label="Tuotannon vastuuhenkilö" value={d.production_owner_id} onChange={v => act.mutate(() => db.from('prod_deliveries').update({ production_owner_id: v }).eq('id', id))} options={staff.length ? staff : [[d.production_owner_id, email(d.production_owner_id)]]} /></div>
        <p className="mt-2 text-xs text-muted-foreground">Pohja {d.template_key} · luotu {dateTime(d.created_at)} · myynnin vastuu {email(d.sales_owner_id)}</p></details>
    </header>

    <div role="tablist" aria-label="Koulutuskortin osiot" className="flex gap-1 overflow-x-auto rounded-xl border bg-card p-1 shadow-card">{TABS.map(([k, label]) => <Button key={k} role="tab" aria-selected={tab === k} size="sm" variant={tab === k ? 'default' : 'ghost'} className="shrink-0" onClick={() => goTab(k)}>{label}</Button>)}</div>
    {show('yhteenveto') && <>
    <div className={`rounded-xl border border-l-4 p-4 shadow-card sm:p-5 ${r.ready ? 'border-l-ws-ok bg-ws-ok-light' : 'border-l-ws-warn bg-ws-warn-light'}`}><h3 className={`flex items-center gap-2 text-lg font-semibold ${r.ready ? 'text-ws-ok' : 'text-ws-warn'}`}>{r.ready ? <CheckCircle2 className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}{r.ready ? 'Aloitusvalmis' : 'Ei aloitusvalmis'}</h3>{!r.ready && <ul className="mt-3 space-y-1.5 text-sm text-foreground">{r.gaps.map((g, i) => <li key={i} className="flex flex-wrap items-center justify-between gap-2 border-t border-ws-warn/20 pt-1.5 first:border-t-0 first:pt-0"><span className="min-w-0 break-words">{g.label}</span><Button size="sm" variant="outline" className="bg-background" onClick={() => goTab(gapTab(g))}>{gapAction(g)}</Button></li>)}</ul>}</div>
    {exc.length > 0 && <div className="rounded-xl border border-destructive/40 border-l-4 border-l-destructive bg-ws-risk-light p-4 shadow-card sm:p-5"><h3 className="flex items-center gap-2 text-lg font-semibold text-destructive"><AlertTriangle className="h-5 w-5" />Poikkeamat ({exc.length})</h3><ul className="mt-2 space-y-1.5 text-sm">{exc.map(e => <li key={e.key}><Badge variant="destructive" className="mr-2">{EXCEPTION_LABEL[e.kind]}</Badge>{e.label} <span className="text-xs text-muted-foreground">· <WorkspacePerson person={team.find(m => m.id === e.ownerId)} name={email(e.ownerId)} size="xs" /></span></li>)}</ul></div>}
    </>}
    {show('aikataulu') && <Section open title="Koulutuskerrat ja kouluttajavaraukset">
      {sessions.length > 0 && <div className="flex justify-end"><ListExport title={`Koulutuskerrat ${d.title}`} headers={['Nro', 'Koulutuskerta', 'Alkaa', 'Päättyy', 'Kouluttaja', 'Toteuma']} criteria={`${d.title}: ${sessions.length} koulutuskertaa.`} rows={() => sessions.map(x => { const bks = data.bookings.filter(b => b.session_id === x.id && b.status !== 'peruttu'); const held = data.actuals.some(a => a.session_id === x.id && a.held === true); const resp = responsibleCovers(data, x); const names = [...bks.map(b => email(b.trainer_id)), ...(resp && !bks.some(b => b.trainer_id === resp.trainer_id) ? [`${resp.name ?? 'vastuukouluttaja'} (vastuukouluttaja)`] : [])]; return [x.seq, x.title, dateTime(x.starts_at), dateTime(x.ends_at), names.join(', ') || 'ei varattu', held ? 'Kirjattu' : 'Ei kirjattu']; })} /></div>}
      {!d.archived_at && <TrainingTeamByProgramme programmeId={(d as any).company_programme_id} team={team} templateKey={d.template_key} />}
      <ul className="divide-y text-sm">{sessions.map(x => { const bks = data.bookings.filter(b => b.session_id === x.id && b.status !== 'peruttu'); const held = data.actuals.some(a => a.session_id === x.id && a.held === true); const resp = responsibleCovers(data, x); const respOnly = resp && !bks.some(b => b.trainer_id === resp.trainer_id) ? resp : null; return <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><strong>{x.seq}. {x.title}</strong> · {dateTime(x.starts_at)}–{dateTime(x.ends_at)}<span className="block text-xs text-muted-foreground">Kouluttaja: {bks.length ? bks.map(b => <WorkspacePerson key={b.id} person={team.find(m => m.id === b.trainer_id)} name={email(b.trainer_id)} size="xs" />) : respOnly ? null : 'ei varattu'}{respOnly && <span data-testid="session-responsible">{bks.length ? ', ' : ''}{respOnly.name ?? 'vastuukouluttaja'} (vastuukouluttaja)</span>} · Toteuma: {held ? 'kirjattu' : 'ei kirjattu'}</span>{bks.map(b => <span key={b.id} className="mt-1 block"><QualificationSummary q={qual} person={b.trainer_id} day={helsinkiDay(x.starts_at)} compact /></span>)}</span>
        <span className="flex flex-wrap gap-2"><div className="w-full max-w-56"><Choice label={resp ? "Varaa toinen kouluttaja (valinnainen)" : "Varaa kouluttaja"} value="" onChange={v => act.mutate(() => { const existing = bookingToReuse(data.bookings, x.id, v); return existing ? db.from('prod_trainer_bookings').update({ status: 'varattu' }).eq('id', existing) : db.from('prod_trainer_bookings').insert({ session_id: x.id, trainer_id: v }); })} options={people.map(([v, l]) => [v, qualificationOption(qual, v, l, helsinkiDay(x.starts_at))] as [string, string])} /></div>
          {bks.map(b => <Button key={b.id} size="sm" variant="ghost" disabled={act.isPending || held} title={`Peru kouluttajan ${email(b.trainer_id)} varaus`} aria-label={`Peru varaus: ${x.title}, ${email(b.trainer_id)}`} onClick={() => { if (window.confirm('Perutaanko tämä kouluttajavaraus? Voit valita sen jälkeen uuden kouluttajan.')) act.mutate(() => db.from('prod_trainer_bookings').update({ status: 'peruttu' }).eq('id', b.id)); }}><X className="mr-1 h-4 w-4" />Peru varaus</Button>)}
          <Button size="sm" variant="outline" aria-label={`Muokkaa koulutuskertaa: ${x.title}`} disabled={held || act.isPending} onClick={() => { setEditingSession(x.id); setS({ title: x.title, start: helsinkiLocal(x.starts_at), end: helsinkiLocal(x.ends_at) }); }}><Pencil className="mr-1.5 h-4 w-4" aria-hidden />Muokkaa nimeä ja aikaa</Button>
          <Button size="icon" variant="outline" title={held ? 'Peru ensin toteuma, jos koulutuskertaa ei pidetty' : 'Poista koulutuskerta'} aria-label={`Poista koulutuskerta: ${x.title}`} disabled={held || act.isPending} onClick={() => { if (window.confirm('Poistetaanko koulutuskerta ja sen varaukset?')) act.mutate(() => db.from('prod_sessions').delete().eq('id', x.id)); }}><Trash2 className="h-4 w-4" /></Button>
          {!held && Date.parse(x.ends_at) < Date.now() && <Button size="sm" variant="outline" onClick={() => act.mutate(() => db.from('prod_actuals').insert({ session_id: x.id, held: true, hours: (Date.parse(x.ends_at) - Date.parse(x.starts_at)) / 3_600_000, attendees: extra.data?.participants.filter(p => !p.removed_at).length ?? 0 }))}>Kirjaa toteuma</Button>}
          {held && <ActualUndo sessionId={x.id} title={x.title} block={undoBlock} badge={false} act={act} />}</span></li>; })}</ul>
      {sessions.some(x => data.actuals.some(a => a.session_id === x.id && a.held === true)) && <p className="text-xs text-muted-foreground">{undoBlock ?? 'Kun toteuma on kirjattu, koulutuskerta on lukittu. Peru toteuma, jos haluat korjata tai poistaa koulutuskerran.'}</p>}
      {!d.archived_at && <SessionCopy deliveryId={id} deliveries={data.deliveries} sessions={data.sessions} pending={act.isPending} onAdd={async plan => { try { const seq = Math.max(0, ...sessions.map(x => x.seq)); await act.mutateAsync(() => db.from('prod_sessions').insert(plan.map((p, i) => ({ delivery_id: id, seq: seq + i + 1, ...p })))); } catch { /* The mutation shows the error. */ } }} />}
      <form className="grid gap-2 sm:grid-cols-4" onSubmit={async e => { e.preventDefault(); try { await act.mutateAsync(() => { const input = sessionInput(s.title, s.start, s.end); return editingSession ? db.from('prod_sessions').update(input).eq('id', editingSession) : db.from('prod_sessions').insert({ delivery_id: id, seq: Math.max(0, ...sessions.map(x => x.seq)) + 1, ...input }); }); setS({ title: '', start: '', end: '' }); setEditingSession(null); } catch { /* The mutation shows the error and preserves the input. */ } }}>
        <Input aria-label="Koulutuskerran nimi" placeholder="Koulutuskerran nimi" value={s.title} onChange={e => setS({ ...s, title: e.target.value })} required /><Input aria-label="Alkaa" type="datetime-local" value={s.start} onChange={e => setS({ ...s, start: e.target.value })} required /><Input aria-label="Päättyy" type="datetime-local" value={s.end} onChange={e => setS({ ...s, end: e.target.value })} required /><Button variant="secondary" disabled={act.isPending}>{editingSession ? 'Tallenna koulutuskerta' : 'Lisää koulutuskerta'}</Button>{editingSession && <Button type="button" variant="ghost" onClick={() => { setEditingSession(null); setS({ title: '', start: '', end: '' }); }}>Peruuta muokkaus</Button>}</form>
    </Section>}

    {show('tehtavat') && <><PrepTasks deliveryId={id} deliveryTitle={d.title} archived={!!d.archived_at} tasks={tasks} gaps={r.gaps} team={team} email={email} pending={act.isPending} goTab={goTab}
      onToggle={t => act.mutate(() => db.from('prod_tasks').update({ completed_at: t.completed_at ? null : new Date().toISOString() }).eq('id', t.id))}
      onState={(t, to) => { const u = stateUpdate(t, to, new Date().toISOString()); if (u) act.mutate(() => db.from('prod_tasks').update(u).eq('id', t.id)); }}
      onDue={(t, v) => act.mutate(() => db.from('prod_tasks').update({ due_at: v ? local(`${v}T12:00`) : null }).eq('id', t.id))} />

    <div id={BLOCKERS_ID} className="scroll-mt-4"><Section open title="Estävät tekijät">
      <BlockerList deliveryId={id} ownerId={d.production_owner_id} blockers={data.blockers} team={team} email={email} act={act} />
    </Section></div></>}

    {show('tiedostot') && (() => { const order = data.orders?.find(o => o.id === d.order_id); return <div className="rounded-xl border bg-card p-4 shadow-card sm:p-5"><CustomerFiles scope={{ organizationId: order?.organization_id ?? null, deliveryId: id }} deliveries={[{ id, label: d.title }]} defaultGroup="ohjelma" person={email} /></div>; })()}
    {show('laatu') && <><Section open title="Laatupoikkeamat">
      <ul className="text-sm">{data.quality.filter(x => x.delivery_id === id).map(x => <li key={x.id} className="flex items-center justify-between py-1"><span className={x.closed_at ? 'line-through text-muted-foreground' : ''}><Badge variant="outline" className="mr-2">{x.severity}</Badge>{x.description}</span>{!x.closed_at && <Button size="sm" variant="ghost" onClick={() => act.mutate(() => db.from('prod_quality_issues').update({ closed_at: new Date().toISOString(), corrective_action: 'Korjattu' }).eq('id', x.id))}>Sulje</Button>}{x.closed_at && <Button size="sm" variant="ghost" disabled={act.isPending} aria-label={`Avaa laatupoikkeama uudelleen: ${x.description}`} onClick={() => act.mutate(() => db.from('prod_quality_issues').update({ closed_at: null, corrective_action: null }).eq('id', x.id))}>Avaa uudelleen</Button>}</li>)}</ul>
      <form className="grid gap-2 sm:grid-cols-[10rem_1fr_auto]" onSubmit={e => { e.preventDefault(); act.mutate(() => db.from('prod_quality_issues').insert({ delivery_id: id, severity: q.severity, description: q.description, owner_id: d.production_owner_id })); setQ({ ...q, description: '' }); }}><Choice label="Vakavuus" value={q.severity} onChange={v => setQ({ ...q, severity: v })} options={[['matala', 'Matala'], ['keskitaso', 'Keskitaso'], ['korkea', 'Korkea']]} /><Input aria-label="Laatupoikkeama" placeholder="Kuvaus" value={q.description} onChange={e => setQ({ ...q, description: e.target.value })} required className="self-end" /><Button variant="secondary" className="self-end">Kirjaa</Button></form>
    </Section>
    </>}
    {show('osallistujat') && <><Section open title="Osallistujat – suoritus ja todistus">
      <ParticipantList deliveryId={id} participants={extra.data?.participants ?? []} act={act} completion={COMPLETION} certificate={CERT} />
    </Section>
    <Section title="Läsnäolo"><AttendancePanel deliveryId={id} sessions={sessions} /></Section></>}

    {show('laatu') && <><Section open title="Osallistujaviestien luonnokset">
      <p className="text-xs text-muted-foreground">Luonnoksen hyväksyy toinen henkilö tai pääkäyttäjä. Kehityskopiossa viestejä ei lähetetä.</p>
      <ul className="divide-y text-sm">{extra.data?.drafts.map(m => <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><strong>{m.subject}</strong> · {m.audience}<span className="block text-xs text-muted-foreground">{m.send_state === 'luonnos' ? 'Luonnos' : `Hyväksytty ${dateTime(m.approved_at)} (${email(m.approved_by)}), ei lähetetty`}</span></span>{m.send_state === 'luonnos' && <Button size="sm" variant="outline" onClick={() => act.mutate(() => db.from('prod_message_drafts').update({ approved_at: new Date().toISOString() }).eq('id', m.id))}>Hyväksy</Button>}</li>)}</ul>
      <form className="grid gap-2" onSubmit={e => { e.preventDefault(); act.mutate(() => db.from('prod_message_drafts').insert({ delivery_id: id, ...draft })); setDraft({ ...draft, subject: '', body: '' }); }}><Input aria-label="Otsikko" placeholder="Otsikko" value={draft.subject} onChange={e => setDraft({ ...draft, subject: e.target.value })} required /><textarea aria-label="Viesti" className="min-h-20 rounded-md border bg-background p-2 text-sm" value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} required /><Button variant="secondary" className="justify-self-start">Tallenna luonnos</Button></form>
    </Section>

    <Section title="Palautteet">
      <ul className="text-sm">{extra.data?.feedback.map(f => <li key={f.id}>{f.score}/5 {f.comment}</li>)}</ul>
      <form className="grid gap-2 sm:grid-cols-[8rem_1fr_auto]" onSubmit={e => { e.preventDefault(); act.mutate(() => db.from('prod_feedback').insert({ delivery_id: id, score: Number(fb.score), comment: fb.comment })); setFb({ score: '5', comment: '' }); }}><Choice label="Arvio" value={fb.score} onChange={v => setFb({ ...fb, score: v })} options={['1', '2', '3', '4', '5'].map(n => [n, n])} /><Input aria-label="Palaute" className="self-end" value={fb.comment} onChange={e => setFb({ ...fb, comment: e.target.value })} /><Button variant="secondary" className="self-end">Kirjaa</Button></form>
    </Section></>}

    {show('toteumat') && <><Section open title="Toteumat">
      <ul className="divide-y text-sm">{sessions.length === 0 && <li className="py-2 text-muted-foreground">Ei koulutuskertoja.</li>}{sessions.map(x => { const held = data.actuals.some(a => a.session_id === x.id && a.held === true); const ended = Date.parse(x.ends_at) < Date.now(); return <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><strong>{x.seq}. {x.title}</strong> · {dateTime(x.starts_at)}</span>{held ? <ActualUndo sessionId={x.id} title={x.title} block={undoBlock} act={act} /> : ended ? <Button size="sm" onClick={() => act.mutate(() => db.from('prod_actuals').insert({ session_id: x.id, held: true, hours: (Date.parse(x.ends_at) - Date.parse(x.starts_at)) / 3_600_000, attendees: extra.data?.participants.filter(p => !p.removed_at).length ?? 0 }))}>Kirjaa toteuma</Button> : <span className="text-xs text-muted-foreground">Kirjattavissa koulutuskerran päätyttyä</span>}</li>; })}</ul>
      {undoBlock && sessions.some(x => data.actuals.some(a => a.session_id === x.id && a.held === true)) && <p className="text-xs text-muted-foreground">{undoBlock}</p>}
    </Section>
    <BillingPlanPanel orderId={d.order_id} projectNumber={data.projectNumbers?.[d.order_id]} /><Section open title="Tuotannon toteumien tarkistus ja aiempi maksumerkintä">
      <p className="text-xs text-muted-foreground">Toteumien tarkistus ei määritä sopimuksen laskutuspäivää.</p>
      {!canBill && <p className="text-sm text-muted-foreground">Odottaa kaikkien koulutuskertojen päättymistä ja toteumien kirjaamista.</p>}
      {billing?.billing_ready && !canBill && <p role="alert" className="text-sm text-destructive">Aiempi toteumien valmis-merkintä ei vastaa toteumia. Tarkista koulutuskerrat ja toteumakirjaukset.</p>}
      {billing && <div className="grid items-end gap-3 sm:grid-cols-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={billing.billing_ready && canBill} disabled={act.isPending || (!billing.billing_ready && !canBill)} onChange={() => act.mutate(() => db.from('prod_billing_readiness').update({ billing_ready: !billing.billing_ready }).eq('delivery_id', id))} />Toteumat tarkistettu<span className="text-xs text-muted-foreground">(merkitään automaattisesti, kun kaikkien koulutuskertojen toteuma on kirjattu)</span></label><Choice label="Aiempi toteutuksen maksutila (käsin)" value={billing.payment_status} onChange={v => act.mutate(() => db.from('prod_billing_readiness').update({ payment_status: v }).eq('delivery_id', id))} options={PAYMENT} /></div>}
    </Section></>}
  </article>;
}

function TrainerView() {
  const act = useAct(); const { user } = useAuth();
  const q = useQuery({ queryKey: ['trainer_view'], queryFn: async () => {
    const [s, t, a] = await Promise.all([db.from('prod_trainer_sessions').select('session_id,seq,session_title,starts_at,ends_at,location,delivery_title,booking_status,company_name').order('starts_at'), db.rpc('prod_my_trainer_tasks'), db.from('prod_actuals').select('session_id,held,recorded_by')]);
    for (const r of [s, t, a]) if (r.error) throw r.error; return { sessions: s.data as any[], tasks: t.data as any[], actuals: new Map((a.data as any[]).filter(x => x.held === true).map(x => [x.session_id, x.recorded_by as string | null])) };
  } });
  if (q.isPending) return <><CompanyTrainerCapacity /><Loader2 className="h-5 w-5 animate-spin" aria-label="Ladataan" /></>;
  if (q.isError || (!q.data.sessions.length && !q.data.tasks.length)) return <><CompanyTrainerCapacity /><p>Sinulle ei ole varattuja koulutuskertoja. Jos odotit näkeväsi tietoja, ota yhteyttä tuotannon vastuuhenkilöön.</p></>;
  return <>
    <CompanyTrainerCapacity />
    <Section title="Omat koulutuskerrat" open><ul className="divide-y text-sm">{q.data.sessions.map(s => <li key={s.session_id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span className="min-w-0 break-words"><strong className="block text-keuda-blue">{s.company_name ?? 'Yrityksen nimi puuttuu'}</strong><span>{s.delivery_title} · {s.seq}. {s.session_title}</span><span className="block text-xs text-muted-foreground">{dateTime(s.starts_at)}–{dateTime(s.ends_at)}{s.location ? ` · ${s.location}` : ''}</span></span>{q.data.actuals.has(s.session_id) ? (q.data.actuals.get(s.session_id) === user?.id ? <ActualUndo sessionId={s.session_id} title={s.session_title} act={act} /> : <Badge>Toteuma kirjattu</Badge>) : Date.parse(s.ends_at) < Date.now() && <Button size="sm" variant="outline" onClick={() => act.mutate(() => db.from('prod_actuals').insert({ session_id: s.session_id, held: true, hours: (Date.parse(s.ends_at) - Date.parse(s.starts_at)) / 3_600_000, attendees: 0 }))}>Kirjaa toteuma</Button>}</li>)}</ul></Section>
    <Section title="Omat tehtävät" open><ul className="divide-y text-sm">{q.data.tasks.map(t => <li key={t.id} className="flex items-center gap-3 py-2"><input type="checkbox" className="h-4 w-4" aria-label={`Merkitse tehdyksi: ${t.title}`} checked={!!t.completed_at} onChange={() => act.mutate(() => db.from('prod_tasks').update({ completed_at: t.completed_at ? null : new Date().toISOString() }).eq('id', t.id))} /><span className="min-w-0 break-words"><strong className="block text-keuda-blue">{t.company_name ?? 'Yrityksen nimi puuttuu'}</strong>{t.title}<span className="block text-xs text-muted-foreground">{t.due_at ? dateTime(t.due_at) : 'Ei määräaikaa'}</span></span></li>)}</ul></Section>
  </>;
}
