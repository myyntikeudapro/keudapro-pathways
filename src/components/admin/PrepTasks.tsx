import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { WorkspacePerson } from '@/components/admin/WorkspacePerson';
import { FLOW_REFOCUS } from '@/hooks/useFlowTaskFocus';
import { useSearchParams } from 'react-router-dom';
import { prepTasks, taskColumns, taskState, TASK_STATES, type TaskState } from '@/lib/prepTasks';
import type { StartGap, Task } from '@/lib/productionCenter';
import type { CardTab } from '@/lib/productionBoard';
import { AddTaskButton, TaskMenu } from './TaskTools';

type Member = { id: string; email: string };
const day = (iso: string) => new Date(iso).toLocaleDateString('fi-FI', { timeZone: 'Europe/Helsinki' });
const inputDay = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Helsinki' });

/** Where an open start condition is fixed. Navigation only. */
export const gapTab = (g: StartGap): CardTab => g.kind === 'schedule' || g.kind === 'trainer' ? 'aikataulu' : 'tehtavat';
export const gapAction = (g: StartGap) => g.kind === 'schedule' ? 'Lisää koulutuskerrat' : g.kind === 'trainer' ? 'Varaa kouluttaja' : g.kind === 'blocker' ? 'Avaa estävät tekijät' : 'Avaa tehtävä';
export const BLOCKERS_ID = 'estavat-tekijat';

