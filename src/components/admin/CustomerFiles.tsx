import { ListExport } from './ListExport';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Download, FileText, FolderOpen, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { RowActions } from './RowActions';
import { dateTime } from '@/lib/crm';
import { ACCEPT, FILE_GROUPS, FILE_TYPES_TEXT, fileErrorText, fileProblem, fileSize, groupFiles, groupLabel, mergePicked, saveLabel, splitByScope, type FileGroup, type FileScope } from '@/lib/customerFiles';
import { FILES_BUCKET, addFile, downloadFile, fetchFiles, removeFile, updateFile, type CustomerFile, type SourceFile } from '@/lib/customerFilesApi';

const SOURCE_BUCKET = 'crm-source-files';
export type FileLink = { id: string; label: string };
type Props = {
  scope: FileScope;
  /** Sales works and trainings of this customer that a file can be linked to. */
  leads?: FileLink[]; deliveries?: FileLink[];
  defaultGroup?: FileGroup;
  person?: (id: string | null) => string;
  /** False when the card is locked (e.g. an archived training): files stay readable. */
  readOnlyReason?: string | null;
};

const readOf = (scope: FileScope, leads: FileLink[], deliveries: FileLink[]) => ({
  organizationId: scope.organizationId,
  leadIds: [...new Set([...(scope.leadId ? [scope.leadId] : []), ...leads.map(l => l.id)])].sort(),
  deliveryIds: [...new Set([...(scope.deliveryId ? [scope.deliveryId] : []), ...deliveries.map(d => d.id)])].sort(),
});

export function useCustomerFiles(scope: FileScope, leads: FileLink[] = [], deliveries: FileLink[] = []) {
  const read = readOf(scope, leads, deliveries);
  return useQuery({ queryKey: ['crm_files', read.organizationId, read.leadIds.join(), read.deliveryIds.join()], queryFn: () => fetchFiles(read) });
}

