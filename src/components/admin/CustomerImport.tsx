import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Check, FileUp, Loader2, Pencil, RotateCcw, SkipForward, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Choice } from './CrmWorkspace';
import { ListExport } from './ListExport';
import { dateTime } from '@/lib/crm';
import type { CustomerData } from '@/lib/customerRegister';
import { FLAG_LABELS, IMPORT_CHUNK, applyDecisions, buildPreview, checkBusinessId, cleanText, findBatch, flagCounts, importErrorText, importSummary, loadBatchRows, loadImportStaff, readImportFile, startBatch, toDecision,
  type Decision, type Edit, type Flag, type ImportRow, type PreviewRow, type RowStatus, type Staff, type StoredRow } from '@/lib/customerImport';

const STATUS: Record<RowStatus, string> = { valmis: 'Valmis hyväksyttäväksi', tarkista: 'Vahvista Y-tunnus', estetty: 'Ei voi tuoda – muuta tai ohita', sisainen: 'Sisäinen kortti – ei tuoda', ohitettu: 'Ohitettu', tuotu: 'Jo tuotu' };
const PAGE = 50;
const rowsText = (n: number) => n === 1 ? '1 rivi' : `${n} riviä`;
const customersText = (n: number) => n === 1 ? '1 uusi asiakas' : `${n} uutta asiakasta`;
const unitsText = (n: number) => n === 1 ? '1 yksikkö' : `${n} yksikköä`;
const staffName = (s: Staff) => s.display_name?.trim() || s.email;
type Batch = { id: string; file_name: string; row_count: number; created_by: string; created_at: string };

