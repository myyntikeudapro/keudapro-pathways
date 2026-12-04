import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, ChevronRight, Copy, Loader2, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { dateTime } from '@/lib/crm';
import { AGENT_STATUS_LABEL, MARKETING_AGENTS, WORKFLOW_STEPS, type AgentAction } from '@/lib/marketingAgents';
import { DRAFT_KIND_LABEL, DRAFT_STATUS_LABEL, canEditDraft, draftGaps, draftTransitions, type DraftStatus } from '@/lib/marketingDrafts';
import type { ReviewFigures } from '@/lib/marketingReview';
import { StepButton } from './StepButton';

const db = supabase as any;
type Review = { summary: string; enough_data: boolean; findings: { claim: string; evidence: string; basis: 'luku' | 'tulkinta' }[]; suggestions: { action: string; reason: string }[] };
type Check = { quote: string; reason: string };
type Content = { article_title: string; article_body: string; linkedin_post: string; checks: Check[] };
type Draft = { id: string; kind: string; service_key: string | null; topic: string; audience: string; title: string; body: string; checks: Check[]; status: DraftStatus; created_at: string; updated_at: string; published_at: string | null };
type SavedReview = { id: string; service_key: string; period_days: number; figures: ReviewFigures; result: Review; created_at: string };

/** Calls the staff-only assistant function and returns its body or a readable Finnish error. */
async function assistant<T>(body: unknown): Promise<T> {
  const { data, error } = await supabase.functions.invoke('marketing-assistant', { body });
  if (error) {
    let msg = 'Apuri ei vastannut. Mitään ei tallennettu; yritä uudelleen.';
    try { const b = await (error as { context?: Response })?.context?.json(); if (b?.error) msg = b.error; } catch { /* keep default */ }
    throw new Error(msg);
  }
  return data as T;
}
const rpcError = (m: string) => m.includes('MKT_CONFLICT') ? 'Joku muu muutti luonnosta. Päivitä sivu ja yritä uudelleen.' : m.includes('MKT_DRAFT_LOCKED') ? 'Hyväksyttyä tai julkaistua tekstiä ei voi muokata. Palauta se ensin luonnokseksi.' : m.includes('MKT_DRAFT_TRANSITION') ? 'Tilaa ei voi vaihtaa tässä järjestyksessä.' : m.includes('MKT_FORBIDDEN') ? 'Ei käyttöoikeutta.' : 'Tallennus ei onnistunut. Yritä uudelleen.';
const TONE: Record<string, string> = { kaytossa: 'bg-ws-ok text-primary-foreground hover:bg-ws-ok', tulossa: 'bg-muted text-foreground hover:bg-muted', muualla: 'bg-keuda-blue text-primary-foreground hover:bg-keuda-blue' };
const card = 'rounded-xl border bg-card p-4 shadow-card sm:p-5';
const days = (n: number) => (n === 365 ? '12 kk' : `${n} pv`);