const selectClass = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';
function Pick({ id, label, value, onChange, options }: { id: string; label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return <div className="space-y-1"><Label htmlFor={id}>{label}</Label><select id={id} className={selectClass} value={value} onChange={e => onChange(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>;
}
const withCurrent = (options: FileLink[], current: string | null, fallback: string): [string, string][] => [['', 'Ei liitetty'], ...options.map(o => [o.id, o.label] as [string, string]), ...(current && !options.some(o => o.id === current) ? [[current, fallback] as [string, string]] : [])];

export function CustomerFiles({ scope, leads = [], deliveries = [], defaultGroup = 'muut', person, readOnlyReason = null }: Props) {
  const qc = useQueryClient();
  const query = useCustomerFiles(scope, leads, deliveries);
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CustomerFile | null>(null);
  const [removing, setRemoving] = useState<CustomerFile | null>(null);
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['crm_files'] });

  // "Lisää tiedosto" links from other menus open the dialog once and leave a clean, reloadable address.
  useEffect(() => {
    if (params.get('lisaa') !== 'tiedosto') return;
    if (!readOnlyReason) setAdding(true);
    const n = new URLSearchParams(params); n.delete('lisaa'); setParams(n, { replace: true });
  }, [params, setParams, readOnlyReason]);

  const leadName = (id: string | null) => id ? leads.find(l => l.id === id)?.label ?? null : null;
  const deliveryName = (id: string | null) => id ? deliveries.find(d => d.id === id)?.label ?? null : null;
  const get = async (bucket: string, path: string, name: string) => { try { await downloadFile(bucket, path, name); } catch { toast.error('Tiedostoa ei voitu ladata.'); } };
  const confirmRemove = async () => {
    if (!removing) return;
    setBusy(true);
    try { const r = await removeFile(removing.id); toast.success(r.storageLeft ? 'Tiedosto poistettu luettelosta. Tallennetun kopion poisto jäi kesken – yritä myöhemmin uudelleen.' : 'Tiedosto poistettu.'); setRemoving(null); refresh(); }
    catch (e) { toast.error(fileErrorText(e)); }
    finally { setBusy(false); }
  };

  const all = query.data?.files ?? [];
  const sources = query.data?.sources ?? [];
  const { own, others } = splitByScope(all, scope);
  const scoped = !!(scope.leadId || scope.deliveryId);
  const ownSources = scope.deliveryId ? [] : scope.leadId ? sources.filter(s => s.lead_id === scope.leadId) : sources;
  const total = own.length + ownSources.length;
  const addButton = <span className="flex flex-wrap gap-2">{total > 0 && <ListExport title="Tiedostoluettelo" headers={['Tiedosto', 'Ryhmä', 'Koko', 'Lisätty', 'Lisääjä', 'Myyntityö', 'Koulutus']} criteria={`Luettelo tiedostojen tiedoista: ${total} riviä. Itse tiedostot ladataan riviltä.`} rows={() => [...own.map(f => [f.name, groupLabel(f.category), fileSize(f.file_size), dateTime(f.created_at), person ? person(f.created_by) : '', leadName(f.lead_id) ?? '', deliveryName(f.delivery_id) ?? '']), ...ownSources.map(s => [s.original_name || 'Tuotu tarjous.pdf', 'Tuotu lähdeaineisto', '', '', '', leadName(s.lead_id) ?? '', ''])]} />}<Button size="sm" onClick={() => setAdding(true)} disabled={!!readOnlyReason} title={readOnlyReason ?? undefined}><Plus className="mr-2 h-4 w-4" />Lisää tiedosto</Button></span>;

  const row = (f: CustomerFile) => <li key={f.id} className="flex items-start gap-3 py-3">
    <FileText className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
    <div className="min-w-0 flex-1">
      <button type="button" className="break-all text-left text-sm font-medium text-primary underline-offset-4 hover:underline" onClick={() => get(FILES_BUCKET, f.storage_path, f.name)}>{f.name}</button>
      <p className="mt-0.5 text-xs text-muted-foreground">{fileSize(f.file_size)} · lisätty {dateTime(f.created_at)}{person ? ` · ${person(f.created_by)}` : ''}</p>
      {(f.lead_id || f.delivery_id) && <p className="mt-1 flex flex-wrap gap-1">{f.lead_id && <Badge variant="outline" className="font-normal">Myyntityö{leadName(f.lead_id) ? `: ${leadName(f.lead_id)}` : ''}</Badge>}{f.delivery_id && <Badge variant="outline" className="font-normal">Koulutus{deliveryName(f.delivery_id) ? `: ${deliveryName(f.delivery_id)}` : ''}</Badge>}</p>}
    </div>
    <RowActions label={f.name} actions={[
      { key: 'download', label: 'Lataa', icon: Download, onSelect: () => get(FILES_BUCKET, f.storage_path, f.name) },
      { key: 'edit', label: 'Muokkaa nimeä, ryhmää ja liitoksia', icon: Pencil, onSelect: () => setEditing(f), blocked: readOnlyReason },
      { key: 'remove', label: 'Poista', icon: Trash2, destructive: true, onSelect: () => setRemoving(f), blocked: readOnlyReason },
    ]} />
  </li>;
  const sourceRow = (s: SourceFile) => { const name = s.original_name || 'Tuotu tarjous.pdf'; return <li key={`s-${s.id}`} className="flex items-start gap-3 py-3">
    <FileText className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
    <div className="min-w-0 flex-1">
      <button type="button" className="break-all text-left text-sm font-medium text-primary underline-offset-4 hover:underline" onClick={() => get(SOURCE_BUCKET, s.storage_path, name)}>{name}</button>
      <p className="mt-0.5 text-xs text-muted-foreground">{fileSize(s.file_size)} · tuotu {dateTime(s.created_at)}</p>
      <p className="mt-1 flex flex-wrap gap-1"><Badge variant="secondary" className="font-normal">Tarjouksen lähdeaineisto</Badge>{leadName(s.lead_id) && <Badge variant="outline" className="font-normal">Myyntityö: {leadName(s.lead_id)}</Badge>}</p>
    </div>
    <RowActions label={name} actions={[
      { key: 'download', label: 'Lataa', icon: Download, onSelect: () => get(SOURCE_BUCKET, s.storage_path, name) },
      { key: 'edit', label: 'Muokkaa nimeä, ryhmää ja liitoksia', icon: Pencil, onSelect: () => {}, blocked: 'Tuotu tarjous on lähdeaineistoa, jota ei muuteta.' },
      { key: 'remove', label: 'Poista', icon: Trash2, onSelect: () => {}, blocked: 'Tarjouksen lähdeaineistoa ei voi poistaa.' },
    ]} />
  </li>; };
  const groups = (files: CustomerFile[], src: SourceFile[]) => groupFiles(files).map(g => { const extra = g.key === 'tarjoukset' ? src : []; const n = g.files.length + extra.length; return n === 0 ? null : <section key={g.key} aria-label={g.label}>
    <h4 className="flex items-center gap-2 border-b pb-1 text-sm font-semibold text-keuda-navy-section"><FolderOpen className="h-4 w-4" aria-hidden />{g.label} <span className="font-normal text-muted-foreground">({n})</span></h4>
    <ul className="divide-y">{g.files.map(row)}{extra.map(sourceRow)}</ul>
  </section>; });

  return <section className="space-y-4" aria-label="Tiedostot">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h3 className="text-lg">Tiedostot{query.data ? ` (${total})` : ''}</h3><p className="text-xs text-muted-foreground">{scope.deliveryId ? 'Tämän koulutuksen tiedostot. Ne näkyvät myös asiakaskortilla.' : scope.leadId ? 'Tämän myyntityön tiedostot. Ne näkyvät myös asiakaskortilla.' : 'Kaikki asiakkaan tiedostot. Tiedoston voi liittää myyntityöhön tai koulutukseen.'} Vain työtilan henkilöstö näkee tiedostot.</p></div>
      {addButton}
    </div>
    {readOnlyReason && <p className="text-xs text-muted-foreground">{readOnlyReason}</p>}
    {query.isPending ? <p role="status" className="text-sm text-muted-foreground">Ladataan tiedostoja…</p>
      : query.isError ? <p role="alert" className="text-sm text-destructive">Tiedostoja ei voitu hakea. Tiedostot näkyvät vain työtilan henkilöstölle.</p>
      : total === 0 ? <div className="rounded-md border border-dashed p-6 text-center"><p className="text-sm text-muted-foreground">Ei tiedostoja. Lisää esimerkiksi tarjous, sopimus, koulutusohjelma tai osallistujalista.</p><div className="mt-3">{addButton}</div></div>
      : <div className="space-y-5">{groups(own, ownSources)}</div>}
    {scoped && others.length > 0 && <details className="rounded-md border p-3"><summary className="cursor-pointer text-sm font-medium">Muut asiakkaan tiedostot ({others.length})</summary><div className="space-y-5 pt-3">{groups(others, [])}</div></details>}
    {total > 0 && <p className="text-xs text-muted-foreground">Osallistujalistoissa on henkilötietoja. Poista ne, kun niitä ei enää tarvita.</p>}

    <Dialog open={adding} onOpenChange={o => !busy && setAdding(o)}><DialogContent className="ws-dialog max-h-[90dvh] max-w-xl overflow-y-auto">{adding && <AddForm scope={scope} leads={leads} deliveries={deliveries} defaultGroup={defaultGroup} onDone={() => { setAdding(false); refresh(); }} />}</DialogContent></Dialog>
    <Dialog open={!!editing} onOpenChange={o => !o && setEditing(null)}><DialogContent className="ws-dialog max-h-[90dvh] max-w-xl overflow-y-auto">{editing && <EditForm key={editing.id} file={editing} leads={leads} deliveries={deliveries} onDone={() => { setEditing(null); refresh(); }} />}</DialogContent></Dialog>
    <AlertDialog open={!!removing} onOpenChange={o => !o && !busy && setRemoving(null)}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>Poistetaanko tiedosto?</AlertDialogTitle><AlertDialogDescription>”{removing?.name}” poistetaan pysyvästi kaikista näkymistä. Poistoa ei voi perua. Poisto kirjataan muutoshistoriaan.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel disabled={busy}>Peruuta</AlertDialogCancel><AlertDialogAction disabled={busy} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={e => { e.preventDefault(); confirmRemove(); }}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Poista tiedosto</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </section>;
}

function AddForm({ scope, leads, deliveries, defaultGroup, onDone }: { scope: FileScope; leads: FileLink[]; deliveries: FileLink[]; defaultGroup: FileGroup; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [group, setGroup] = useState<string>(defaultGroup);
  const [lead, setLead] = useState(scope.leadId ?? '');
  const [delivery, setDelivery] = useState(scope.deliveryId ?? '');
  const [busy, setBusy] = useState(false); const [current, setCurrent] = useState(''); const [over, setOver] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const valid = files.filter(f => !fileProblem(f));
  // The list is read before the input is cleared: a state updater that reads the input later finds it empty.
  const pick = (list: FileList | null) => { const picked = Array.from(list ?? []); if (!picked.length) return; setFiles(prev => mergePicked(prev, picked)); setErrors([]); };
  const fixedCard = !!(scope.leadId || scope.deliveryId);
  const save = async () => {
    if (!valid.length) { setErrors(['Valitse ainakin yksi tiedosto, joka voidaan lisätä.']); input.current?.focus(); return; }
    setBusy(true); const failed: File[] = []; const messages: string[] = [];
    for (const f of valid) {
      setCurrent(f.name);
      try { await addFile(f, { category: group as FileGroup, organizationId: scope.organizationId, leadId: lead || null, deliveryId: delivery || null }); }
      catch (e) { failed.push(f); messages.push(`${f.name}: ${fileErrorText(e)}`); }
    }
    setBusy(false); setCurrent('');
    const ok = valid.length - failed.length;
    if (ok) toast.success(ok === 1 ? 'Tiedosto lisätty.' : `${ok} tiedostoa lisätty.`);
    if (failed.length) { setFiles(failed); setErrors(messages); } else onDone();
  };
  return <>
    <DialogHeader><DialogTitle>Lisää tiedosto</DialogTitle><DialogDescription>Enintään 25 Mt / tiedosto. {FILE_TYPES_TEXT}. Tiedosto tallentuu vain työtilan henkilöstön nähtäväksi, eikä sitä lähetetä asiakkaalle.</DialogDescription></DialogHeader>
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); save(); }}>
      <div className={`space-y-2 rounded-md border border-dashed p-3 ${over ? 'border-primary bg-primary/5' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); if (!busy) pick(e.dataTransfer.files); }}>
        <Label htmlFor="cf-files">Tiedostot</Label>
        <input id="cf-files" ref={input} type="file" multiple accept={ACCEPT} className="sr-only" disabled={busy} onChange={e => { pick(e.target.files); e.target.value = ''; }} />
        <div className="flex flex-wrap items-center gap-3"><Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}><FolderOpen className="mr-2 h-4 w-4" />Valitse tiedostot</Button><span role="status" className="text-sm text-muted-foreground">{files.length === 0 ? 'Ei valittuja tiedostoja. Voit myös raahata tiedostot tähän.' : files.length === 1 ? '1 tiedosto valittu' : `${files.length} tiedostoa valittu`}</span></div>
      </div>
      {files.length > 0 && <ul className="divide-y rounded-md border text-sm">{files.map((f, i) => { const p = fileProblem(f); return <li key={`${f.name}-${i}`} className="flex items-start gap-2 p-2"><div className="min-w-0 flex-1"><p className="break-all">{f.name} <span className="text-xs text-muted-foreground">· {fileSize(f.size)}</span></p>{p && <p role="alert" className="text-xs text-destructive">Ei lisätä: {p}</p>}</div>{busy && current === f.name && <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-label="Tallennetaan" />}<Button type="button" size="icon" variant="ghost" className="h-7 w-7 shrink-0" disabled={busy} aria-label={`Poista valinnasta: ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button></li>; })}</ul>}
      <Pick id="cf-group" label="Ryhmä" value={group} onChange={setGroup} options={FILE_GROUPS.map(g => [g[0], g[1]] as [string, string])} />
      {!fixedCard && leads.length > 0 && <Pick id="cf-lead" label="Liitä myyntityöhön (valinnainen)" value={lead} onChange={setLead} options={withCurrent(leads, null, '')} />}
      {!fixedCard && deliveries.length > 0 && <Pick id="cf-delivery" label="Liitä koulutukseen (valinnainen)" value={delivery} onChange={setDelivery} options={withCurrent(deliveries, null, '')} />}
      {group === 'osallistujat' && <p className="text-xs text-muted-foreground">Osallistujalistoissa on henkilötietoja. Lisää vain tarpeellinen ja poista, kun sitä ei enää tarvita.</p>}
      {errors.length > 0 && <ul role="alert" className="space-y-1 text-sm text-destructive">{errors.map(m => <li key={m}>{m}</li>)}</ul>}
      <DialogFooter><Button type="submit" disabled={busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}{busy ? `Tallennetaan${current ? `: ${current}` : '…'}` : saveLabel(valid.length)}</Button></DialogFooter>
    </form>
  </>;
}