/** Admin-only import of the Severa customer export: preview first, every row approved, changed or skipped by a person, saved in chosen batches. */
export function CustomerImport({ data, onSaved }: { data: CustomerData; onSaved: () => void }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<null | { fileName: string; hash: string; rows: ImportRow[] }>(null);
  const [fileError, setFileError] = useState(''); const [reading, setReading] = useState(false);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [stored, setStored] = useState<Record<number, StoredRow>>({});
  const [edits, setEdits] = useState<Record<number, Edit>>({});
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState<Flag | 'kaikki' | 'valmis'>('kaikki');
  const [limit, setLimit] = useState(PAGE);
  const [confirm, setConfirm] = useState(false); const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState(false); const [withAddress, setWithAddress] = useState(true);
  const [done, setDone] = useState<null | { customers: number; units: number; errors: number; already: number }>(null);
  const staff = useQuery({ queryKey: ['customer_import_staff'], queryFn: loadImportStaff });
  const batches = useQuery<Batch[]>({ queryKey: ['customer_import_batches'], queryFn: async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: rows, error } = await (supabase as any).from('crm_import_batches').select('id,file_name,row_count,created_by,created_at').order('created_at', { ascending: false }).limit(20);
    if (error) throw error; return rows ?? [];
  } });
  const ctx = useMemo(() => ({ orgs: data.organizations, units: data.units ?? [], staff: staff.data ?? [] }), [data.organizations, data.units, staff.data]);
  const preview = useMemo(() => file ? buildPreview(file.rows, ctx, edits, stored) : [], [file, ctx, edits, stored]);
  const counts = useMemo(() => flagCounts(preview), [preview]);
  const ready = preview.filter(p => p.status === 'valmis');
  const shown = preview.filter(p => filter === 'kaikki' || (filter === 'valmis' ? p.status === 'valmis' : p.flags.includes(filter)));
  const chosen = preview.filter(p => selected.has(p.rowNo) && p.status === 'valmis');
  const summary = importSummary(chosen);
  const byStatus = (s: RowStatus) => preview.filter(p => p.status === s).length;

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setReading(true); setFileError(''); setDone(null);
    try {
      const r = await readImportFile(f);
      if (r.error) { setFile(null); setFileError(r.error); return; }
      const existing = await findBatch(r.hash);
      setStored(existing ? await loadBatchRows(existing) : {}); setBatchId(existing);
      setEdits({}); setSelected(new Set()); setFilter('kaikki'); setLimit(PAGE); setFile({ fileName: r.fileName, hash: r.hash, rows: r.rows });
    } catch { setFile(null); setFileError('Tiedostoa ei voitu lukea. Tarkista, että se on Severan asiakasvienti (Excel tai CSV).'); }
    finally { setReading(false); if (input.current) input.current.value = ''; }
  };
  const ensureBatch = async () => {
    if (batchId) return batchId;
    if (!file) throw new Error('IMPORT_FILE_INVALID');
    const id = await startBatch(file.fileName, file.hash, preview); setBatchId(id); void qc.invalidateQueries({ queryKey: ['customer_import_batches'] }); return id;
  };
  const send = async (decisions: Decision[]) => {
    const id = await ensureBatch(); const res = await applyDecisions(id, decisions);
    setStored(p => ({ ...p, ...Object.fromEntries(res.results.map(r => [r.row_no, r])) }));
    return res;
  };
  const skip = async (p: PreviewRow) => {
    setBusy(true);
    try { await send([{ row_no: p.rowNo, decision: 'ohita' }]); setEdits(e => ({ ...e, [p.rowNo]: { ...e[p.rowNo], reopened: false } })); setSelected(s => { const n = new Set(s); n.delete(p.rowNo); return n; }); toast.success(`Rivi ${p.rowNo} ohitettu. Mitään ei tuotu.`); }
    catch (e) { toast.error(importErrorText(e)); } finally { setBusy(false); }
  };
  const approve = async () => {
    const decisions = chosen.map(p => toDecision(p, withAddress)).filter((d): d is Decision => !!d);
    if (!decisions.length) return;
    setBusy(true);
    try {
      const res = await send(decisions);
      const errors = res.results.filter(r => r.outcome === 'virhe').length; const already = res.results.filter(r => r.outcome === 'jo_tuotu').length;
      setDone({ customers: res.created_organizations, units: res.created_units, errors, already }); setSelected(new Set()); setConfirm(false); onSaved();
      if (errors) toast.error(`${errors} riviä ei voitu tuoda. Syy näkyy rivillä.`); else toast.success(`Tuotu: ${customersText(res.created_organizations)} ja ${unitsText(res.created_units)}.`);
    } catch (e) { toast.error(importErrorText(e)); setConfirm(false); } finally { setBusy(false); }
  };
  const toggle = (rowNo: number, on: boolean) => setSelected(s => { const n = new Set(s); if (on) n.add(rowNo); else n.delete(rowNo); return n; });
  const edit = (rowNo: number, patch: Edit) => setEdits(e => ({ ...e, [rowNo]: { ...e[rowNo], ...patch } }));
  const editingRow = preview.find(p => p.rowNo === editing);

  return <section className="space-y-6">
    <div className="space-y-2"><h2 className="text-xl text-keuda-navy-section">Tuonti Severasta</h2>
      <p className="max-w-3xl text-sm text-muted-foreground">Valitse Severan asiakasvienti. Näet ensin esikatselun, eikä mitään tallenneta ennen kuin hyväksyt rivit. Jokainen Severa-kortti tallentuu asiakkaan yksikkönä omalla Severa-numerollaan. Olemassa olevan asiakkaan nimeä, Y-tunnusta tai vastaavaa ei muuteta. Yhteyshenkilöitä, myyntitöitä tai viestejä ei luoda.</p></div>
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4">
      <input ref={input} type="file" accept=".xlsx,.csv,.txt" className="sr-only" aria-label="Severan asiakasvienti (Excel tai CSV)" onChange={e => void pick(e.target.files?.[0])} />
      <Button variant="secondary" className="font-semibold" disabled={reading} onClick={() => input.current?.click()}>{reading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileUp className="mr-2 h-4 w-4" />}{file ? 'Valitse toinen tiedosto' : 'Valitse tiedosto'}</Button>
      {file ? <p className="min-w-0 break-all text-sm"><strong>{file.fileName}</strong> · {file.rows.length} riviä{batchId && ' · tämä tiedosto on avattu aiemmin, aiemmat päätökset näkyvät riveillä'}</p> : <p className="text-sm text-muted-foreground">Excel (.xlsx) tai CSV. Sarakkeet: Asiakkaan nimi, Asiakasnumero, Osoite, Postinumero, Kotipaikka, Y-tunnus, Asiakasvastaava, Avoimet projektit.</p>}
    </div>
    {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
    {staff.isError && <p role="alert" className="text-sm text-destructive">Työtilan käyttäjiä ei voitu hakea, joten asiakasvastaavia ei voida ehdottaa. Päivitä sivu.</p>}

    {file && <>
      <dl aria-label="Esikatselun yhteenveto" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">{([['Rivejä', preview.length], ['Valmiina', byStatus('valmis')], ['Vahvistettavia', byStatus('tarkista')], ['Ei voi tuoda', byStatus('estetty') + byStatus('sisainen')], ['Ohitettu', byStatus('ohitettu')], ['Jo tuotu', byStatus('tuotu')]] as const).map(([l, v]) => <div key={l} className="rounded-lg border bg-card p-3"><dt className="text-xs text-muted-foreground">{l}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{v}</dd></div>)}</dl>
      {done && <p role="status" className="rounded-lg border border-primary/40 bg-primary/5 p-3 text-sm">Viimeisin erä: {customersText(done.customers)} ja {unitsText(done.units)} tallennettu{done.already ? `, ${done.already} riviä oli jo tuotu` : ''}{done.errors ? `, ${done.errors} riviä jäi virheeseen` : ''}.</p>}
      <nav aria-label="Esikatselun ryhmät" className="flex flex-wrap gap-2">
        <Button size="sm" variant={filter === 'kaikki' ? 'default' : 'outline'} aria-pressed={filter === 'kaikki'} onClick={() => { setFilter('kaikki'); setLimit(PAGE); }}>Kaikki rivit ({preview.length})</Button>
        <Button size="sm" variant={filter === 'valmis' ? 'default' : 'outline'} aria-pressed={filter === 'valmis'} onClick={() => { setFilter('valmis'); setLimit(PAGE); }}>Valmiit hyväksyttäväksi ({ready.length})</Button>
        {(Object.keys(FLAG_LABELS) as Flag[]).map(f => <Button key={f} size="sm" variant={filter === f ? 'default' : 'outline'} aria-pressed={filter === f} disabled={!counts[f] && filter !== f} onClick={() => { setFilter(f); setLimit(PAGE); }}>{FLAG_LABELS[f]} ({counts[f]})</Button>)}
      </nav>
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-lg border bg-background p-3 shadow-sm">
        <Button size="sm" variant="outline" onClick={() => setSelected(new Set(shown.filter(p => p.status === 'valmis').slice(0, IMPORT_CHUNK).map(p => p.rowNo)))}>Valitse seuraavat {IMPORT_CHUNK} valmista</Button>
        {selected.size > 0 && <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Tyhjennä valinta</Button>}
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={withAddress} onCheckedChange={v => setWithAddress(v === true)} />Tallenna Severan osoite yksikön tietona</label>
        <p className="min-w-0 flex-1 text-sm" role="status">{chosen.length ? <>Valittu {rowsText(chosen.length)}: syntyy <strong>{customersText(summary.newCustomers)}</strong> ja <strong>{unitsText(summary.units)}</strong>{summary.existingCustomers ? ` (yksiköitä lisätään ${summary.existingCustomers} olemassa olevalle asiakkaalle)` : ''}.</> : 'Valitse hyväksyttävät rivit. Voit hyväksyä muutaman rivin kerrallaan.'}</p>
        {shown.length > 0 && <ListExport title="Severa-asiakastuonnin esikatselu" headers={['Rivi', 'Asiakas', 'Severa-numero', 'Y-tunnus', 'Tila', 'Ehdotettu asiakas', 'Ehdotettu yksikkö', 'Vastaava Severassa', 'Huomiot']} criteria={`Tiedosto: ${file.fileName} · Ryhmä: ${filter === 'kaikki' ? 'Kaikki rivit' : filter === 'valmis' ? 'Valmiit hyväksyttäväksi' : FLAG_LABELS[filter as Flag] ?? filter} · ${shown.length} riviä.`} rows={() => shown.map(p => [p.rowNo, p.name, p.customerNo, p.businessId ?? cleanText(p.raw.business_id), STATUS[p.status], p.action === 'uusi_asiakas' ? p.orgName : p.targetOrg?.name ?? '', p.unitName, cleanText(p.raw.owner), p.notes.join('; ')])} />}
        <Button disabled={!chosen.length || busy} onClick={() => setConfirm(true)}><Upload className="mr-2 h-4 w-4" />Hyväksy valitut ({chosen.length})</Button>
      </div>
      {shown.length === 0 ? <p className="border-y py-10 text-center text-sm text-muted-foreground">Ei rivejä tässä ryhmässä.</p> : <ul className="space-y-3">{shown.slice(0, limit).map(p => <li key={p.rowNo} data-testid={`import-row-${p.rowNo}`} className={`rounded-lg border bg-card p-4 ${p.status === 'valmis' ? 'border-l-4 border-l-primary' : p.status === 'tuotu' || p.status === 'ohitettu' ? 'opacity-75' : 'border-l-4 border-l-destructive/60'}`}>
        <div className="flex items-start gap-3">
          <Checkbox className="mt-1" aria-label={`Valitse rivi ${p.rowNo}: ${p.name || 'nimetön'}`} disabled={p.status !== 'valmis'} checked={selected.has(p.rowNo) && p.status === 'valmis'} onCheckedChange={v => toggle(p.rowNo, v === true)} />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="min-w-0 break-words font-semibold">{p.name || 'Nimi puuttuu'} <span className="text-xs font-normal text-muted-foreground">rivi {p.rowNo}</span></p>
              <Badge variant={p.status === 'valmis' ? 'secondary' : p.status === 'estetty' || p.status === 'tarkista' ? 'destructive' : 'outline'} className="whitespace-normal">{STATUS[p.status]}</Badge>
            </div>
            <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div><dt className="text-xs text-muted-foreground">Severa-numero</dt><dd className="break-all">{p.customerNo || '–'}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Y-tunnus</dt><dd className="break-all">{p.businessId ?? (cleanText(p.raw.business_id) || 'puuttuu')}{p.businessId && p.businessId !== cleanText(p.raw.business_id) && <span className="text-xs text-muted-foreground"> (tiedostossa ”{cleanText(p.raw.business_id) || 'tyhjä'}”)</span>}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Vastaava Severassa</dt><dd className="break-words">{cleanText(p.raw.owner) || '–'}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Vastaava Työtilassa</dt><dd className="break-all">{p.ownerId ? staffName((staff.data ?? []).find(s => s.user_id === p.ownerId) ?? { user_id: '', display_name: 'Valittu käyttäjä', email: '' }) : 'Jää tyhjäksi'}</dd></div>
            </dl>
            {p.action && <p className="text-sm"><span className="text-muted-foreground">Ehdotus: </span>{p.action === 'uusi_asiakas' ? <>uusi asiakas <strong>”{p.orgName}”</strong> ja sille yksikkö <strong>”{p.unitName}”</strong></> : <>yksikkö <strong>”{p.unitName}”</strong> asiakkaalle <strong>”{p.targetOrg?.name}”</strong></>}{p.edited && <Badge variant="outline" className="ml-2">Muutettu</Badge>}</p>}
            {p.notes.length > 0 && <ul className="list-inside list-disc space-y-0.5 text-xs text-muted-foreground">{p.notes.map(n => <li key={n}>{n}</li>)}</ul>}
            {p.error && <p role="alert" className="text-sm text-destructive">Tuonti ei onnistunut: {importErrorText(p.error)}</p>}
            <div className="flex flex-wrap gap-2 pt-1">
              {p.status === 'tarkista' && p.bid.value && <Button size="sm" variant="secondary" onClick={() => edit(p.rowNo, { confirmNormalized: true })}><Check className="mr-2 h-4 w-4" />Hyväksy Y-tunnus {p.bid.value}</Button>}
              {p.status === 'tuotu' ? (p.importedOrgId && <Button asChild size="sm" variant="outline"><Link to={`/admin/asiakkaat/${encodeURIComponent(p.importedOrgId)}?osio=yksikot`}>Avaa asiakaskortti<ArrowUpRight className="ml-2 h-4 w-4" /></Link></Button>)
                : p.status === 'ohitettu' ? <Button size="sm" variant="outline" onClick={() => edit(p.rowNo, { reopened: true })}><RotateCcw className="mr-2 h-4 w-4" />Palauta käsittelyyn</Button>
                : <>{p.status !== 'sisainen' && <Button size="sm" variant="outline" onClick={() => setEditing(p.rowNo)}><Pencil className="mr-2 h-4 w-4" />Muuta</Button>}<Button size="sm" variant="ghost" disabled={busy} onClick={() => void skip(p)}><SkipForward className="mr-2 h-4 w-4" />Ohita</Button></>}
            </div>
          </div>
        </div>
      </li>)}</ul>}
      {shown.length > limit && <div className="text-center"><Button variant="outline" onClick={() => setLimit(l => l + PAGE)}>Näytä lisää ({shown.length - limit} riviä jäljellä)</Button></div>}
    </>}

    <section className="space-y-2 border-t pt-5"><h3 className="text-lg">Aiemmat tuontierät</h3>
      {batches.isError ? <p role="alert" className="text-sm text-destructive">Tuontieriä ei voitu hakea.</p> : !batches.data?.length ? <p className="text-sm text-muted-foreground">Ei aiempia tuontieriä.</p> : <ul className="divide-y text-sm">{batches.data.map(b => { const who = (staff.data ?? []).find(s => s.user_id === b.created_by); return <li key={b.id} className="flex flex-wrap justify-between gap-2 py-2"><span className="min-w-0 break-all font-medium">{b.file_name}</span><span className="text-muted-foreground">{b.row_count} riviä · {dateTime(b.created_at)} · {who ? staffName(who) : 'Pääkäyttäjä'}</span></li>; })}</ul>}
    </section>

    <AlertDialog open={confirm} onOpenChange={o => !busy && setConfirm(o)}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Tuodaanko {rowsText(chosen.length)} asiakasrekisteriin?</AlertDialogTitle>
        <AlertDialogDescription asChild><div className="space-y-2 text-sm text-muted-foreground"><p>Syntyy <strong className="text-foreground">{customersText(summary.newCustomers)}</strong> ja <strong className="text-foreground">{unitsText(summary.units)}</strong>.{summary.existingCustomers > 0 && ` Yksiköitä lisätään ${summary.existingCustomers} olemassa olevalle asiakkaalle.`}</p><p>Olemassa olevien asiakkaiden nimeä, Y-tunnusta tai vastaavaa ei muuteta. Yhteyshenkilöitä, myyntitöitä, projekteja tai viestejä ei luoda.{withAddress ? ' Severan osoite tallennetaan yksikön tietona.' : ''}</p></div></AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={busy}>Peruuta</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); void approve(); }}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Vahvista tuonti</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
    <Dialog open={!!editingRow} onOpenChange={o => !o && setEditing(null)}>
      <DialogContent className="ws-dialog ws-area-sales max-h-[90dvh] overflow-y-auto sm:max-w-xl">{editingRow && <RowEdit key={editingRow.rowNo} row={editingRow} current={edits[editingRow.rowNo] ?? {}} orgs={data.organizations} staff={staff.data ?? []} onSave={e => { setEdits(p => ({ ...p, [editingRow.rowNo]: e })); setEditing(null); }} />}</DialogContent>
    </Dialog>
  </section>;
}

