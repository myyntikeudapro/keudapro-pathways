import { Link } from 'react-router-dom';
import { ArrowUpRight, Ban, RotateCcw, SkipForward } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Choice } from './CrmWorkspace';
import { ProjectConflictNotice } from './ProjectConflictNotice';
import type { WorkLead } from '@/lib/projectImport';
import { cleanText } from '@/lib/customerImport';
import { FIELD_LABELS, PATH_LABELS, UNVERIFIED_SOURCE, fieldText, projectErrorText,
  type DiffState, type EnrichEdit, type EnrichPreviewRow, type EnrichRowStatus, type ImportPath, type ProjectEdit, type ProjectPreviewRow, type ProjectRowStatus } from '@/lib/projectImport';

const STATUS: Record<ProjectRowStatus, string> = { valmis: 'Valmis hyväksyttäväksi', tarkista: 'Valitse: sama vai eri työ', estetty: 'Ei voi tuoda – korjaa tai ohita', pohja: 'Projektipohja – ei tuoda', ei_tuoda: 'Kirjattu: ei tuoda', ohitettu: 'Ohitettu', tuotu: 'Jo tuotu' };
const ESTATUS: Record<EnrichRowStatus, string> = { valmis: 'Valmis hyväksyttäväksi', estetty: 'Pysäytetty', ei_muutoksia: 'Ei täydennettävää', ohitettu: 'Ohitettu', tuotu: 'Jo täydennetty' };
const DIFF: Record<DiffState, string> = { tayttyy: 'Täyttyy', muuttuu: 'Muuttuu', sama: 'Sama arvo', suojattu: 'Käsin vahvistettu – suojattu', tyhja: 'Tiedostossa tyhjä', virhe: 'Ei voitu tulkita' };
const frame = (ready: boolean, quiet: boolean) => `rounded-lg border bg-card p-4 ${ready ? 'border-l-4 border-l-primary' : quiet ? 'opacity-75' : 'border-l-4 border-l-destructive/60'}`;
const NONE = 'none';