export function MarketingAgents({ figures, figuresReady, serviceKey }: { figures: ReviewFigures; figuresReady: boolean; serviceKey: string }) {
  const [params, setParams] = useSearchParams();
  const open = (['katsaus', 'sisalto'] as const).find(a => a === params.get('apuri'));
  const setOpen = (a: AgentAction | null) => { const n = new URLSearchParams(params); a ? n.set('apuri', a) : n.delete('apuri'); setParams(n); };
  return <div className="space-y-5">
    <section aria-label="Työnkulku" className={card}>
      <h2 className="text-base font-semibold text-keuda-navy-section">Näin apurit toimivat</h2>
      <p className="mt-1 text-sm text-muted-foreground">Apuri tekee ehdotuksen, ihminen tarkistaa ja hyväksyy. Apuri ei julkaise, lähetä viestejä eikä muuta asiakastietoja tai mainosbudjetteja.</p>
      <ol className="mt-3 flex flex-wrap items-center gap-x-1 gap-y-2 text-sm">{WORKFLOW_STEPS.map((s, i) => <li key={s} className="flex items-center gap-1"><span className="flex items-center gap-2 rounded-full border bg-background px-3 py-1"><span className="flex h-5 w-5 items-center justify-center rounded-full bg-keuda-blue text-[11px] font-semibold text-primary-foreground">{i + 1}</span>{s}</span>{i < WORKFLOW_STEPS.length - 1 && <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden />}</li>)}</ol>
    </section>

    <section aria-label="Apurit"><ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{MARKETING_AGENTS.map(a => <li key={a.id} data-ui="card" className={`flex flex-col gap-2 rounded-xl border border-l-4 bg-card p-4 shadow-card ${a.status === 'kaytossa' ? 'border-l-ws-ok' : a.status === 'muualla' ? 'border-l-keuda-blue' : 'border-l-border'}`}>
      <div className="flex items-start justify-between gap-2"><h3 className="text-base font-semibold text-keuda-navy-section"><span className="mr-2 text-xs font-medium tabular-nums text-muted-foreground">{a.no}</span>{a.name}</h3><Badge className={`shrink-0 ${TONE[a.status]}`}>{AGENT_STATUS_LABEL[a.status]}</Badge></div>
      <p className="text-sm text-muted-foreground">{a.scope}</p>
      <p className="text-sm"><span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tuottaa </span>{a.produces}</p>
      {a.note && <p className="text-xs text-muted-foreground">{a.note}</p>}
      <div className="mt-auto pt-1">
        {a.action && <Button size="sm" variant={open === a.action ? 'secondary' : 'default'} aria-pressed={open === a.action} onClick={() => setOpen(a.action!)}>{a.action === 'katsaus' ? 'Tee katsaus' : 'Luo luonnos'}<ArrowRight className="ml-2 h-4 w-4" aria-hidden /></Button>}
        {a.href && <Button asChild size="sm" variant={a.status === 'kaytossa' ? 'default' : 'outline'}><Link to={a.href}>{a.hrefLabel}<ArrowRight className="ml-2 h-4 w-4" aria-hidden /></Link></Button>}
      </div>
    </li>)}</ul></section>

    {open === 'katsaus' && <ReviewPanel figures={figures} ready={figuresReady} serviceKey={serviceKey} close={() => setOpen(null)} />}
    {open === 'sisalto' && <ContentPanel close={() => setOpen(null)} />}
    {open !== 'katsaus' && <SavedReviews />}
    {open !== 'sisalto' && <DraftList />}
  </div>;
}

function PanelHead({ title, desc, close }: { title: string; desc: string; close: () => void }) {
  return <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-semibold text-keuda-navy-section">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{desc}</p></div><Button size="sm" variant="ghost" onClick={close} aria-label="Sulje apuri"><X className="h-4 w-4" /></Button></div>;
}