/** Preparation tasks of one training: start conditions first, one marked as the next thing to do. */
export function PrepTasks({ tasks, gaps, team, email, pending, onToggle, onDue, onState, goTab, deliveryId, deliveryTitle, archived = false }: {
  deliveryId: string; deliveryTitle: string; archived?: boolean; tasks: Task[]; gaps: StartGap[]; team: Member[]; email: (id: string | null) => string; pending: boolean;
  onToggle: (t: Task) => void; onDue: (t: Task, date: string | null) => void; onState: (t: Task, to: TaskState) => void; goTab: (t: CardTab) => void;
}) {
  const p = prepTasks(tasks, new Date());
  const [editing, setEditing] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const kanban = params.get('tehtavanakyma') === 'kanban';
  const setView = (k: boolean) => { const n = new URLSearchParams(params); k ? n.set('tehtavanakyma', 'kanban') : n.delete('tehtavanakyma'); setParams(n, { replace: true }); };
  const [over, setOver] = useState<TaskState | null>(null);
  const nextRef = useRef<HTMLLIElement>(null);
  const nextId = p.next?.id;
  useEffect(() => {
    const show = () => nextRef.current?.scrollIntoView?.({ block: 'center' });
    show();
    window.addEventListener(FLOW_REFOCUS, show);
    return () => window.removeEventListener(FLOW_REFOCUS, show);
  }, [nextId]);
  const elsewhere = gaps.filter(g => g.kind !== 'task');
  const fix = (g: StartGap) => g.kind === 'blocker'
    ? (() => { const el = document.getElementById(BLOCKERS_ID); el?.querySelector('details')?.setAttribute('open', ''); el?.scrollIntoView?.({ block: 'start' }); })()
    : goTab(gapTab(g));

  const row = (t: Task) => {
    const late = p.late.has(t.id); const next = t.id === nextId; const manual = !!t.due_manual && !t.manual;
    return <li key={t.id} ref={next ? nextRef : undefined} className={`rounded-lg border border-l-4 bg-background p-3 ${next ? 'border-l-keuda-blue bg-ws-tint' : late ? 'border-l-destructive' : 'border-l-border'}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          {next && <p className="mb-0.5 text-xs font-semibold text-keuda-blue">Seuraavaksi</p>}
          <p className="break-words font-medium text-keuda-navy-section">{t.title}{t.manual && <Badge variant="outline" className="ml-2">Lisätty käsin</Badge>}{taskState(t) === 'kaynnissa' && <Badge variant="outline" className="ml-2 border-keuda-blue text-keuda-blue">Käynnissä</Badge>}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {t.owner_id ? <WorkspacePerson person={team.find(m => m.id === t.owner_id)} name={email(t.owner_id)} size="xs" /> : <span className="font-medium text-destructive">Vastuuhenkilö puuttuu</span>}
            <span aria-hidden>·</span>
            <span className={late ? 'font-semibold text-destructive' : ''}>{t.due_at ? `${late ? 'Myöhässä – määräaika' : 'Määräaika'} ${day(t.due_at)}${manual ? ' (asetettu käsin)' : ''}` : 'Määräaika lasketaan, kun koulutuskerrat on aikataulutettu'}</span>
            <Button size="sm" variant="link" className="h-auto p-0 text-xs" aria-expanded={editing === t.id} onClick={() => setEditing(editing === t.id ? null : t.id)}>Muuta määräaikaa</Button>
          </p>
          {editing === t.id && <div className="mt-2 flex flex-wrap items-center gap-2">
            <input key={t.due_at ?? 'none'} type="date" aria-label={`Määräaika: ${t.title}`} className="h-8 w-40 rounded-md border border-input bg-background px-2 text-xs" defaultValue={t.due_at ? inputDay(t.due_at) : ''}
              onChange={e => { const v = e.target.value; if (!v || v === (t.due_at ? inputDay(t.due_at) : '')) return; onDue(t, v); setEditing(null); }} />
            {manual && <Button size="sm" variant="ghost" disabled={pending} onClick={() => { onDue(t, null); setEditing(null); }}>Palauta automaattinen</Button>}
          </div>}
        </div>
        <div className="flex shrink-0 items-center gap-1 self-start"><Button size="sm" variant={next ? 'default' : 'outline'} disabled={pending} aria-label={`Merkitse tehdyksi: ${t.title}`} onClick={() => onToggle(t)}><CheckCircle2 className="mr-1.5 h-4 w-4" />Merkitse tehdyksi</Button><TaskMenu task={t} team={team} archived={archived} /></div>
      </div>
    </li>;
  };
  const group = (title: string, hint: string, rows: Task[]) => rows.length > 0 && <div>
    <h4 className="text-sm font-semibold text-keuda-navy-section">{title} <span className="font-normal text-muted-foreground">({rows.length})</span></h4>
    <p className="mb-2 text-xs text-muted-foreground">{hint}</p>
    <ul className="space-y-2">{rows.map(row)}</ul>
  </div>;
  const cols = taskColumns(tasks, new Date());
  const card = (t: Task, state: TaskState, i: number) => {
    const late = p.late.has(t.id); const idx = TASK_STATES.findIndex(s => s[0] === state);
    const prev = TASK_STATES[idx - 1]; const nextCol = TASK_STATES[idx + 1];
    return <li key={t.id} draggable={!pending} onDragStart={e => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; }}
      className={`cursor-grab rounded-lg border border-l-4 bg-background p-3 text-sm shadow-sm active:cursor-grabbing ${state === 'valmis' ? 'border-l-ws-ok' : late ? 'border-l-destructive' : t.blocks_start ? 'border-l-ws-warn' : 'border-l-border'}`}>
      <div className="flex items-start justify-between gap-1"><p className={`break-words font-medium ${state === 'valmis' ? 'text-muted-foreground line-through' : 'text-keuda-navy-section'}`}>{t.title}</p>{state !== 'valmis' && <TaskMenu task={t} team={team} archived={archived} />}</div>
      {t.skip_reason && <p className="mt-1 break-words text-xs text-muted-foreground">Ei tarvita: {t.skip_reason}</p>}
      {t.blocks_start && <Badge variant="outline" className="mt-1">Aloituksen edellytys</Badge>}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        {t.owner_id ? <WorkspacePerson person={team.find(m => m.id === t.owner_id)} name={email(t.owner_id)} size="xs" /> : <span className="font-medium text-destructive">Vastuuhenkilö puuttuu</span>}
        <span className={late ? 'font-semibold text-destructive' : ''}>{state === 'valmis' ? `${t.skip_reason ? 'Merkitty' : 'Tehty'} ${day(t.completed_at!)}` : t.due_at ? `${late ? 'Myöhässä · ' : ''}${day(t.due_at)}` : 'Ei määräaikaa vielä'}</span></p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {prev && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" disabled={pending} aria-label={`Siirrä sarakkeeseen ${prev[1]}: ${t.title}`} onClick={() => onState(t, prev[0])}><ArrowLeft className="mr-1 h-3.5 w-3.5" />{prev[1]}</Button>}
        {nextCol && <Button size="sm" variant={i === 0 && state !== 'valmis' ? 'default' : 'outline'} className="ml-auto h-7 px-2 text-xs" disabled={pending} aria-label={`Siirrä sarakkeeseen ${nextCol[1]}: ${t.title}`} onClick={() => onState(t, nextCol[0])}>{nextCol[1]}<ArrowRight className="ml-1 h-3.5 w-3.5" /></Button>}
      </div>
    </li>;
  };
  const board = <div className="grid gap-3 md:grid-cols-3">{TASK_STATES.map(([state, label]) => <div key={state} role="group" aria-label={`${label} (${cols[state].length})`}
    onDragOver={e => { e.preventDefault(); setOver(state); }} onDragLeave={() => setOver(o => o === state ? null : o)}
    onDrop={e => { e.preventDefault(); setOver(null); const t = tasks.find(x => x.id === e.dataTransfer.getData('text/plain')); if (t && taskState(t) !== state) onState(t, state); }}
    className={`rounded-lg border bg-ws-tint/60 ${over === state ? 'ring-2 ring-keuda-blue' : ''}`}>
    <h4 className="flex items-center justify-between rounded-t-lg bg-keuda-blue px-3 py-2 text-sm font-semibold text-white">{label}<span className="rounded-full bg-white/20 px-2 text-xs tabular-nums">{cols[state].length}</span></h4>
    {cols[state].length ? <ul className="space-y-2 p-2">{cols[state].map((t, i) => card(t, state, i))}</ul> : <p className="p-3 text-xs text-muted-foreground">{state === 'aloittamatta' ? 'Ei aloittamattomia tehtäviä.' : state === 'kaynnissa' ? 'Siirrä tähän tehtävä, jonka aloitat.' : 'Ei vielä valmiita tehtäviä.'}</p>}
  </div>)}</div>;
  const pct = p.blockingTotal ? Math.round(100 * p.blockingDone / p.blockingTotal) : 100;

  return <section aria-label="Valmistelutehtävät" className="space-y-5 rounded-xl border bg-card p-4 shadow-card sm:p-5">
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div><h3 className="text-base font-semibold text-keuda-navy-section">Valmistelutehtävät</h3>
        <p className="text-sm text-muted-foreground">{!tasks.length ? 'Tällä koulutuksella ei ole vielä tehtäviä. Lisää ensimmäinen.' : p.next ? 'Tee ensin aloituksen edellytykset. Seuraava tehtävä on korostettu.' : 'Kaikki tehtävät on tehty.'}</p></div>
      {p.blockingTotal > 0 && <div className="w-full sm:w-56"><div className="flex justify-between text-xs"><span>Aloituksen edellytykset</span><span className="tabular-nums">{p.blockingDone}/{p.blockingTotal} tehty</span></div>
        <div className="mt-1 h-2 rounded bg-muted" role="meter" aria-label="Aloituksen edellytykset tehty" aria-valuemin={0} aria-valuemax={p.blockingTotal} aria-valuenow={p.blockingDone}><div className={`h-2 rounded ${pct === 100 ? 'bg-ws-ok' : 'bg-keuda-blue'}`} style={{ width: `${pct}%` }} /></div></div>}
    </div>
    {elsewhere.length > 0 && <div className="rounded-lg border border-l-4 border-l-ws-warn bg-ws-warn-light p-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-ws-warn"><AlertTriangle className="h-4 w-4" />Aloitus vaatii lisäksi</p>
      <ul className="mt-2 space-y-1.5 text-sm">{elsewhere.map(g => <li key={g.kind} className="flex flex-wrap items-center justify-between gap-2"><span>{g.label}</span><Button size="sm" variant="outline" onClick={() => fix(g)}>{gapAction(g)}<ArrowRight className="ml-1.5 h-3.5 w-3.5" /></Button></li>)}</ul>
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-2">
    {tasks.length > 0 ? <div className="inline-flex rounded-md border p-0.5" role="group" aria-label="Tehtävien näkymä"><Button size="sm" variant={kanban ? 'ghost' : 'secondary'} aria-pressed={!kanban} onClick={() => setView(false)}>Lista</Button><Button size="sm" variant={kanban ? 'secondary' : 'ghost'} aria-pressed={kanban} onClick={() => setView(true)}>Kanban</Button></div> : <span />}
    {!archived && <AddTaskButton variant="default" deliveries={[{ id: deliveryId, title: deliveryTitle }]} deliveryId={deliveryId} team={team} />}
    </div>
    {kanban ? board : <>
    {group('Tehtävä ennen aloitusta', 'Koulutus ei ole aloitusvalmis ennen kuin nämä on tehty.', p.blocking)}
    {group('Muut tehtävät', 'Eivät estä aloitusta, mutta kuuluvat toteutukseen.', p.other)}
    {p.done.length > 0 && <details className="rounded-lg border bg-background">
      <summary className="cursor-pointer p-3 text-sm font-semibold text-keuda-navy-section">Tehdyt <span className="font-normal text-muted-foreground">({p.done.length})</span></summary>
      <ul className="divide-y border-t text-sm">{p.done.map(t => <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
        <span className="min-w-0 break-words"><CheckCircle2 className="mr-1.5 inline h-4 w-4 text-ws-ok" /><span className="text-muted-foreground line-through">{t.title}</span>{t.blocks_start && <Badge variant="outline" className="ml-2">Aloituksen edellytys</Badge>}<span className="block break-words text-xs text-muted-foreground">{t.skip_reason ? `Ei tarvita ${day(t.completed_at!)}: ${t.skip_reason}` : `Tehty ${day(t.completed_at!)}`}</span></span>
        <Button size="sm" variant="ghost" disabled={pending} aria-label={`Palauta tekemättömäksi: ${t.title}`} onClick={() => onToggle(t)}>Palauta tekemättömäksi</Button></li>)}</ul>
    </details>}
    </>}
  </section>;
}