function EditForm({ file, leads, deliveries, onDone }: { file: CustomerFile; leads: FileLink[]; deliveries: FileLink[]; onDone: () => void }) {
  const [name, setName] = useState(file.name);
  const [group, setGroup] = useState(file.category);
  const [lead, setLead] = useState(file.lead_id ?? '');
  const [delivery, setDelivery] = useState(file.delivery_id ?? '');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const save = async () => {
    if (!name.trim()) { setError('Anna tiedostolle nimi.'); document.getElementById('cf-name')?.focus(); return; }
    if (!file.organization_id && !lead && !delivery) { setError('Tiedoston pitää kuulua asiakkaalle, myyntityölle tai koulutukselle.'); return; }
    setBusy(true); setError('');
    try { await updateFile(file.id, { name: name.trim(), category: group, leadId: lead || null, deliveryId: delivery || null }); toast.success('Tiedoston tiedot tallennettu.'); onDone(); }
    catch (e) { setError(fileErrorText(e)); }
    finally { setBusy(false); }
  };
  return <>
    <DialogHeader><DialogTitle>Muokkaa tiedoston tietoja</DialogTitle><DialogDescription>Itse tiedosto ei muutu. Nykyinen ryhmä: {groupLabel(file.category)}.</DialogDescription></DialogHeader>
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); save(); }}>
      <div className="space-y-1"><Label htmlFor="cf-name">Nimi</Label><Input id="cf-name" maxLength={200} value={name} onChange={e => setName(e.target.value)} /></div>
      <Pick id="cf-egroup" label="Ryhmä" value={group} onChange={setGroup} options={FILE_GROUPS.map(g => [g[0], g[1]] as [string, string])} />
      {(leads.length > 0 || file.lead_id) && <Pick id="cf-elead" label="Myyntityö" value={lead} onChange={setLead} options={withCurrent(leads, file.lead_id, 'Nykyinen myyntityö')} />}
      {(deliveries.length > 0 || file.delivery_id) && <Pick id="cf-edelivery" label="Koulutus" value={delivery} onChange={setDelivery} options={withCurrent(deliveries, file.delivery_id, 'Nykyinen koulutus')} />}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter><Button type="submit" disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Tallenna</Button></DialogFooter>
    </form>
  </>;
}