function ReviewBody({ r }: { r: Review }) {
  return <div className="space-y-4">
    {!r.enough_data && <p className="rounded-md border border-ws-warn/40 bg-ws-warn-light p-3 text-sm">Tietoa on liian vähän varmoihin johtopäätöksiin. Havainnot ovat suuntaa antavia.</p>}
    <p className="text-sm leading-relaxed">{r.summary}</p>
    {r.findings.length > 0 && <div><h3 className="text-sm font-semibold text-keuda-navy-section">Havainnot</h3><ul className="mt-2 divide-y rounded-lg border bg-background">{r.findings.map((f, i) => <li key={i} className="space-y-1 p-3 text-sm"><p><Badge variant="outline" className="mr-2">{f.basis === 'luku' ? 'Luku' : 'Tulkinta'}</Badge>{f.claim}</p><p className="text-xs text-muted-foreground">Perustuu: {f.evidence}</p></li>)}</ul></div>}
    {r.suggestions.length > 0 && <div><h3 className="text-sm font-semibold text-keuda-navy-section">Ehdotukset kokeiltavaksi</h3><ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">{r.suggestions.map((s, i) => <li key={i}><span className="font-medium">{s.action}</span><span className="block text-xs text-muted-foreground">Miksi: {s.reason}</span></li>)}</ol></div>}
  </div>;
}

function ReviewPanel({ figures, ready, serviceKey, close }: { figures: ReviewFigures; ready: boolean; serviceKey: string; close: () => void }) {
  const qc = useQueryClient(); const { toast } = useToast();
  const [result, setResult] = useState<{ review: Review; figures: ReviewFigures; op: string } | null>(null);
  const run = useMutation({ mutationFn: () => assistant<{ review: Review }>({ task: 'review', figures }), onSuccess: d => setResult({ review: d.review, figures, op: crypto.randomUUID() }) });
  const save = useMutation({
    mutationFn: async () => { const { error } = await db.rpc('mkt_save_review', { p_op: result!.op, p_service: serviceKey, p_days: result!.figures.days, p_figures: result!.figures, p_result: result!.review }); if (error) throw new Error(rpcError(error.message)); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['mkt_reviews'] }); setResult(null); toast({ title: 'Katsaus tallennettu' }); },
    onError: (e: Error) => toast({ title: 'Tallennus ei onnistunut', description: e.message, variant: 'destructive' }),
  });
  return <section aria-label="Analytiikka-apuri" className={`${card} space-y-4 border-l-4 border-l-ws-ok`}>
    <PanelHead title="Analytiikka-apuri: katsaus" desc="Katsaus tehdään sivun yläosassa valitusta palvelusta ja aikavälistä. Vaihda ne ylhäältä, jos haluat toisen jakson." close={close} />
    <div className="rounded-lg border bg-background p-3 text-sm">
      <h3 className="font-semibold text-keuda-navy-section">Luvut, joista katsaus tehdään · {figures.service_label} · {days(figures.days)}</h3>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-5">{([['Käynnit', figures.sessions], ['Sivunäytöt', figures.views], ['Yhteydenotot', figures.leads], ['Käsittelemättä', figures.new_leads], ['Koulutukseen', figures.won]] as const).map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-semibold tabular-nums">{v.toLocaleString('fi-FI')}</dd></div>)}</dl>
      <p className="mt-2 text-xs text-muted-foreground">Lisäksi {figures.channels.length} kanavaa, ostopolun {figures.funnel.length} vaihetta{figures.paid.available ? ' ja mainoskulut' : ''}. Apurille ei anneta kävijöiden tai asiakkaiden tietoja.</p>
      {!ready && <p role="status" className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />Lukuja haetaan…</p>}
      {ready && figures.gaps.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-ws-warn">{figures.gaps.map(g => <li key={g}>{g}</li>)}</ul>}
    </div>
    {!result && <div className="flex flex-wrap items-center gap-3"><StepButton busy={run.isPending} missing={ready ? [] : ['Luvut latautuvat vielä tai niiden haku epäonnistui – paina Päivitä ja yritä uudelleen']} onRun={() => run.mutate()}>{run.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Apuri laatii katsausta…</> : 'Tee katsaus näistä luvuista'}</StepButton>{run.isError && <p role="alert" className="text-sm text-destructive">{(run.error as Error).message}</p>}</div>}
    {result && <div className="space-y-4 rounded-lg border border-dashed p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Apurin ehdotus – ei vielä tallennettu</p>
      <ReviewBody r={result.review} />
      <div className="flex flex-wrap gap-2 border-t pt-3"><Button disabled={save.isPending} onClick={() => save.mutate()}><Check className="mr-2 h-4 w-4" />Hyväksy ja tallenna katsaus</Button><Button variant="outline" disabled={save.isPending} onClick={() => setResult(null)}>Hylkää</Button></div>
    </div>}
    <SavedReviews embedded />
  </section>;
}

function SavedReviews({ embedded }: { embedded?: boolean }) {
  const q = useQuery({ queryKey: ['mkt_reviews'], queryFn: async () => { const { data, error } = await db.from('mkt_reviews').select('id,service_key,period_days,figures,result,created_at').order('created_at', { ascending: false }).limit(10); if (error) throw error; return data as SavedReview[]; } });
  if (q.isError) return <p role="alert" className="text-sm text-destructive">Tallennettuja katsauksia ei voitu hakea.</p>;
  if (!q.data?.length) return embedded ? <p className="text-xs text-muted-foreground">Ei vielä tallennettuja katsauksia.</p> : null;
  const list = <ul className="mt-2 space-y-2">{q.data.map(r => <li key={r.id}><details className="rounded-lg border bg-background"><summary className="cursor-pointer p-3 text-sm font-medium">{dateTime(r.created_at)} · {r.figures?.service_label ?? r.service_key} · {days(r.period_days)}</summary><div className="border-t p-3"><ReviewBody r={r.result} /></div></details></li>)}</ul>;
  return embedded ? <div><h3 className="text-sm font-semibold text-keuda-navy-section">Tallennetut katsaukset</h3>{list}</div> : <section aria-label="Tallennetut katsaukset" className={card}><h2 className="text-base font-semibold text-keuda-navy-section">Tallennetut katsaukset</h2>{list}</section>;
}

