import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, FileUp, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Choice } from './CrmWorkspace';
import { ListExport } from './ListExport';
import { EnrichRowItem, ProjectRowItem } from './ProjectImportRows';
import { ProjectConflictNotice } from './ProjectConflictNotice';
import { projectConflictCandidates, REVIEW_PROJECT_PAIRS } from '@/lib/projectConflicts';
import { customerProjectLabel, type CustomerData } from '@/lib/customerRegister';
import { loadImportStaff } from '@/lib/customerImport';
import { GROUP_LABELS, PROJECT_CHUNK, applyProjectDecisions, buildEnrichPreview, buildProjectPreview, findProjectBatch, groupCounts, loadProjectBatchRows, projectErrorText, projectSummary, readProjectFile, stageProjectBatch, toEnrichDecision, toProjectDecision,
  type BatchKind, type EnrichEdit, type Group, type ProjectDecision, type ProjectEdit, type ProjectFileRow, type StoredProjectRow } from '@/lib/projectImport';

const PAGE = 50;
const KIND: Record<BatchKind, string> = { projects: 'Projektien tuonti', project_enrichment: 'Tietojen täydennys tuoduille projekteille' };
const ENRICH_FILTERS: [string, string][] = [['valmis', 'Valmiit'], ['estetty', 'Pysäytetyt'], ['ei_muutoksia', 'Ei täydennettävää'], ['tuotu', 'Jo täydennetty']];
const n = (count: number, one: string, many: string) => count === 1 ? `1 ${one}` : `${count} ${many}`;

/** Admin-only import of Severa projects into the customer history register, and later enrichment of the imported projects.
 *  Preview first; every row is approved, changed or skipped by a person. Creates no sales work, offers, orders, deliveries, billing or messages. */
