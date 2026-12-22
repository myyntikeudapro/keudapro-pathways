import { useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { readAll } from '@/lib/crm';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, Check, Copy, Loader2, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Choice } from './CrmWorkspace';
import { ListExport } from './ListExport';
import { leadHref, shortDate, type CustomerData, type CustomerRecord } from '@/lib/customerRegister';
import { CATEGORIES, FINDING_EXPORT_HEADERS, SECTIONS, TASK_EXPORT_HEADERS, accountManagerReport, cardHref, isStoredRejection, customerFindings, findingExportRows, historyStart, ownerSummary, ownsCustomer, proposalHref, situationPicture, taskExportRows, taskLead, type Category, type Finding, type Proposal, type SectionKey } from '@/lib/accountManager';

type Person = (id: string | null) => string;
const box = 'rounded-xl border bg-card shadow-card';
const tint = 'rounded-lg border border-l-4 border-l-keuda-blue bg-ws-tint';
const STORE = 'asiakkuusjohtaja-hylatyt';
const DISMISSED = ['am_dismissed_proposals'];

/**
 * Rejected rule-based proposals are remembered per staff member in crm_dismissed_proposals (key and customer only).
 * AI proposals are never stored: their keys stay in this browser session. With orgId the count and restore cover that customer only.
 */
function useRejected(orgId?: string) {
  const qc = useQueryClient();
  const [session, setSession] = useState<string[]>(() => { try { const v = JSON.parse(sessionStorage.getItem(STORE) ?? '[]'); return Array.isArray(v) ? v.filter(k => typeof k === 'string') : []; } catch { return []; } });
  const saveSession = (next: string[]) => { setSession(next); try { sessionStorage.setItem(STORE, JSON.stringify(next)); } catch { /* session storage unavailable: hidden until reload */ } };
  const { data: saved = [] } = useQuery({ queryKey: DISMISSED, queryFn: async () => {
    const { data: { user } } = await supabase.auth.getUser(); if (!user) return [];
    return readAll<{ proposal_key: string; organization_id: string }>((f, t) => supabase.from('crm_dismissed_proposals').select('proposal_key, organization_id').eq('user_id', user.id).order('proposal_key').range(f, t));
  } });
  const mine = (k: string) => !orgId || k.startsWith(`ai:${orgId}:`);
  const savedHere = saved.filter(d => !orgId || d.organization_id === orgId);
  const reject = async (key: string, organizationId: string) => {
    if (!isStoredRejection(key)) return saveSession([...new Set([...session, key])]);
    const previous = qc.getQueryData<typeof saved>(DISMISSED) ?? [];
    qc.setQueryData(DISMISSED, [...previous.filter(d => d.proposal_key !== key), { proposal_key: key, organization_id: organizationId }]);
    const { error } = await supabase.from('crm_dismissed_proposals').upsert({ proposal_key: key, organization_id: organizationId }, { onConflict: 'user_id,proposal_key', ignoreDuplicates: true });
    if (error) { qc.setQueryData(DISMISSED, previous); toast.error('Hylkäystä ei voitu tallentaa. Ehdotus jäi näkyviin; yritä uudelleen.'); }
  };
  const restore = async () => {
    saveSession(session.filter(k => !mine(k)));
    if (!savedHere.length) return;
    const { data: { user } } = await supabase.auth.getUser(); if (!user) return;
    const q = supabase.from('crm_dismissed_proposals').delete().eq('user_id', user.id);
    const { error } = await (orgId ? q.eq('organization_id', orgId) : q);
    if (error) toast.error('Hylättyjä ehdotuksia ei voitu palauttaa. Yritä uudelleen.');
    await qc.invalidateQueries({ queryKey: DISMISSED });
  };
  return { has: (k: string) => session.includes(k) || saved.some(d => d.proposal_key === k), count: savedHere.length + session.filter(mine).length, reject: (k: string, organizationId: string) => void reject(k, organizationId), restore: () => void restore() };
}
type Rejected = ReturnType<typeof useRejected>;

