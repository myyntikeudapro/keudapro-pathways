import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileUp, Loader2, Plus, Save, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { catalogDb as db } from './catalogData';
import { PRODUCT_AREAS, productError } from '@/lib/productRegister';
import { CSV_COLUMNS, csvProducts, listError, sortList, type ListRow, type ProductLists } from '@/lib/productClassification';

type Kind = 'categories' | 'focus_areas' | 'line_types';
type Draft = { name: string; year: string; code: string; sort: string; active: boolean };
const draftOf = (r?: ListRow & { year?: number | null; netvisor_product_code?: string | null }): Draft => ({ name: r?.name ?? '', year: r?.year ? String(r.year) : '', code: r?.netvisor_product_code ?? '', sort: String(r?.sort_order ?? 100), active: r?.active ?? true });
const KINDS: { kind: Kind; tab: string; one: string; intro: string }[] = [
  { kind: 'categories', tab: 'Kategoriat', one: 'kategoria', intro: 'Tuotteen kategoria. Samat otsikot kuin verkkosivun koulutustarjonnassa.' },
  { kind: 'focus_areas', tab: 'Kärjet', one: 'kärki', intro: 'Vuoden painopisteet. Jätä vuosi tyhjäksi, jos rivi ei kuulu tiettyyn vuoteen (esim. Ei kärki).' },
  { kind: 'line_types', tab: 'Laskurivityypit', one: 'rivityyppi', intro: 'Tilausrivin tyyppi ja sen Netvisor-tuotekoodi laskutusta varten.' },
];

/** One row of a maintained list; saved only through cat_list_save (admin). A row is retired with the switch, never deleted. */
function ListRowEditor({ kind, row, one, onSaved }: { kind: Kind; row?: ListRow; one: string; onSaved: () => void }) {
  const [id, setId] = useState(() => row?.id ?? crypto.randomUUID());
  const [f, setF] = useState<Draft>(() => draftOf(row)); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const dirty = JSON.stringify(f) !== JSON.stringify(draftOf(row));
  const label = row ? row.name : `uusi ${one}`;
  const save = async () => {
    const sort = Number(f.sort);
    if (f.name.trim().length < 2) return setError('Nimi puuttuu.');
    if (!Number.isInteger(sort)) return setError('Järjestys on kokonaisluku.');
    if (kind === 'focus_areas' && f.year.trim() && !/^\d{4}$/.test(f.year.trim())) return setError('Vuosi on nelinumeroinen tai tyhjä.');
    setBusy(true); setError('');
    const fields = { name: f.name.trim(), sort_order: sort, active: f.active, ...(kind === 'focus_areas' ? { year: f.year.trim() ? Number(f.year) : null } : {}), ...(kind === 'line_types' ? { netvisor_product_code: f.code.trim() } : {}) };
    const { error: e } = await db.rpc('cat_list_save', { p_list: kind, p_id: id, p_fields: fields });
    setBusy(false);
    if (e) return setError(listError(e.message));
    toast.success(row ? 'Rivi tallennettu.' : 'Rivi lisätty.');
    if (!row) { setF(draftOf()); setId(crypto.randomUUID()); }
    onSaved();
  };
  return <li className="space-y-1 px-3 py-2">
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-[12rem] flex-1 space-y-1"><Label className="text-xs text-muted-foreground" htmlFor={`lr-n-${id}`}>{row ? 'Nimi' : `Uusi ${one}`}</Label><Input id={`lr-n-${id}`} maxLength={120} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
      {kind === 'focus_areas' && <div className="w-24 space-y-1"><Label className="text-xs text-muted-foreground" htmlFor={`lr-y-${id}`}>Vuosi</Label><Input id={`lr-y-${id}`} inputMode="numeric" maxLength={4} value={f.year} onChange={e => setF({ ...f, year: e.target.value })} /></div>}
      {kind === 'line_types' && <div className="w-40 space-y-1"><Label className="text-xs text-muted-foreground" htmlFor={`lr-c-${id}`}>Netvisor-tuotekoodi</Label><Input id={`lr-c-${id}`} maxLength={50} value={f.code} onChange={e => setF({ ...f, code: e.target.value })} /></div>}
      <div className="w-20 space-y-1"><Label className="text-xs text-muted-foreground" htmlFor={`lr-s-${id}`}>Järjestys</Label><Input id={`lr-s-${id}`} inputMode="numeric" value={f.sort} onChange={e => setF({ ...f, sort: e.target.value })} /></div>
      {row && <label className="flex h-10 items-center gap-2 text-sm"><Switch checked={f.active} onCheckedChange={v => setF({ ...f, active: v })} aria-label={`Käytössä: ${label}`} />Käytössä</label>}
      <Button size="sm" className="h-10" variant={row ? 'outline' : 'default'} disabled={busy || !dirty} onClick={() => void save()} aria-label={row ? `Tallenna ${label}` : `Lisää ${one}`}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : row ? <><Save className="mr-1.5 h-4 w-4" />Tallenna</> : <><Plus className="mr-1.5 h-4 w-4" />Lisää</>}</Button>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </li>;
}