const AUTO = 'auto'; const NONE = 'none';
function RowEdit({ row, current, orgs, staff, onSave }: { row: PreviewRow; current: Edit; orgs: CustomerData['organizations']; staff: Staff[]; onSave: (e: Edit) => void }) {
  const [target, setTarget] = useState(current.organizationId ?? AUTO);
  const [bid, setBid] = useState(current.businessId ?? cleanText(row.raw.business_id));
  const [orgName, setOrgName] = useState(row.orgName);
  const [unitName, setUnitName] = useState(row.unitName);
  const [owner, setOwner] = useState(row.ownerId ?? NONE);
  const check = checkBusinessId(bid);
  const existing = target === AUTO && check.value ? orgs.find(o => o.business_id === check.value) : null;
  const isNew = target === AUTO && !existing;
  const errors = [...(unitName.trim() ? [] : ['yksikön nimi']), ...(target === AUTO && !check.value ? ['kelvollinen Y-tunnus tai kohdeasiakas'] : []), ...(isNew && !orgName.trim() ? ['asiakkaan nimi'] : [])];
  const save = () => {
    const e: Edit = { confirmNormalized: current.confirmNormalized, reopened: current.reopened };
    if (target !== AUTO) e.organizationId = target;
    else if (cleanText(bid) !== cleanText(row.raw.business_id)) e.businessId = bid;
    if (isNew && (cleanText(orgName) !== row.orgName || current.orgName !== undefined)) e.orgName = orgName;
    if (cleanText(unitName) !== row.name) e.unitName = unitName;
    const picked = owner === NONE ? null : owner;
    if (picked !== row.owner.id) e.ownerId = picked;
    onSave(e);
  };
  return <>
    <DialogHeader><DialogTitle>Muuta ehdotusta: rivi {row.rowNo}</DialogTitle><DialogDescription>Severassa: ”{cleanText(row.raw.name)}”, numero {row.customerNo || '–'}. Muutos koskee vain tätä tuontia; alkuperäiset arvot säilyvät tuontierässä.</DialogDescription></DialogHeader>
    <form className="grid gap-3" onSubmit={e => { e.preventDefault(); if (!errors.length) save(); }}>
      <Choice label="Kohdeasiakas" value={target} onChange={setTarget} options={[[AUTO, 'Y-tunnuksen mukaan'], ...[...orgs].sort((a, b) => a.name.localeCompare(b.name, 'fi')).map(o => [o.id, `${o.name}${o.business_id ? ` (${o.business_id})` : ''}`] as [string, string])]} />
      {target === AUTO && <div className="space-y-1"><Label htmlFor="imp-bid">Y-tunnus</Label><Input id="imp-bid" value={bid} onChange={e => setBid(e.target.value)} /><p className="text-xs text-muted-foreground">{check.value ? existing ? `Asiakas ”${existing.name}” on jo Työtilassa. Rivi lisätään sen yksiköksi.` : `Kelvollinen: ${check.value}. Perustetaan uusi asiakas.` : check.note}</p></div>}
      {isNew && <div className="space-y-1"><Label htmlFor="imp-org">Uuden asiakkaan nimi</Label><Input id="imp-org" maxLength={200} value={orgName} onChange={e => setOrgName(e.target.value)} /></div>}
      <div className="space-y-1"><Label htmlFor="imp-unit">Yksikön nimi</Label><Input id="imp-unit" maxLength={200} value={unitName} onChange={e => setUnitName(e.target.value)} /></div>
      <Choice label="Yksikön vastaava Työtilassa" value={owner} onChange={setOwner} options={[[NONE, 'Ei vastaavaa'], ...staff.map(s => [s.user_id, staffName(s)] as [string, string])]} />
      {!isNew && <p className="text-xs text-muted-foreground">Olemassa olevan asiakkaan omaa vastaavaa ei muuteta tuonnissa. Sen voi vaihtaa asiakaskortilta kohdasta Muokkaa asiakasta.</p>}
      {errors.length > 0 && <p className="text-xs text-muted-foreground">Puuttuu: {errors.join(', ')}</p>}
      <DialogFooter className="gap-2"><Button type="button" variant="ghost" onClick={() => onSave({ reopened: current.reopened })}>Palauta alkuperäinen ehdotus</Button><Button type="submit" disabled={errors.length > 0}>Käytä muutosta</Button></DialogFooter>
    </form>
  </>;
}