export function ProjectRowItem({ p, candidates, selected, busy, onToggle, onEdit, onSkip, onTemplate, leadLabel, managerName }: { p: ProjectPreviewRow; candidates: WorkLead[]; selected: boolean; busy: boolean; onToggle: (on: boolean) => void; onEdit: (patch: ProjectEdit) => void; onSkip: () => void; onTemplate: () => void; leadLabel: (id: string) => string; managerName: string | null }) {
  const open = !['tuotu', 'ohitettu', 'ei_tuoda'].includes(p.status);
  return <li data-testid={`project-row-${p.rowNo}`} className={frame(p.status === 'valmis', !open)}>
    <div className="flex items-start gap-3">
      <Checkbox className="mt-1" aria-label={`Valitse rivi ${p.rowNo}: ${p.name || 'nimetön'}`} disabled={p.status !== 'valmis'} checked={selected && p.status === 'valmis'} onCheckedChange={v => onToggle(v === true)} />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="min-w-0 break-words font-semibold">{p.name || 'Nimi puuttuu'} <span className="text-xs font-normal text-muted-foreground">rivi {p.rowNo}</span></p>
          <Badge variant={p.status === 'valmis' ? 'secondary' : p.status === 'estetty' || p.status === 'tarkista' ? 'destructive' : 'outline'} className="whitespace-normal">{STATUS[p.status]}</Badge>
        </div>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-xs text-muted-foreground">Severa-projektinumero</dt><dd className="break-all font-medium">{p.projectNo || '–'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Asiakas (Severa-asiakasnumero {p.customerNo || '–'})</dt><dd className="break-words">{p.unit ? <>{p.org?.name ?? 'Asiakas'}{p.unit.name !== p.org?.name && <> · yksikkö {p.unit.name}</>}{p.org?.business_id && <span className="text-muted-foreground"> · {p.org.business_id}</span>}</> : p.path === 'history' || p.path === 'active_or_future' ? 'Ei löytynyt numerolla' : 'Ei asiakasta'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Projektipäällikkö Severassa</dt><dd className="break-words">{cleanText(p.raw.project_manager) || '–'}{managerName && <span className="text-muted-foreground"> · Työtilassa {managerName}</span>}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Asiakas Severassa</dt><dd className="break-words">{cleanText(p.raw.customer_name) || '–'}</dd></div>
        </dl>
        <p className="rounded-md bg-muted px-3 py-2 text-xs"><strong>{UNVERIFIED_SOURCE}:</strong> Deadline {cleanText(p.raw.deadline) || '–'} · Kehitys {cleanText(p.raw.development) || '–'}</p>
        <ProjectConflictNotice no={p.projectNo} candidates={candidates} label={leadLabel} />
        {open && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Choice label="Tuontipolku" value={p.path} onChange={v => onEdit({ path: v as ImportPath })} options={Object.entries(PATH_LABELS)} />
          {p.sameWork.length > 0 && <Choice label="Sama työ Työtilassa?" value={p.leadId ?? (p.status === 'tarkista' ? NONE : 'eri')} onChange={v => v !== NONE && onEdit({ lead: v })} options={[[NONE, 'Valitse…'], ...p.sameWork.map(l => [l.id, `Sama työ: liitä projektiin ${leadLabel(l.id)}`] as [string, string]), ['eri', 'Eri työ – ei liitetä']]} />}
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><Checkbox checked={p.containsPersonName} onCheckedChange={v => onEdit({ containsPersonName: v === true })} />Sisältää henkilön nimen</label>
        </div>}
        {p.notes.length > 0 && <ul className="list-inside list-disc space-y-0.5 text-xs text-muted-foreground">{p.notes.map(n => <li key={n}>{n}</li>)}</ul>}
        {p.error && <p role="alert" className="text-sm text-destructive">Tuonti ei onnistunut: {projectErrorText(p.error)}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          {p.status === 'tuotu' ? p.importedOrgId && <Button asChild size="sm" variant="outline"><Link to={`/admin/asiakkaat/${encodeURIComponent(p.importedOrgId)}?osio=severa`}>Avaa asiakaskortti<ArrowUpRight className="ml-2 h-4 w-4" /></Link></Button>
            : !open ? <Button size="sm" variant="outline" onClick={() => onEdit({ reopened: true })}><RotateCcw className="mr-2 h-4 w-4" />Palauta käsittelyyn</Button>
            : <>{p.status === 'pohja' && <Button size="sm" variant="secondary" disabled={busy} onClick={onTemplate}><Ban className="mr-2 h-4 w-4" />Kirjaa: ei tuoda</Button>}<Button size="sm" variant="ghost" disabled={busy} onClick={onSkip}><SkipForward className="mr-2 h-4 w-4" />Ohita</Button></>}
        </div>
      </div>
    </div>
  </li>;
}

export function EnrichRowItem({ p, selected, busy, onToggle, onEdit, onSkip }: { p: EnrichPreviewRow; selected: boolean; busy: boolean; onToggle: (on: boolean) => void; onEdit: (patch: EnrichEdit) => void; onSkip: () => void }) {
  const open = !['tuotu', 'ohitettu'].includes(p.status);
  const title = p.project?.name ?? 'Tuntematon projekti';
  return <li data-testid={`enrich-row-${p.rowNo}`} className={frame(p.status === 'valmis', !open || p.status === 'ei_muutoksia')}>
    <div className="flex items-start gap-3">
      <Checkbox className="mt-1" aria-label={`Valitse rivi ${p.rowNo}: ${title}`} disabled={p.status !== 'valmis'} checked={selected && p.status === 'valmis'} onCheckedChange={v => onToggle(v === true)} />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="min-w-0 break-words font-semibold">Severa {p.projectNo || '–'} · {title} <span className="text-xs font-normal text-muted-foreground">rivi {p.rowNo}</span></p>
          <Badge variant={p.status === 'valmis' ? 'secondary' : p.status === 'estetty' ? 'destructive' : 'outline'} className="whitespace-normal">{ESTATUS[p.status]}</Badge>
        </div>
        <ul className="divide-y text-sm">{p.diffs.filter(d => d.state !== 'tyhja').map(d => <li key={d.field} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
          <span className="w-44 shrink-0 text-xs text-muted-foreground">{FIELD_LABELS[d.field]}</span>
          <span className="min-w-0 break-words">{fieldText(d.field, d.current)} <span aria-hidden="true">→</span><span className="sr-only"> muuttuu arvoksi </span> <strong>{d.state === 'virhe' ? d.next : fieldText(d.field, d.next)}</strong></span>
          <Badge variant={d.state === 'virhe' || d.state === 'suojattu' ? 'destructive' : 'outline'} className="whitespace-normal">{DIFF[d.state]}</Badge>
          {d.state === 'suojattu' && open && <label className="flex items-center gap-2 text-sm"><Checkbox checked={p.overwrite.includes(d.field)} onCheckedChange={v => onEdit({ overwrite: v === true ? [...p.overwrite, d.field] : p.overwrite.filter(f => f !== d.field) })} />Korvaa käsin vahvistettu {FIELD_LABELS[d.field].toLocaleLowerCase('fi')}</label>}
        </li>)}</ul>
        {p.notes.length > 0 && <ul className="list-inside list-disc space-y-0.5 text-xs text-muted-foreground">{p.notes.map(n => <li key={n}>{n}</li>)}</ul>}
        {p.error && <p role="alert" className="text-sm text-destructive">Täydennys ei onnistunut: {projectErrorText(p.error)}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          {p.status === 'ohitettu' ? <Button size="sm" variant="outline" onClick={() => onEdit({ reopened: true })}><RotateCcw className="mr-2 h-4 w-4" />Palauta käsittelyyn</Button>
            : p.status === 'tuotu' ? p.project?.organization_id && <Button asChild size="sm" variant="outline"><Link to={`/admin/asiakkaat/${encodeURIComponent(p.project.organization_id)}?osio=severa`}>Avaa asiakaskortti<ArrowUpRight className="ml-2 h-4 w-4" /></Link></Button>
            : <Button size="sm" variant="ghost" disabled={busy} onClick={onSkip}><SkipForward className="mr-2 h-4 w-4" />Ohita</Button>}
        </div>
      </div>
    </div>
  </li>;
}
