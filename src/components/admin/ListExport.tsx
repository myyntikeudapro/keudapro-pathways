import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EXPORT_FORMATS, downloadListExport, exportFileName, makeListExport, type ExportFormat } from '@/lib/listExport';

/** The one export tool of every workspace list: the rows the list shows now, as Excel, PDF or CSV. Never changes data. */
export function ListExport({ title, headers, rows, criteria, size = 'sm', className }: { title: string; headers: string[]; rows: () => unknown[][] | Promise<unknown[][]>; criteria?: string; size?: 'sm' | 'default'; className?: string }) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [ready, setReady] = useState<{ blob: Blob; name: string; count: number } | null>(null);
  const reset = () => { setReady(null); setError(''); };
  const prepare = async () => {
    setBusy(true); reset();
    try {
      const now = new Date(); const table = (await rows()).map(r => r.map(c => c === null || c === undefined ? '' : String(c)));
      if (!table.length) { setError('Listassa ei ole rivejä tällä rajauksella. Tyhjää tiedostoa ei muodosteta.'); return; }
      setReady({ blob: await makeListExport(format, { title, headers, rows: table, criteria }, now), name: exportFileName(title, format, now), count: table.length });
    } catch { setError('Tiedostoa ei voitu muodostaa. Yritä uudelleen. Tyhjää tai osittaista tiedostoa ei ladata.'); }
    finally { setBusy(false); }
  };
  return <>
    <Button type="button" variant="outline" size={size} className={className} onClick={() => { reset(); setOpen(true); }}><Download className="mr-2 h-4 w-4" />Vie listaus</Button>
    <Dialog open={open} onOpenChange={v => { if (!busy) setOpen(v); }}><DialogContent className="sm:max-w-md">
      <DialogHeader><DialogTitle>Vie listaus: {title}</DialogTitle><DialogDescription>Tiedostoon tulevat listan rivit nykyisellä haulla ja rajauksella. Tiedot eivät muutu.</DialogDescription></DialogHeader>
      {criteria && <p className="break-words rounded-lg border border-l-4 border-l-keuda-blue bg-ws-tint p-3 text-sm text-muted-foreground">{criteria}</p>}
      <fieldset disabled={busy} className="space-y-2"><legend className="text-xs font-medium text-muted-foreground">Tiedostomuoto</legend>
        <div className="grid gap-2 sm:grid-cols-3">{EXPORT_FORMATS.map(([value, label]) => <label key={value} className={`flex cursor-pointer items-center gap-2 rounded-md border p-2.5 text-sm ${format === value ? 'border-primary bg-primary/5' : 'bg-background'}`}><input type="radio" name={`export-format-${title}`} className="h-4 w-4 accent-primary" checked={format === value} onChange={() => { setFormat(value); reset(); }} />{label}</label>)}</div>
      </fieldset>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {ready && <p role="status" className="text-sm font-medium text-primary">Tiedosto valmis: {ready.count.toLocaleString('fi-FI')} riviä. Lataa tiedosto laitteellesi.</p>}
      <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Sulje</Button>
        {ready ? <Button onClick={() => { void downloadListExport(ready.blob, ready.name).catch(() => setError('Lataus ei onnistunut. Kokeile uudelleen.')); }}><Download className="mr-2 h-4 w-4" />Lataa tiedosto</Button> : <Button disabled={busy} onClick={() => { void prepare(); }}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{busy ? 'Muodostetaan…' : 'Muodosta tiedosto'}</Button>}
      </DialogFooter>
    </DialogContent></Dialog>
  </>;
}