function ContentPanel({ close }: { close: () => void }) {
  const qc = useQueryClient(); const { toast } = useToast();
  const catalog = useQuery({ queryKey: ['mkt_catalog'], staleTime: Infinity, queryFn: () => assistant<{ services: { id: string; title: string; category: string }[] }>({ task: 'catalog' }) });
  const [service, setService] = useState(''); const [topic, setTopic] = useState(''); const [audience, setAudience] = useState('');
  const [result, setResult] = useState<(Content & { ops: [string, string]; service: string; topic: string; audience: string }) | null>(null);
  const run = useMutation({ mutationFn: () => assistant<{ content: Content }>({ task: 'content', service_id: service, topic: topic.trim(), audience: audience.trim() }), onSuccess: d => setResult({ ...d.content, ops: [crypto.randomUUID(), crypto.randomUUID()], service, topic: topic.trim(), audience: audience.trim() }) });
  const save = useMutation({
    mutationFn: async () => {
      const r = result!; const base = { p_service: r.service, p_topic: r.topic, p_audience: r.audience, p_checks: r.checks };
      const a = await db.rpc('mkt_save_draft', { ...base, p_op: r.ops[0], p_kind: 'article', p_title: r.article_title, p_body: r.article_body }); if (a.error) throw new Error(rpcError(a.error.message));
      const l = await db.rpc('mkt_save_draft', { ...base, p_op: r.ops[1], p_kind: 'linkedin', p_title: '', p_body: r.linkedin_post }); if (l.error) throw new Error(rpcError(l.error.message));
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['mkt_drafts'] }); setResult(null); setTopic(''); toast({ title: 'Luonnokset tallennettu', description: 'Artikkeli ja LinkedIn-julkaisu ovat Luonnokset-listassa tilassa Luonnos.' }); },
    onError: (e: Error) => toast({ title: 'Tallennus ei onnistunut', description: e.message, variant: 'destructive' }),
  });
  const gaps = [...(service ? [] : [{ label: 'Valitse palvelu', focus: 'mkt-service' }]), ...(topic.trim().length >= 3 ? [] : [{ label: 'Kirjoita aihe (vähintään 3 merkkiä)', focus: 'mkt-topic' }])];
  const saveGaps = result ? [...draftGaps(result.article_title, result.article_body, 'article'), ...draftGaps('', result.linkedin_post, 'linkedin').map(g => `LinkedIn: ${g}`)] : [];
  return <section aria-label="Sisältö- ja someapuri" className={`${card} space-y-4 border-l-4 border-l-ws-ok`}>
    <PanelHead title="Sisältö- ja someapuri" desc="Sama aihe tuottaa artikkeliluonnoksen ja LinkedIn-julkaisun. Apurin lähteenä ovat vain sivuston julkiset palvelutiedot." close={close} />
    {!result && <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm"><span className="mb-1 block font-medium">Palvelu</span>
        <select id="mkt-service" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={service} onChange={e => setService(e.target.value)} disabled={catalog.isPending}><option value="">{catalog.isPending ? 'Ladataan…' : 'Valitse palvelu'}</option>{(catalog.data?.services ?? []).map(s => <option key={s.id} value={s.id}>{s.title} ({s.category})</option>)}</select>
        {catalog.isError && <span role="alert" className="mt-1 block text-xs text-destructive">Palveluluetteloa ei voitu hakea.</span>}</label>
      <label className="text-sm"><span className="mb-1 block font-medium">Kohderyhmä <span className="font-normal text-muted-foreground">(valinnainen)</span></span><Input value={audience} maxLength={200} onChange={e => setAudience(e.target.value)} placeholder="esim. hoivakotien esihenkilöt" /></label>
      <label className="text-sm sm:col-span-2"><span className="mb-1 block font-medium">Aihe</span><Input id="mkt-topic" value={topic} maxLength={200} onChange={e => setTopic(e.target.value)} placeholder="esim. Miksi koko henkilöstön kannattaa kerrata aseptiikka kerralla" /></label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2"><StepButton busy={run.isPending} missing={gaps} onRun={() => run.mutate()}>{run.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Apuri kirjoittaa luonnoksia…</> : 'Luo luonnokset'}</StepButton>{run.isError && <p role="alert" className="text-sm text-destructive">{(run.error as Error).message}</p>}</div>
    </div>}
    {result && <div className="space-y-4 rounded-lg border border-dashed p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Apurin ehdotus – ei vielä tallennettu · {result.topic}</p>
      <Checks checks={result.checks} />
      <label className="block text-sm"><span className="mb-1 block font-medium">Artikkelin otsikko</span><Input value={result.article_title} maxLength={200} onChange={e => setResult({ ...result, article_title: e.target.value })} /></label>
      <label className="block text-sm"><span className="mb-1 block font-medium">Artikkeli</span><Textarea rows={16} value={result.article_body} onChange={e => setResult({ ...result, article_body: e.target.value })} /></label>
      <label className="block text-sm"><span className="mb-1 block font-medium">LinkedIn-julkaisu <span className="font-normal text-muted-foreground">({result.linkedin_post.length} merkkiä)</span></span><Textarea rows={9} value={result.linkedin_post} onChange={e => setResult({ ...result, linkedin_post: e.target.value })} /></label>
      <div className="flex flex-wrap gap-2 border-t pt-3"><StepButton busy={save.isPending} missing={saveGaps} onRun={() => save.mutate()}><Check className="mr-2 h-4 w-4" />Tallenna luonnoksiksi</StepButton><Button variant="outline" disabled={save.isPending} onClick={() => setResult(null)}>Hylkää</Button></div>
      <p className="text-xs text-muted-foreground">Tallennus ei julkaise mitään. Luonnos etenee tarkistuksen ja hyväksynnän kautta.</p>
    </div>}
    <DraftList embedded />
  </section>;
}