/** Admin maintenance of the product register lists: categories, yearly focus areas and billing line types. */
export function ProductListsDialog({ open, onOpenChange, lists }: { open: boolean; onOpenChange: (o: boolean) => void; lists: ProductLists }) {
  const qc = useQueryClient();
  const saved = () => void qc.invalidateQueries({ queryKey: ['cat_lists'] });
  const rows: Record<Kind, ListRow[]> = { categories: lists.categories, focus_areas: lists.focusAreas, line_types: lists.lineTypes };
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="ws-dialog ws-area-content max-h-[90dvh] w-[calc(100vw-1rem)] max-w-3xl overflow-y-auto p-4 sm:p-6">
    <DialogHeader><DialogTitle>Tuoteluettelon listat</DialogTitle><DialogDescription>Listat, joista tuotteen kategoria, kärki ja tilausrivin tyyppi valitaan. Käytöstä poistettu rivi säilyy tuotteilla, joilla se jo on, mutta sitä ei voi enää valita.</DialogDescription></DialogHeader>
    <Tabs defaultValue="categories">
      <TabsList className="h-auto flex-wrap justify-start">{KINDS.map(k => <TabsTrigger key={k.kind} value={k.kind}>{k.tab}</TabsTrigger>)}</TabsList>
      {KINDS.map(k => <TabsContent key={k.kind} value={k.kind} className="space-y-2">
        <p className="text-sm text-muted-foreground">{k.intro}</p>
        <ul className="divide-y rounded-md border" aria-label={k.tab}>
          {sortList(rows[k.kind]).map(r => <ListRowEditor key={`${r.id}-${JSON.stringify(r)}`} kind={k.kind} row={r} one={k.one} onSaved={saved} />)}
          <ListRowEditor kind={k.kind} one={k.one} onSaved={saved} />
        </ul>
      </TabsContent>)}
    </Tabs>
  </DialogContent></Dialog>;
}

/** Reads a picked file as text; Excel's Finnish CSV export is often Windows-1252, so that is the fallback when the bytes are not UTF-8. */
async function fileText(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}
type RowState = 'odottaa' | 'tallennettu' | string;