function Source({ source, date, uncertainty }: { source: string; date: string | null; uncertainty?: string | null }) {
  return <p className="mt-1 break-words text-xs text-muted-foreground"><span className="font-medium">Lähde:</span> {source}{date ? ` · ${shortDate(date)}` : ' · ajankohta ei tiedossa'}{uncertainty && <><br /><span className="font-medium text-ws-warn">Epävarmuus:</span> {uncertainty}</>}</p>;
}
/** Accept only opens the existing form, prefilled; reject hides the row. Neither writes anything. */
function ProposalButtons({ proposal, orgId, onReject, card = true }: { proposal: Proposal; orgId: string; onReject: () => void; card?: boolean }) {
  return <div className="flex shrink-0 flex-wrap gap-2">
    <Button asChild size="sm" className="h-auto whitespace-normal py-1.5 text-left"><Link to={proposalHref(proposal, orgId)}>{proposal.kind === 'link' ? <>{proposal.label}<ArrowUpRight className="ml-1.5 h-4 w-4 shrink-0" aria-hidden /></> : <><Check className="mr-1.5 h-4 w-4 shrink-0" aria-hidden />Hyväksy: {proposal.label}</>}</Link></Button>
    <Button size="sm" variant="outline" onClick={onReject}><X className="mr-1.5 h-4 w-4" aria-hidden />Hylkää</Button>
    {card && <Button asChild size="sm" variant="ghost"><Link to={cardHref(orgId)}>Asiakaskortti<ArrowUpRight className="ml-1.5 h-4 w-4" aria-hidden /></Link></Button>}
  </div>;
}
function FindingRow({ f, rejected, showCustomer, more = 0 }: { f: Finding; rejected: Rejected; showCustomer: boolean; more?: number }) {
  return <li className="flex flex-col gap-3 p-4 lg:flex-row lg:items-start lg:justify-between">
    <div className="min-w-0">
      {showCustomer && <div className="break-words text-sm"><Link to={f.href} className="font-semibold text-primary underline-offset-4 hover:underline">{f.orgName}</Link> <Badge variant="outline" className="ml-1 align-middle font-normal">{CATEGORIES[f.category]}</Badge></div>}
      <p className={`break-words text-sm ${showCustomer ? 'mt-1' : 'font-medium'}`}>{f.statement}</p>
      <Source source={f.source} date={f.sourceDate} uncertainty={f.uncertainty} />
      <p className="mt-1 break-words text-xs"><span className="font-medium">Ehdotus:</span> {f.reason}</p>
      {more > 0 && <p className="mt-2 text-xs"><Link to={f.href} className="font-medium text-primary underline underline-offset-4">+ {more} muuta samanlaista havaintoa asiakaskortilla</Link></p>}
    </div>
    <ProposalButtons proposal={f.proposal} orgId={f.orgId} onReject={() => rejected.reject(f.key, f.orgId)} card={showCustomer} />
  </li>;
}