export function ProjectImport({ data, onSaved }: { data: CustomerData; onSaved: () => void }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<null | { fileName: string; hash: string; rows: ProjectFileRow[]; kinds: BatchKind[] }>(null);
  const [kind, setKind] = useState<BatchKind>('projects');
  const [fileError, setFileError] = useState(''); const [reading, setReading] = useState(false);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [stored, setStored] = useState<Record<number, StoredProjectRow>>({});
  const [edits, setEdits] = useState<Record<number, ProjectEdit>>({}); const [eedits, setEedits] = useState<Record<number, EnrichEdit>>({});
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState('kaikki'); const [limit, setLimit] = useState(PAGE);
  const [confirm, setConfirm] = useState(false); const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | { created: number; updated: number; errors: number; already: number }>(null);
  const staff = useQuery({ queryKey: ['customer_import_staff'], queryFn: loadImportStaff });
  const ctx = useMemo(() => ({ units: data.units ?? [], orgs: data.organizations, leads: data.leads, projects: data.legacyProjects ?? [], staff: staff.data ?? [] }), [data, staff.data]);
  const isProjects = kind === 'projects';
  const projects = useMemo(() => file && isProjects ? buildProjectPreview(file.rows, ctx, edits, stored) : [], [file, isProjects, ctx, edits, stored]);
  const enrich = useMemo(() => file && !isProjects ? buildEnrichPreview(file.rows, ctx, eedits, stored) : [], [file, isProjects, ctx, eedits, stored]);
  const all: { rowNo: number; status: string }[] = isProjects ? projects : enrich;
  const counts = groupCounts(projects);
  const shownProjects = projects.filter(p => filter === 'kaikki' || p.groups.includes(filter as Group));
  const shownEnrich = enrich.filter(p => filter === 'kaikki' || p.status === filter);
  const shown: { rowNo: number; status: string }[] = isProjects ? shownProjects : shownEnrich;
  const chosenProjects = projects.filter(p => selected.has(p.rowNo) && p.status === 'valmis');
  const chosenEnrich = enrich.filter(p => selected.has(p.rowNo) && p.status === 'valmis');
  const chosen = isProjects ? chosenProjects.length : chosenEnrich.length;
  const sum = projectSummary(chosenProjects);
  const templates = projects.filter(p => p.status === 'pohja');
  const overwrites = chosenEnrich.reduce((s, p) => s + p.overwrite.length, 0);
  const summary = isProjects
    ? `Syntyy ${n(sum.rows, 'Severa-projekti', 'Severa-projektia')}: asiakasprojekteja ${sum.customer}, avoimia koulutuksia ${sum.open}, sisäisiä ${sum.internal}. Työtilan projektiin liitetään ${sum.linked}. Henkilön nimi merkitty ${sum.personNames} projektille.`
    : `Täydennetään ${n(chosenEnrich.length, 'projektin', 'projektin')} tiedot, yhteensä ${n(chosenEnrich.reduce((s, p) => s + p.fields.length, 0), 'kenttä', 'kenttää')}. Käsin vahvistettuja arvoja korvataan ${overwrites}.`;
  const leadLabel = (id: string) => customerProjectLabel({ leads: data.leads, offers: data.offers }, id);
  const conflictSources = [...(data.legacyProjects ?? []), ...Object.keys(REVIEW_PROJECT_PAIRS).filter(no => !data.legacyProjects?.some(p => p.source_project_no === no)).map(no => ({ source_project_no: no, organization_id: null, lead_id: null, name: 'Tuonti odottaa saman työn tarkistusta' }))];
  const conflicts = conflictSources.map(p => ({ p, candidates: projectConflictCandidates(p, data.leads) })).filter(x => x.candidates.length).sort((a, b) => Number(!!REVIEW_PROJECT_PAIRS[b.p.source_project_no]) - Number(!!REVIEW_PROJECT_PAIRS[a.p.source_project_no]) || b.p.source_project_no.localeCompare(a.p.source_project_no, 'fi', { numeric: true }));
  const staffName = (id: string | null) => { const s = (staff.data ?? []).find(x => x.user_id === id); return s ? s.display_name?.trim() || s.email : null; };
  const reset = (k: BatchKind) => { setKind(k); setFilter('kaikki'); setLimit(PAGE); setSelected(new Set()); };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setReading(true); setFileError(''); setDone(null);
    try {
      const r = await readProjectFile(f);
      if (r.error) { setFile(null); setFileError(r.error); return; }
      const existing = await findProjectBatch(r.hash);
      if (existing && existing.batch_kind === 'customers') { setFile(null); setFileError('Tämä tiedosto on jo käytetty asiakastuontiin. Samaa tiedostoa ei voi käyttää projektien tuontiin.'); return; }
      setStored(existing ? await loadProjectBatchRows(existing.id) : {}); setBatchId(existing?.id ?? null);
      setEdits({}); setEedits({}); reset(existing ? existing.batch_kind as BatchKind : r.kinds[0]);
      setFile({ fileName: r.fileName, hash: r.hash, rows: r.rows, kinds: existing ? [existing.batch_kind as BatchKind] : r.kinds });
    } catch { setFile(null); setFileError('Tiedostoa ei voitu lukea. Tarkista, että se on Excel- tai CSV-tiedosto.'); }
    finally { setReading(false); if (input.current) input.current.value = ''; }
  };
  const send = async (decisions: ProjectDecision[]) => {
    let id = batchId;
    if (!id) {
      if (!file) throw new Error('IMPORT_FILE_INVALID');
      const rows = isProjects ? projects.map(p => ({ row_no: p.rowNo, raw: p.raw, proposal: { kind, status: p.status, path: p.path, groups: p.groups, unit_id: p.unit?.id ?? null, organization_id: p.org?.id ?? null, contains_person_name: p.containsPersonName } }))
        : enrich.map(p => ({ row_no: p.rowNo, raw: p.raw, proposal: { kind, status: p.status, values: p.values, project_id: p.project?.id ?? null } }));
      id = await stageProjectBatch(file.fileName, file.hash, kind, rows); setBatchId(id); void qc.invalidateQueries({ queryKey: ['customer_import_batches'] });
    }
    const res = await applyProjectDecisions(id, decisions);
    setStored(p => ({ ...p, ...Object.fromEntries(res.results.map(r => [r.row_no, r])) }));
    return res;
  };
  const quick = async (decisions: ProjectDecision[], ok: string) => {
    setBusy(true);
    try { await send(decisions); const nos = new Set(decisions.map(d => d.row_no)); setSelected(s => new Set([...s].filter(x => !nos.has(x)))); const closed = Object.fromEntries([...nos].map(x => [x, { reopened: false }])); setEdits(e => ({ ...e, ...Object.fromEntries([...nos].map(x => [x, { ...e[x], reopened: false }])) })); setEedits(e => ({ ...e, ...closed })); toast.success(ok); }
    catch (e) { toast.error(projectErrorText(e)); } finally { setBusy(false); }
  };
  const approve = async () => {
    const decisions = (isProjects ? chosenProjects.map(toProjectDecision) : chosenEnrich.map(toEnrichDecision)).filter((d): d is ProjectDecision => !!d);
    if (!decisions.length) return;
    setBusy(true);
    try {
      const res = await send(decisions);
      const errors = res.results.filter(r => r.outcome === 'virhe').length;
      setDone({ created: res.created_projects, updated: res.updated_projects, errors, already: res.results.filter(r => r.outcome === 'jo_tuotu').length }); setSelected(new Set()); setConfirm(false); onSaved();
      if (errors) toast.error(`${errors} riviä ei voitu tallentaa. Syy näkyy rivillä.`); else toast.success(isProjects ? `Tuotu ${n(res.created_projects, 'Severa-projekti', 'Severa-projektia')}.` : `Täydennetty ${n(res.updated_projects, 'projekti', 'projektia')}.`);
    } catch (e) { toast.error(projectErrorText(e)); setConfirm(false); } finally { setBusy(false); }
  };
  const toggle = (rowNo: number, on: boolean) => setSelected(s => { const x = new Set(s); if (on) x.add(rowNo); else x.delete(rowNo); return x; });
  const byStatus = (s: string[]) => all.filter(p => s.includes(p.status)).length;
  const tab = (id: string, label: string, count: number) => <Button key={id} size="sm" variant={filter === id ? 'default' : 'outline'} aria-pressed={filter === id} disabled={!count && filter !== id} onClick={() => { setFilter(id); setLimit(PAGE); }}>{label} ({count})</Button>;

  return <section className="space-y-6">
    <div className="space-y-2"><h2 className="text-xl text-keuda-navy-section">Severa-projektien tuonti</h2>
      <p className="max-w-3xl text-sm text-muted-foreground">Projektit tallentuvat asiakkaan Severa-historiaksi omalla, lukitulla Severa-projektinumerollaan. Asiakas löytyy vain Severa-asiakasnumerolla, ei nimellä. Tila, päivät, sopimusarvo ja laskutus jäävät vahvistamatta, kunnes ne täydennetään. Myyntitöitä, tarjouksia, tilauksia, toteutuksia, laskutuseriä tai viestejä ei luoda, eikä Työtilan projektinumeroita käytetä.</p></div>
    {conflicts.length > 0 && <details className="rounded-lg border bg-card p-4"><summary className="cursor-pointer font-semibold text-destructive">Mahdolliset päällekkäisyydet ({conflicts.length}) – tarkista Severa ja Työtila</summary><p className="my-3 text-sm text-muted-foreground">Mukana ovat tuontikartoituksen avoimet ristiriidat sekä saman asiakkaan projektit. Sama asiakas ei tarkoita samaa työtä. Merkinnät näkyvät myös jo tuoduille projekteille, ilman tiedoston valintaa.</p><ul className="space-y-3">{conflicts.map(({ p, candidates }) => <li key={p.source_project_no} data-testid={`conflict-project-${p.source_project_no}`}><p className="mb-1 break-words font-medium">Severa {p.source_project_no} · {p.name}</p><ProjectConflictNotice no={p.source_project_no} candidates={candidates} label={leadLabel} /></li>)}</ul></details>}
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4">
      <input ref={input} type="file" accept=".xlsx,.csv,.txt" className="sr-only" aria-label="Severan projektitiedosto (Excel tai CSV)" onChange={e => void pick(e.target.files?.[0])} />
      <Button variant="secondary" className="font-semibold" disabled={reading} onClick={() => input.current?.click()}>{reading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileUp className="mr-2 h-4 w-4" />}{file ? 'Valitse toinen tiedosto' : 'Valitse tiedosto'}</Button>
      {file ? <p className="min-w-0 break-all text-sm"><strong>{file.fileName}</strong> · {file.rows.length} riviä · {KIND[kind]}{batchId && ' · tämä tiedosto on avattu aiemmin, aiemmat päätökset näkyvät riveillä'}</p> : <p className="text-sm text-muted-foreground">Excel (.xlsx) tai CSV. Tuontiin: Projektinumero, Projektin nimi, Asiakas, Asiakasnumero, Projektipäällikkö, Deadline, Kehitys. Täydennykseen: Projektinumero sekä Tila, Alkupäivä, Päättymispäivä, Sopimusarvo tai Laskutuksen tila.</p>}
      {file && file.kinds.length > 1 && !batchId && <div className="w-full sm:w-72"><Choice label="Tiedoston käyttö" value={kind} onChange={v => reset(v as BatchKind)} options={file.kinds.map(k => [k, KIND[k]] as [string, string])} /></div>}
    </div>
    {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
    {file && <>
      <dl aria-label="Esikatselun yhteenveto" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{([['Rivejä', all.length], ['Valmiina', byStatus(['valmis'])], ['Vaatii päätöksen', byStatus(['tarkista', 'pohja'])], [isProjects ? 'Ei voi tuoda' : 'Pysäytetty tai ei täydennettävää', byStatus(['estetty', 'ei_muutoksia'])], [isProjects ? 'Jo tuotu tai käsitelty' : 'Jo täydennetty tai ohitettu', byStatus(['tuotu', 'ohitettu', 'ei_tuoda'])]] as const).map(([l, v]) => <div key={l} className="rounded-lg border bg-card p-3"><dt className="text-xs text-muted-foreground">{l}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{v}</dd></div>)}</dl>
      {done && <p role="status" className="rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">Viimeisin erä: {isProjects ? `${n(done.created, 'Severa-projekti', 'Severa-projektia')} tallennettu` : `${n(done.updated, 'projekti', 'projektia')} täydennetty`}{done.already ? `, ${done.already} riviä oli jo käsitelty` : ''}{done.errors ? `, ${done.errors} riviä jäi virheeseen` : ''}. Myyntitöitä, tarjouksia, tilauksia tai laskutuseriä ei luotu.</p>}
      <nav aria-label="Esikatselun ryhmät" className="flex flex-wrap gap-2">{tab('kaikki', 'Kaikki rivit', all.length)}{isProjects ? (Object.keys(GROUP_LABELS) as Group[]).map(g => tab(g, GROUP_LABELS[g], counts[g])) : ENRICH_FILTERS.map(([id, l]) => tab(id, l, byStatus([id])))}</nav>
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-lg border bg-background p-3 shadow-sm">
        <Button size="sm" variant="outline" onClick={() => setSelected(new Set(shown.filter(p => p.status === 'valmis').slice(0, PROJECT_CHUNK).map(p => p.rowNo)))}>Valitse seuraavat {PROJECT_CHUNK} valmista</Button>
        {selected.size > 0 && <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Tyhjennä valinta</Button>}
        {templates.length > 0 && <Button size="sm" variant="outline" disabled={busy} onClick={() => void quick(templates.map(t => ({ row_no: t.rowNo, decision: 'ei_tuoda' as const })), 'Projektipohjat kirjattu: ei tuoda.')}><Ban className="mr-2 h-4 w-4" />Kirjaa projektipohjat: ei tuoda ({templates.length})</Button>}
        <p className="min-w-0 flex-1 text-sm" role="status">{chosen ? <>Valittu {n(chosen, 'rivi', 'riviä')}. {summary}</> : 'Valitse hyväksyttävät rivit. Voit hyväksyä muutaman rivin kerrallaan.'}</p>
        {shown.length > 0 && <ListExport title={isProjects ? 'Severa-projektituonnin esikatselu' : 'Severa-projektitäydennyksen esikatselu'} headers={isProjects ? ['Rivi', 'Severa-projektinumero', 'Projekti', 'Severa-asiakasnumero', 'Asiakas', 'Polku', 'Tila', 'Huomiot'] : ['Rivi', 'Severa-projektinumero', 'Projekti', 'Tila', 'Muutettavat kentät', 'Huomiot']} criteria={`Tiedosto: ${file.fileName} · Ryhmä: ${filter === 'kaikki' ? 'Kaikki rivit' : isProjects ? (GROUP_LABELS[filter as Group] ?? filter) : (ENRICH_FILTERS.find(f => f[0] === filter)?.[1] ?? filter)} · ${shown.length} riviä.`} rows={() => isProjects ? shownProjects.map(p => [p.rowNo, p.projectNo, p.name, p.customerNo, p.org?.name ?? p.raw.customer_name, p.path, p.status, p.notes.join('; ')]) : shownEnrich.map(p => [p.rowNo, p.projectNo, p.project?.name ?? '', p.status, p.fields.join(', '), p.notes.join('; ')])} />}
        <Button disabled={!chosen || busy} onClick={() => setConfirm(true)}><Upload className="mr-2 h-4 w-4" />Hyväksy valitut ({chosen})</Button>
      </div>
      {shown.length === 0 ? <p className="border-y py-10 text-center text-sm text-muted-foreground">Ei rivejä tässä ryhmässä.</p> : <ul className="space-y-3">{isProjects
        ? shownProjects.slice(0, limit).map(p => <ProjectRowItem key={p.rowNo} p={p} candidates={projectConflictCandidates({ source_project_no: p.projectNo, organization_id: p.org?.id ?? null, lead_id: data.legacyProjects?.find(x => x.source_project_no === p.projectNo)?.lead_id ?? p.leadId }, data.leads)} selected={selected.has(p.rowNo)} busy={busy} leadLabel={leadLabel} managerName={staffName(p.ownerId)} onToggle={on => toggle(p.rowNo, on)} onEdit={patch => setEdits(e => ({ ...e, [p.rowNo]: { ...e[p.rowNo], ...patch } }))} onSkip={() => void quick([{ row_no: p.rowNo, decision: 'ohita' }], `Rivi ${p.rowNo} ohitettu. Mitään ei tuotu.`)} onTemplate={() => void quick([{ row_no: p.rowNo, decision: 'ei_tuoda' }], `Rivi ${p.rowNo} kirjattu: ei tuoda.`)} />)
        : shownEnrich.slice(0, limit).map(p => <EnrichRowItem key={p.rowNo} p={p} selected={selected.has(p.rowNo)} busy={busy} onToggle={on => toggle(p.rowNo, on)} onEdit={patch => setEedits(e => ({ ...e, [p.rowNo]: { ...e[p.rowNo], ...patch } }))} onSkip={() => void quick([{ row_no: p.rowNo, decision: 'ohita' }], `Rivi ${p.rowNo} ohitettu. Mitään ei muutettu.`)} />)}</ul>}
      {shown.length > limit && <div className="text-center"><Button variant="outline" onClick={() => setLimit(l => l + PAGE)}>Näytä lisää ({shown.length - limit} riviä jäljellä)</Button></div>}
    </>}
    <AlertDialog open={confirm} onOpenChange={o => !busy && setConfirm(o)}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{isProjects ? `Tuodaanko ${n(chosen, 'rivi', 'riviä')} Severa-historiaan?` : `Täydennetäänkö ${n(chosen, 'projektin', 'projektin')} tiedot?`}</AlertDialogTitle>
        <AlertDialogDescription asChild><div className="space-y-2 text-sm text-muted-foreground"><p className="text-foreground">{summary}</p><p>Severa-projektinumero lukitaan tallennuksessa. Myyntitöitä, tarjouksia, tilauksia, toteutuksia, laskutuseriä tai ilmoituksia ei luoda, eikä Työtilan projektinumeroita käytetä.{isProjects ? ' Tila jää vahvistamatta.' : ' Tyhjä tiedoston arvo ei tyhjennä mitään.'}</p></div></AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={busy}>Peruuta</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); void approve(); }}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{isProjects ? 'Vahvista tuonti' : 'Vahvista täydennys'}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
  </section>;
}