/** CSV import: the rows are shown for review first and saved as drafts through cat_product_create; rows with errors are left out. */
export function ProductCsvDialog({ open, onOpenChange, lists, existingNames, existingCodes }: { open: boolean; onOpenChange: (o: boolean) => void; lists: ProductLists; existingNames: string[]; existingCodes: string[] }) {
  const qc = useQueryClient();
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [fileError, setFileError] = useState('');
  const [states, setStates] = useState<Record<number, RowState>>({});
  // Names are frozen while this dialog is open, so rows saved in this run are not re-reported as duplicates.
  const [names] = useState(existingNames); const [codes] = useState(existingCodes);
  const parsed = useMemo(() => (text.trim() ? csvProducts(text, lists, PRODUCT_AREAS, names, codes) : null), [text, lists, names, codes]);
  // One id per row and text: pressing the button again after a failure saves each row at most once.
  const ids = useMemo(() => new Map((parsed?.rows ?? []).map(r => [r.line, crypto.randomUUID()])), [parsed]);
  const ok = parsed?.rows.filter(r => !r.errors.length) ?? [];
  const todo = ok.filter(r => states[r.line] !== 'tallennettu');
  const done = ok.length - todo.length;
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (file.size > 2_000_000) return setFileError('Tiedosto on liian suuri (enintään 2 Mt).');
    setFileError(''); setStates({}); setText(await fileText(file));
  };
  const run = async () => {
    setBusy(true);
    for (const r of todo) {
      const { error } = await db.rpc('cat_product_create', { p_id: ids.get(r.line), p_fields: r.fields });
      setStates(s => ({ ...s, [r.line]: error ? productError(error.message) : 'tallennettu' }));
    }
    setBusy(false);
    await Promise.all([qc.invalidateQueries({ queryKey: ['cat_admin'] }), qc.invalidateQueries({ queryKey: ['cat_product_refs'] })]);
  };
  return <Dialog open={open} onOpenChange={o => { if (!busy) onOpenChange(o); }}><DialogContent className="ws-dialog ws-area-content max-h-[90dvh] w-[calc(100vw-1rem)] max-w-3xl overflow-y-auto p-4 sm:p-6">
    <DialogHeader><DialogTitle>Tuo tuotteita CSV-tiedostosta</DialogTitle><DialogDescription>Jokainen rivi tallentuu uutena luonnoksena ja saa tuotekoodin. Mitään ei julkaista. Rivit, joissa on virhe, jäävät tuomatta.</DialogDescription></DialogHeader>
    <div className="space-y-3">
      <div className="rounded-md border border-dashed p-3 text-sm">
        <p className="font-medium">Sarakkeet (otsikkorivillä, järjestys vapaa)</p>
        <p className="mt-1 break-words text-muted-foreground">{CSV_COLUMNS.map(([, l]) => l).join('; ')}</p>
        <p className="mt-1 text-xs text-muted-foreground">Pakolliset: Nimi ja Palvelualue ({PRODUCT_AREAS.map(([, l]) => l).join(', ')}). Kategoria, kärki ja muut valinnat kirjoitetaan samalla nimellä kuin listassa. Erottimeksi käy puolipiste, pilkku tai sarkain.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm"><label className="cursor-pointer"><FileUp className="mr-2 h-4 w-4" />Valitse CSV-tiedosto<input type="file" accept=".csv,text/csv,text/plain" className="sr-only" disabled={busy} onChange={e => void pick(e)} /></label></Button>
        <span className="text-xs text-muted-foreground">tai liitä rivit alle</span>
      </div>
      {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
      <div className="space-y-1"><Label htmlFor="csv-teksti">CSV-rivit</Label><Textarea id="csv-teksti" rows={5} className="font-mono text-xs" disabled={busy} value={text} onChange={e => { setText(e.target.value); setStates({}); }} placeholder={'Nimi;Palvelualue;Kategoria\nTulityökortti;Osaaminen;Korttikoulutukset'} /></div>
      {parsed?.error && <p role="alert" className="text-sm text-destructive">{parsed.error}</p>}
      {parsed && !parsed.error && <>
        <p role="status" className="text-sm">{ok.length} / {parsed.rows.length} riviä voidaan tuoda{parsed.rows.length - ok.length ? ` · ${parsed.rows.length - ok.length} rivillä on virhe` : ''}{done ? ` · ${done} tallennettu` : ''}</p>
        <ul className="max-h-64 divide-y overflow-y-auto rounded-md border text-sm" aria-label="Tuotavat rivit">{parsed.rows.map(r => {
          const st = states[r.line]; const failed = r.errors.length > 0 || (!!st && st !== 'tallennettu');
          return <li key={r.line} className="flex items-start gap-2 px-3 py-2">
            {st === 'tallennettu' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden /> : failed ? <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden /> : <span className="mt-0.5 h-4 w-4 shrink-0" />}
            <div className="min-w-0 flex-1"><p className="break-words"><span className="text-muted-foreground">Rivi {r.line}:</span> {r.name || '(nimi puuttuu)'}</p>
              {r.errors.length > 0 && <p className="break-words text-xs text-destructive">{r.errors.join(' · ')}</p>}
              {st && st !== 'tallennettu' && <p className="break-words text-xs text-destructive">{st}</p>}
              {st === 'tallennettu' && <p className="text-xs text-muted-foreground">Tallennettu luonnoksena</p>}
            </div>
          </li>;
        })}</ul>
      </>}
    </div>
    <DialogFooter>
      <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>{done ? 'Sulje' : 'Peruuta'}</Button>
      <Button disabled={busy || !todo.length} onClick={() => void run()}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}{todo.length ? `Tuo ${todo.length} tuotetta luonnoksina` : done ? 'Kaikki tuotu' : 'Tuo tuotteet'}</Button>
    </DialogFooter>
  </DialogContent></Dialog>;
}