function Checks({ checks }: { checks: Check[] }) {
  if (!checks?.length) return <p className="rounded-md border bg-background p-3 text-xs text-muted-foreground">Apuri ei merkinnyt tarkistettavia väitteitä. Lue teksti silti läpi ennen hyväksyntää.</p>;
  return <div className="rounded-md border border-ws-warn/40 bg-ws-warn-light p-3"><h3 className="text-sm font-semibold">Tarkista ennen hyväksyntää ({checks.length})</h3><ul className="mt-2 space-y-2 text-sm">{checks.map((c, i) => <li key={i}><span className="block italic">”{c.quote}”</span><span className="block text-xs text-muted-foreground">{c.reason}</span></li>)}</ul></div>;
}

function DraftList({ embedded }: { embedded?: boolean }) {
  const q = useQuery({ queryKey: ['mkt_drafts'], queryFn: async () => { const { data, error } = await db.from('mkt_drafts').select('id,kind,service_key,topic,audience,title,body,checks,status,created_at,updated_at,published_at').order('created_at', { ascending: false }).limit(50); if (error) throw error; return data as Draft[]; } });
  const head = <h2 className="text-base font-semibold text-keuda-navy-section">Luonnokset{q.data ? ` (${q.data.length})` : ''}</h2>;
  const body = q.isError ? <p role="alert" className="mt-2 text-sm text-destructive">Luonnoksia ei voitu hakea.</p> : !q.data?.length ? <p className="mt-2 text-sm text-muted-foreground">{q.isPending ? 'Ladataan…' : 'Ei vielä luonnoksia. Luo ensimmäinen Sisältö- tai Some-apurilla.'}</p> : <ul className="mt-3 space-y-2">{q.data.map(d => <DraftRow key={d.id} d={d} />)}</ul>;
  return embedded ? <div className="border-t pt-4">{head}{body}</div> : <section aria-label="Luonnokset" className={card}>{head}{body}</section>;
}

