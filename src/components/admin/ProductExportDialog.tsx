import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Choice } from './CrmWorkspace';
import { catalogDb as db } from './catalogData';
import { fiDate, type Product, type ProductFilter } from '@/lib/productRegister';
import type { ProductLists } from '@/lib/productClassification';
import { downloadProductExport, exportProducts, makeProductExport, productExportTable, readExportRows, type ExportFormat, type ExportScope } from '@/lib/productExport';

export function ProductExportDialog({ onClose, filter, criteria, count, total }: { onClose: () => void; filter: ProductFilter; criteria: string; count: number; total: number }) {
  const [scope, setScope] = useState<ExportScope>('filtered');
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [ready, setReady] = useState<{ blob: Blob; name: string; count: number } | null>(null);
  const reset = () => { setReady(null); setError(''); };
  const prepare = async () => {
    setBusy(true); setError(''); setReady(null);
    try {
      const [products, categories, focusAreas] = await Promise.all(['cat_products', 'cat_categories', 'cat_focus_areas'].map(table => readExportRows<any>((from, to) => db.from(table).select('*').order('id').range(from, to))));
      const now = new Date(); const rows = exportProducts(products as Product[], scope, filter, now);
      const lists: ProductLists = { categories, focusAreas, lineTypes: [] };
      const blob = await makeProductExport(format, productExportTable(rows, lists, now), scope === 'all' ? 'Kaikki tuotteet, myös arkistoidut. Ei suodattimia.' : criteria, now);
      setReady({ blob, name: `keudapro-tuoteluettelo-${scope === 'all' ? 'kaikki' : 'rajattu'}-${fiDate(now.toISOString()).replace(/\./g, '-')}.${format}`, count: rows.length });
    } catch { setError('Tiedostoa ei voitu muodostaa. Tarkista yhteys ja rajaus ja yritä uudelleen. Tyhjää tai osittaista tiedostoa ei ladata.'); }
    finally { setBusy(false); }
  };
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="sm:max-w-lg">
    <DialogHeader><DialogTitle>Vie tuoteluettelo</DialogTitle><DialogDescription>Valitse listauksen rajaus ja tiedostomuoto. Tuotteiden tiedot eivät muutu.</DialogDescription></DialogHeader>
    <fieldset disabled={busy} className="space-y-4">
      <Choice label="Listauksen rajaus" value={scope} onChange={v => { setScope(v as ExportScope); reset(); }} options={[[ 'filtered', `Nykyisillä suodattimilla (${count})` ], ['all', `Kaikki tuotteet, myös arkistoidut (${total})`]]} />
      <div className="rounded-lg border border-l-4 border-l-keuda-blue bg-ws-tint p-3 text-sm"><p className="font-medium text-keuda-navy-section">Listaukseen tulevat tuotteet</p><p className="mt-1 break-words text-muted-foreground">{scope === 'all' ? 'Kaikki tuotteet, myös arkistoidut. Nykyisiä suodattimia ei käytetä.' : criteria}</p></div>
      <Choice label="Tiedostomuoto" value={format} onChange={v => { setFormat(v as ExportFormat); reset(); }} options={[[ 'xlsx', 'Excel (.xlsx)' ], ['pdf', 'PDF (.pdf)'], ['csv', 'CSV (.csv)']]} />
      <p className="text-xs text-muted-foreground">Mukana ovat tuotekoodi, nimi, luokittelu, laskuttaja, ajantasaisuus sekä kuvaukset, kesto ja hintatieto. Excelissä ja CSV:ssä jokainen tuote on oma rivinsä. PDF sisältää tuotteiden tiedot luettavana listauksena.</p>
    </fieldset>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {ready && <p role="status" className="text-sm font-medium text-primary">Tiedosto valmis: {ready.count} tuotetta. Lataa tiedosto laitteellesi.</p>}
    <DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>Sulje</Button>
      {ready ? <Button onClick={() => { void downloadProductExport(ready.blob, ready.name).catch(() => setError('Lataus ei onnistunut. Kokeile uudelleen.')); }}><Download className="mr-2 h-4 w-4" />Lataa tiedosto</Button> : <Button disabled={busy} onClick={() => { void prepare(); }}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{busy ? 'Muodostetaan…' : 'Muodosta tiedosto'}</Button>}
    </DialogFooter>
  </DialogContent></Dialog>;
}