/** Asiakkaat → Asiakkuusjohtaja. A reading view: rows only navigate, and every list exports what it shows. */
export function AccountManagerView({ records, data, person, me }: { records: CustomerRecord[]; data: CustomerData; person: Person; me: string }) {
  const [params, setParams] = useSearchParams();
  const owner = params.get('amvastuu') ?? 'all'; const category = params.get('amluokka') ?? 'all';
  const set = (key: string, value: string) => setParams(prev => { const n = new URLSearchParams(prev); if (value && value !== 'all') n.set(key, value); else n.delete(key); return n; }, { replace: true });
  const report = useMemo(() => accountManagerReport(records, data), [records, data]);
  const rejected = useRejected(); const [all, setAll] = useState<Record<string, boolean>>({});
  const owners = [...new Set(records.map(r => r.organization.owner_id).filter((id): id is string => Boolean(id)))];
  const ownerLabel = owner === 'all' ? 'Kaikki vastuuhenkilöt' : owner === 'none' ? 'Ei määritelty' : person(owner);
  const summary = ownerSummary(records, report, owner);
  const shown = report.findings.filter(f => ownsCustomer(owner, f.ownerId) && (category === 'all' || f.category === category) && !rejected.has(f.key));
  const tasks = report.tasks.filter(t => ownsCustomer(owner, t.accountOwnerId));
  const scope = `Asiakkuusvastaava: ${ownerLabel}${category === 'all' ? '' : ` · Luokka: ${CATEGORIES[category as Category] ?? category}`}.`;
  const summaryRows = (): unknown[][] => [['Asiakkaita', summary.customers], ['Asiakkaita, joilla avointa työtä', summary.active], ['Avoimia tehtäviä', summary.openTasks], ['Myöhässä olevia tehtäviä', summary.overdueTasks], ['Avoimia tarjouksia', summary.openOffers], ...(Object.keys(CATEGORIES) as Category[]).map(c => [`Havainnot: ${CATEGORIES[c]}`, summary.byCategory[c]])];
  const section = (key: SectionKey, extra?: ReactNode) => {
    const rows = shown.filter(f => (SECTIONS[key].categories as readonly Category[]).includes(f.category));
    // One customer never floods a section: three rows per customer and category, the rest behind a link to the card. The export still holds every row.
    const per = new Map<string, number>(); const id = (f: Finding) => `${f.orgId}:${f.category}`;
    const visible = rows.filter(f => { const n = (per.get(id(f)) ?? 0) + 1; per.set(id(f), n); return n <= 3; });
    const more = (f: Finding, i: number) => (per.get(id(f)) ?? 0) > 3 && visible.map(id).lastIndexOf(id(f)) === i ? (per.get(id(f)) ?? 0) - 3 : 0;
    const list = all[key] ? visible : visible.slice(0, 15);
    if (category !== 'all' && !(SECTIONS[key].categories as readonly Category[]).includes(category as Category)) return null;
    return <section key={key} aria-label={SECTIONS[key].title} className={box}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3"><h3 className="text-base font-semibold text-keuda-navy-section">{SECTIONS[key].title} <span className="text-xs font-normal text-muted-foreground">{rows.length} kpl</span></h3>{rows.length > 0 && <ListExport title={SECTIONS[key].title} headers={FINDING_EXPORT_HEADERS} criteria={`${scope} ${rows.length} riviä.`} rows={() => findingExportRows(rows, person)} />}</div>
      {extra}
      {rows.length ? <ul className="divide-y">{list.map(f => <FindingRow key={f.key} f={f} rejected={rejected} showCustomer more={more(f, visible.indexOf(f))} />)}</ul> : <p className="p-4 text-sm text-muted-foreground">Ei havaintoja tällä rajauksella.</p>}
      {visible.length > 15 && <div className="border-t p-3 text-center"><Button variant="ghost" size="sm" onClick={() => setAll({ ...all, [key]: !all[key] })}>{all[key] ? 'Näytä vähemmän' : `Näytä kaikki (${visible.length})`}</Button></div>}
    </section>;
  };
  return <div className="space-y-5">
    <div className={`${tint} p-4`}><h2 className="text-xl text-keuda-navy-section">Asiakkuusjohtaja</h2><p className="mt-1 text-sm text-muted-foreground">Sääntöihin perustuva katsaus nykyisistä asiakas-, myynti-, tilaus- ja tehtävätiedoista. Avustaja vain lukee ja ehdottaa: Hyväksy avaa nykyisen lomakkeen esitäytettynä, ja tallennat itse. Mitään ei lähetetä asiakkaalle.</p>
      <p className="mt-2 text-xs text-muted-foreground">{report.historyStart ? `Yhteydenpitoa on kirjattu työtilaan ${shortDate(report.historyStart)} alkaen; sitä vanhempaa (Severan aikaista) yhteydenpitoa ei ole tuotu, joten sen puuttumisesta ei päätellä mitään.` : 'Työtilaan ei ole vielä kirjattu yhteydenpitoa, joten yhteydenpidon taukoja ei arvioida.'}</p></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><Choice label="Asiakkuusvastaava" value={owner} onChange={v => set('amvastuu', v)} options={[['all', 'Kaikki vastuuhenkilöt'], ...(owners.includes(me) ? [[me, `${person(me)} (minä)`] as [string, string]] : []), ...owners.filter(id => id !== me).map(id => [id, person(id)] as [string, string]), ['none', 'Ei määritelty']]} /><Choice label="Havainnon luokka" value={category} onChange={v => set('amluokka', v)} options={[['all', 'Kaikki luokat'], ...Object.entries(CATEGORIES)]} />
      {rejected.count > 0 && <div className="flex items-end"><Button variant="outline" onClick={rejected.restore}>Palauta hylätyt ehdotukset ({rejected.count})</Button></div>}</div>
    <section aria-label="Vastuuhenkilön yhteenveto" className={box}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3"><h3 className="text-base font-semibold text-keuda-navy-section">Yhteenveto: {ownerLabel}</h3><ListExport title={`Asiakkuusjohtajan yhteenveto ${ownerLabel}`} headers={['Tunnusluku', 'Määrä']} criteria={scope} rows={summaryRows} /></div>
      <dl className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-5">{([['Asiakkaita', summary.customers], ['Avointa työtä', summary.active], ['Avoimia tehtäviä', summary.openTasks], ['Tehtäviä myöhässä', summary.overdueTasks], ['Avoimia tarjouksia', summary.openOffers]] as const).map(([label, value]) => <div key={label} className="rounded-lg border bg-background p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className={`mt-1 text-2xl font-semibold tabular-nums ${label === 'Tehtäviä myöhässä' && value > 0 ? 'text-destructive' : ''}`}>{value.toLocaleString('fi-FI')}</dd></div>)}</dl>
      <ul aria-label="Havainnot luokittain" className="flex flex-wrap gap-2 border-t p-4">{(Object.keys(CATEGORIES) as Category[]).map(c => <li key={c}><Button size="sm" variant={category === c ? 'default' : 'outline'} aria-pressed={category === c} onClick={() => set('amluokka', category === c ? 'all' : c)}>{CATEGORIES[c]} ({summary.byCategory[c]})</Button></li>)}</ul>
      <div className="border-t p-4"><AiQuestion title="Kysy omasta salkusta" hint="Vastaus perustuu vain yllä näkyviin lukuihin. Yksittäisen asiakkaan kysymykset tehdään asiakaskortilla." body={question => ({ mode: 'question', question, portfolio: { owner_label: ownerLabel.slice(0, 120), customers: summary.customers, active: summary.active, open_tasks: summary.openTasks, overdue_tasks: summary.overdueTasks, open_offers: summary.openOffers, findings: summary.byCategory } })} /></div>
    </section>
    {section('huomio')}
    {category === 'all' && <section aria-label="Avoimet asiakkuustehtävät" className={box}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3"><h3 className="text-base font-semibold text-keuda-navy-section">Avoimet asiakkuustehtävät <span className="text-xs font-normal text-muted-foreground">{tasks.length} kpl</span></h3>{tasks.length > 0 && <ListExport title="Avoimet asiakkuustehtävät" headers={TASK_EXPORT_HEADERS} criteria={`Asiakkuusvastaava: ${ownerLabel}. ${tasks.length} riviä.`} rows={() => taskExportRows(tasks, person)} />}</div>
      {tasks.length ? <ul className="divide-y">{(all.tasks ? tasks : tasks.slice(0, 15)).map(t => <li key={t.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="break-words text-sm font-medium">{t.title}</p><p className="break-words text-xs text-muted-foreground"><Link to={cardHref(t.orgId)} className="font-medium text-primary underline-offset-4 hover:underline">{t.orgName}</Link> · {t.project} · {person(t.ownerId)} · määräaika {shortDate(t.dueAt)}{t.overdue && <span className="font-semibold text-destructive"> · myöhässä</span>}</p></div><div className="flex shrink-0 flex-wrap gap-2"><Button asChild size="sm" variant="outline"><Link to={`${leadHref(t.leadId)}&paluuKortti=${encodeURIComponent(cardHref(t.orgId))}`}>Avaa tehtävä<ArrowUpRight className="ml-1.5 h-4 w-4" aria-hidden /></Link></Button><Button asChild size="sm" variant="ghost"><Link to={cardHref(t.orgId)}>Asiakaskortti<ArrowUpRight className="ml-1.5 h-4 w-4" aria-hidden /></Link></Button></div></li>)}</ul> : <p className="p-4 text-sm text-muted-foreground">Ei avoimia asiakkuustehtäviä. Tehtävä lisätään asiakkaan myyntityölle: avaa asiakaskortti ja valitse Kirjaa tehtävä tai yhteydenpito.</p>}
      {tasks.length > 15 && <div className="border-t p-3 text-center"><Button variant="ghost" size="sm" onClick={() => setAll({ ...all, tasks: !all.tasks })}>{all.tasks ? 'Näytä vähemmän' : `Näytä kaikki (${tasks.length})`}</Button></div>}
    </section>}
    {section('sopimukset')}
    {section('tiedot', report.gaps.length > 0 && owner === 'all' ? <div className="border-b bg-ws-tint p-4"><div className="flex flex-wrap items-start justify-between gap-2"><p className="min-w-0 flex-1 text-sm">Asiakkaat, joilla ei ole myyntityötä eikä tilausta, näytetään yhtenä ryhmänä. Alla rivi riviltä vain ne, joilla on avointa työtä tai tilaus.</p><ListExport title="Rekisterin puutteet ryhminä" headers={['Puute', 'Asiakkaita']} criteria="Asiakkaat ilman myyntityötä ja tilausta." rows={() => report.gaps.map(g => [g.label, g.count])} /></div><ul className="mt-3 flex flex-wrap gap-2">{report.gaps.map(g => <li key={g.gap}><Button asChild size="sm" variant="outline" className="h-auto whitespace-normal py-1.5 text-left"><Link to={g.href}>{g.label}: {g.count.toLocaleString('fi-FI')} asiakasta<ArrowUpRight className="ml-1.5 h-4 w-4 shrink-0" aria-hidden /></Link></Button></li>)}<li><Button asChild size="sm" variant="ghost"><Link to="/admin/asiakkaat?jono=laatu">Kaksoiskappaleet ja muu tiedonlaatu<ArrowUpRight className="ml-1.5 h-4 w-4" aria-hidden /></Link></Button></li></ul></div> : undefined)}
    {section('jatkomyynti')}
  </div>;
}