function DraftRow({ d }: { d: Draft }) {
  const qc = useQueryClient(); const { toast } = useToast();
  const [title, setTitle] = useState(d.title); const [body, setBody] = useState(d.body);
  const dirty = title !== d.title || body !== d.body; const editable = canEditDraft(d.status);
  const done = () => qc.invalidateQueries({ queryKey: ['mkt_drafts'] });
  const fail = (e: Error) => toast({ title: 'Tallennus ei onnistunut', description: e.message, variant: 'destructive' });
  const save = useMutation({ mutationFn: async () => { const { error } = await db.rpc('mkt_update_draft', { p_id: d.id, p_title: title, p_body: body, p_updated_at: d.updated_at }); if (error) throw new Error(rpcError(error.message)); }, onSuccess: () => { done(); toast({ title: 'Muutokset tallennettu', description: d.status === 'tarkistettu' ? 'Teksti palasi tilaan Luonnos, koska sitä muutettiin tarkistuksen jälkeen.' : undefined }); }, onError: fail });
  const move = useMutation({ mutationFn: async (to: DraftStatus) => { const { error } = await db.rpc('mkt_set_draft_status', { p_id: d.id, p_status: to, p_updated_at: d.updated_at }); if (error) throw new Error(rpcError(error.message)); }, onSuccess: done, onError: fail });
  const busy = save.isPending || move.isPending;
  const copy = async () => { try { await navigator.clipboard.writeText(d.kind === 'article' && d.title ? `${d.title}\n\n${d.body}` : d.body); toast({ title: 'Teksti kopioitu' }); } catch { toast({ title: 'Kopiointi ei onnistunut', description: 'Valitse teksti ja kopioi se käsin.', variant: 'destructive' }); } };
  return <li><details className="rounded-lg border bg-background">
    <summary className="flex cursor-pointer flex-wrap items-center gap-2 p-3 text-sm"><Badge variant="outline">{DRAFT_KIND_LABEL[d.kind] ?? d.kind}</Badge><span className="min-w-0 flex-1 break-words font-medium">{d.title || d.topic}</span><Badge className={d.status === 'julkaistu' ? TONE.kaytossa : d.status === 'hyvaksytty' ? TONE.muualla : TONE.tulossa}>{DRAFT_STATUS_LABEL[d.status]}</Badge><span className="text-xs text-muted-foreground">{dateTime(d.created_at)}</span></summary>
    <div className="space-y-3 border-t p-3">
      <p className="text-xs text-muted-foreground">Aihe: {d.topic}{d.audience ? ` · Kohderyhmä: ${d.audience}` : ''}{d.published_at ? ` · Merkitty julkaistuksi ${dateTime(d.published_at)}` : ''}</p>
      {d.status !== 'julkaistu' && <Checks checks={d.checks} />}
      {d.kind === 'article' && <label className="block text-sm"><span className="mb-1 block font-medium">Otsikko</span><Input value={title} maxLength={200} readOnly={!editable} onChange={e => setTitle(e.target.value)} /></label>}
      <label className="block text-sm"><span className="mb-1 block font-medium">Teksti</span><Textarea rows={d.kind === 'article' ? 14 : 8} value={body} readOnly={!editable} onChange={e => setBody(e.target.value)} /></label>
      {!editable && d.status === 'hyvaksytty' && <p className="text-xs text-muted-foreground">Hyväksytty teksti on lukittu. Palauta se luonnokseksi, jos sitä pitää muuttaa.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {editable && dirty && <StepButton size="sm" busy={busy} missing={draftGaps(title, body, d.kind)} onRun={() => save.mutate()}>Tallenna muutokset</StepButton>}
        {!dirty && draftTransitions(d.status).map(t => <Button key={t.to} size="sm" variant={t.back ? 'outline' : 'default'} disabled={busy} onClick={() => move.mutate(t.to)}>{t.label}</Button>)}
        {dirty && draftTransitions(d.status).length > 0 && <span className="text-xs text-muted-foreground">Tallenna muutokset ennen tilan vaihtoa.</span>}
        <Button size="sm" variant="ghost" onClick={copy}><Copy className="mr-1.5 h-4 w-4" />Kopioi teksti</Button>
      </div>
      {d.status === 'hyvaksytty' && <p className="text-xs text-muted-foreground">Merkitse julkaistuksi vasta, kun olet itse julkaissut tekstin. Työtila ei julkaise sitä.</p>}
    </div>
  </details></li>;
}