type AiSource = { id: string; label: string; date: string | null };
type AiProposal = { summary: { text: string; sources: AiSource[]; uncertain: boolean }; findings: { text: string; source: AiSource; uncertain: boolean }[]; followup_topics: { topic: string; reason: string; source: AiSource; uncertain: boolean }[]; next_contact: { action: string; reason: string; message_draft: string; source: AiSource; uncertain: boolean } | null; missing_data: string[] };
type AiAnswer = { text: string; sources: AiSource[]; uncertain: boolean; missing_data: string[] };
/** Calls the staff-only assistant; the reply is a proposal and is never stored. */
async function assistant<T>(body: unknown): Promise<T> {
  const { data, error } = await supabase.functions.invoke('account-manager', { body });
  if (error) { let msg = 'Avustaja ei vastannut. Mitään ei tallennettu; yritä uudelleen.'; try { const b = await (error as { context?: Response })?.context?.json(); if (b?.error) msg = b.error; } catch { /* keep default */ } throw new Error(msg); }
  return data as T;
}
const AiMark = ({ children }: { children: ReactNode }) => <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Sparkles className="h-3.5 w-3.5" aria-hidden />{children}</p>;
const aiSource = (s: AiSource, uncertain: boolean) => <Source source={s.label} date={s.date} uncertainty={uncertain ? 'Tekoälyn päätelmä; tarkista lähteestä ennen kuin toimit.' : null} />;

function AiQuestion({ title, hint, body }: { title: string; hint: string; body: (question: string) => unknown }) {
  const [q, setQ] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [answer, setAnswer] = useState<AiAnswer | null>(null);
  const ask = async () => { if (q.trim().length < 3 || busy) return; setBusy(true); setError(''); setAnswer(null);
    try { setAnswer((await assistant<{ answer: AiAnswer }>(body(q.trim().slice(0, 500)))).answer); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  return <form className="space-y-2" onSubmit={e => { e.preventDefault(); void ask(); }}>
    <label className="block text-sm font-medium" htmlFor={`am-q-${title}`}>{title}</label>
    <p className="text-xs text-muted-foreground">{hint}</p>
    <div className="flex flex-col gap-2 sm:flex-row"><Textarea id={`am-q-${title}`} rows={2} maxLength={500} value={q} onChange={e => setQ(e.target.value)} placeholder="Esim. mihin kannattaa tarttua ensin?" className="min-h-0" /><Button type="submit" variant="secondary" className="shrink-0 self-start" disabled={busy || q.trim().length < 3}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}{busy ? 'Haetaan vastausta…' : 'Kysy tekoälyltä'}</Button></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {answer && <div role="status" className={`${tint} space-y-1 p-3`}><AiMark>Tekoälyn vastaus – ei tallennettu</AiMark><p className="whitespace-pre-wrap break-words text-sm">{answer.text}</p>{answer.sources.map(s => <div key={s.id}>{aiSource(s, answer.uncertain)}</div>)}{answer.missing_data.length > 0 && <p className="break-words text-xs text-muted-foreground"><span className="font-medium">Työtilasta puuttuu:</span> {answer.missing_data.join(' · ')}</p>}</div>}
  </form>;
}

/** Compact Asiakkuusjohtaja section of the customer card: the rule-based picture works without AI; the AI part is a marked proposal. */
export function AccountManagerCard({ record: r, data, person }: { record: CustomerRecord; data: CustomerData; person: Person }) {
  const rejected = useRejected(r.organization.id);
  const frameworks = data.frameworks ?? [];
  const lines = situationPicture(r, frameworks, person);
  const findings = customerFindings(r, frameworks, historyStart(data)).filter(f => !rejected.has(f.key));
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [ai, setAi] = useState<AiProposal | null>(null); const [draft, setDraft] = useState<string | null>(null);
  const orgId = r.organization.id; const lead = taskLead(r);
  const sent = findings.slice(0, 12).map(f => ({ key: f.key, statement: f.statement.slice(0, 400), source: f.source.slice(0, 200), date: f.sourceDate }));
  const run = async () => { if (busy) return; setBusy(true); setError('');
    try { setAi((await assistant<{ proposal: AiProposal }>({ mode: 'customer', organization_id: orgId, findings: sent })).proposal); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };
  // A task always sits on a sales case; without an open one the proposal opens the existing "Lisää myyntityö" form instead.
  const contactProposal = (action: string): Proposal => lead ? { kind: 'task', label: 'Luo tehtävä', leadId: lead.id, title: action, ownerId: lead.owner_id ?? r.organization.owner_id, dueInDays: 3 } : { kind: 'card', label: 'Lisää myyntityö', fix: 'work', title: action };
  const aiKey = (kind: string, text: string) => `ai:${orgId}:${kind}:${text.slice(0, 80)}`;
  return <section aria-labelledby="am-card" className={`${box} border-l-4 border-l-keuda-blue`}>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-ws-tint px-4 py-3"><h3 id="am-card" className="text-base font-semibold text-keuda-navy-section">Asiakkuusjohtaja</h3><div className="flex flex-wrap gap-2"><ListExport title={`Asiakkuusjohtajan tilannekuva ${r.organization.name}`} headers={['Asia', 'Tilanne', 'Lähde', 'Ajankohta', 'Epävarmuus']} criteria={`Asiakas ${r.organization.name}: ${lines.length} riviä.`} rows={() => lines.map(l => [l.label, l.text, l.source, l.date ? shortDate(l.date) : '', l.uncertainty ?? ''])} /><Button asChild size="sm" variant="ghost"><Link to="/admin/asiakkaat?jono=asiakkuusjohtaja">Kaikki asiakkuudet<ArrowUpRight className="ml-1.5 h-4 w-4" aria-hidden /></Link></Button></div></div>
    <div className="space-y-4 p-4">
      <div><h4 className="text-sm font-semibold">Tilannekuva</h4><p className="text-xs text-muted-foreground">Työtilan tiedoista säännöillä koottu. Puuttuva tieto ei tarkoita, ettei asiaa ole tapahtunut.</p>
        <dl className="mt-2 grid gap-x-6 gap-y-3 sm:grid-cols-2">{lines.map((l, i) => <div key={`${l.label}-${i}`} className="min-w-0 border-b pb-2"><dt className="text-xs text-muted-foreground">{l.label}</dt><dd className="break-words text-sm font-medium">{l.text}</dd><Source source={l.source} date={l.date} uncertainty={l.uncertainty} /></div>)}</dl></div>
      <div><div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-semibold">Ehdotetut seuraavat toimet ({findings.length})</h4>{rejected.count > 0 && <Button variant="ghost" size="sm" onClick={rejected.restore}>Palauta hylätyt ({rejected.count})</Button>}</div>
        {findings.length ? <ul className="mt-1 divide-y rounded-lg border">{findings.map(f => <FindingRow key={f.key} f={f} rejected={rejected} showCustomer={false} />)}</ul> : <p className="mt-1 text-sm text-muted-foreground">Säännöt eivät löytäneet tältä asiakkaalta hoidettavaa.</p>}</div>
      <div className="space-y-3 border-t pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><h4 className="text-sm font-semibold">Tekoälyn tiivistelmä ja ehdotukset</h4><p className="text-xs text-muted-foreground">Tekoäly lukee tämän asiakkaan myynti-, tilaus-, koulutus- ja tehtävätiedot. Henkilökohtaisia valmennustapauksia tai osallistujatietoja ei lueta. Vastausta ei tallenneta.</p></div><Button variant="secondary" size="sm" disabled={busy} onClick={() => void run()}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}{busy ? 'Laaditaan ehdotusta…' : ai ? 'Laadi uudelleen' : 'Pyydä tekoälyn ehdotus'}</Button></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {ai && <div role="status" aria-label="Tekoälyn ehdotus" className={`${tint} space-y-4 p-3`}>
          <div><AiMark>Tekoälyn ehdotus – ei tallennettu, tarkista ennen kuin toimit</AiMark><p className="mt-1 whitespace-pre-wrap break-words text-sm">{ai.summary.text}</p>{ai.summary.sources.map(s => <div key={s.id}>{aiSource(s, ai.summary.uncertain)}</div>)}</div>
          {ai.findings.length > 0 && <div><h5 className="text-sm font-semibold">Havaintojen selitys</h5><ul className="mt-1 space-y-2">{ai.findings.map((f, i) => <li key={i}><p className="break-words text-sm">{f.text}</p>{aiSource(f.source, f.uncertain)}</li>)}</ul></div>}
          {ai.followup_topics.filter(t => !rejected.has(aiKey('aihe', t.topic))).length > 0 && <div><h5 className="text-sm font-semibold">Mahdolliset jatkokoulutusaiheet</h5><ul className="mt-1 divide-y">{ai.followup_topics.filter(t => !rejected.has(aiKey('aihe', t.topic))).map((t, i) => <li key={i} className="flex flex-col gap-2 py-2 lg:flex-row lg:items-start lg:justify-between"><div className="min-w-0"><p className="break-words text-sm font-medium">{t.topic}</p><p className="break-words text-xs">{t.reason}</p>{aiSource(t.source, true)}</div><ProposalButtons card={false} orgId={orgId} proposal={{ kind: 'card', label: 'Lisää myyntityö', fix: 'work', title: t.topic.replace(/^Mahdollinen( jatkokoulutusaihe)?:?\s*/i, '') }} onReject={() => rejected.reject(aiKey('aihe', t.topic), orgId)} /></li>)}</ul></div>}
          {ai.next_contact && !rejected.has(aiKey('yhteys', ai.next_contact.action)) && <div><h5 className="text-sm font-semibold">Ehdotus seuraavasta yhteydenotosta</h5><div className="mt-1 flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between"><div className="min-w-0"><p className="break-words text-sm font-medium">{ai.next_contact.action}</p><p className="break-words text-xs">{ai.next_contact.reason}</p>{aiSource(ai.next_contact.source, ai.next_contact.uncertain)}</div><div className="flex shrink-0 flex-wrap gap-2"><ProposalButtons card={false} orgId={orgId} proposal={contactProposal(ai.next_contact.action)} onReject={() => rejected.reject(aiKey('yhteys', ai.next_contact!.action), orgId)} />{ai.next_contact.message_draft && <Button size="sm" variant="outline" onClick={() => setDraft(ai.next_contact!.message_draft)}>Näytä viestiluonnos</Button>}</div></div></div>}
          {ai.missing_data.length > 0 && <p className="break-words text-xs text-muted-foreground"><span className="font-medium">Työtilasta puuttuu:</span> {ai.missing_data.join(' · ')}</p>}
        </div>}
        <AiQuestion title="Kysy tästä asiakkaasta" hint="Vastaus perustuu vain tämän asiakkaan työtilaan tallennettuihin tietoihin." body={question => ({ mode: 'question', question, organization_id: orgId, findings: sent })} />
      </div>
    </div>
    <Dialog open={draft !== null} onOpenChange={o => { if (!o) setDraft(null); }}><DialogContent className="ws-dialog ws-area-sales sm:max-w-xl">
      <DialogHeader><DialogTitle>Viestiluonnos</DialogTitle><DialogDescription>Tekoälyn luonnos kopioitavaksi omaan sähköpostiisi. Työtila ei lähetä viestiä asiakkaalle. Tarkista sisältö ja täydennä nimet ennen käyttöä.</DialogDescription></DialogHeader>
      <Textarea aria-label="Viestiluonnos" rows={12} value={draft ?? ''} onChange={e => setDraft(e.target.value)} />
      <DialogFooter><Button variant="outline" onClick={() => setDraft(null)}>Sulje</Button><Button onClick={() => { void navigator.clipboard.writeText(draft ?? '').then(() => toast.success('Viestiluonnos kopioitu. Viestiä ei lähetetty.'), () => toast.error('Kopiointi ei onnistunut. Valitse teksti ja kopioi se käsin.')); }}><Copy className="mr-2 h-4 w-4" />Kopioi teksti</Button></DialogFooter>
    </DialogContent></Dialog>
  </section>;
}
