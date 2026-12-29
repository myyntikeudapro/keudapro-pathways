import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, CheckCircle2, Copy, Download, ExternalLink, FileUp, ListChecks, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Choice } from './CrmWorkspace';
import { RowActions } from './RowActions';
import { pricingSummary } from '@/lib/productPricing';
import { ProductAddDialog, ProductCardDialog, ReviewBadge, ReviewDialog } from './ProductDialogs';
import { catalogDb as db, personLabel, useProductLists, useTeam, type CatalogAct, type CatalogData } from './catalogData';
import { ProductCsvDialog, ProductListsDialog } from './ProductTools';
import { ProductExportDialog } from './ProductExportDialog';
import { useAuth } from '@/hooks/useAuth';
import { INVOICERS, choiceLabel, focusLabel, sortList } from '@/lib/productClassification';
import {
  PRODUCT_AREAS, STATE_FILTERS, archiveBlock, areaLabel, deleteBlock, fiDate, filterProducts, isArchived, productTotals, productUse, publicationLabel, type Product,
  PRODUCT_CREATION_PAUSED, PRODUCT_CREATION_PAUSED_TEXT, NO_PRODUCT_CODE_TEXT,
} from '@/lib/productRegister';

const AREA_FILTERS: [string, string][] = [['kaikki', 'Kaikki palvelualueet'], ...PRODUCT_AREAS];

/** Product register: totals, filters and the list with its add/edit/copy/archive/delete tools. */
export function ProductRegister({ d, act, me }: { d: CatalogData; act: CatalogAct; me: string }) {
  const [params, setParams] = useSearchParams();
  const team = useTeam();
  const qc = useQueryClient();
  const [now] = useState(() => new Date());
  const lists = useProductLists(); const { isAdmin } = useAuth();
  const [tool, setTool] = useState<'csv' | 'lists' | 'export' | null>(null);
  const [adding, setAdding] = useState(false);
  const [reviewing, setReviewing] = useState<Product | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'delete' | 'archive'; product: Product } | null>(null);
  const set = (patch: Record<string, string | null>) => setParams(prev => {
    const next = new URLSearchParams(prev);
    Object.entries(patch).forEach(([k, v]) => { if (v === null || v === '' || v === 'kaikki') next.delete(k); else next.set(k, v); });
    return next;
  }, { replace: true });
  const filter = { q: params.get('haku') ?? '', area: params.get('palvelu') ?? 'kaikki', state: params.get('tila') ?? 'kaikki', archived: params.get('arkisto') === '1', category: params.get('kategoria') ?? 'kaikki', focus: params.get('karki') ?? 'kaikki' };
  const categoryFilters: [string, string][] = [['kaikki', 'Kaikki kategoriat'], ...sortList(lists.categories).map(c => [c.id, c.name] as [string, string]), ['puuttuu', 'Ei kategoriaa']];
  const focusFilters: [string, string][] = [['kaikki', 'Kaikki kärjet'], ...sortList(lists.focusAreas).map(f => [f.id, focusLabel(f)] as [string, string]), ['puuttuu', 'Kärkeä ei valittu']];
  const categoryName = (id?: string | null) => lists.categories.find(c => c.id === id)?.name;
  const focusOf = (id?: string | null) => lists.focusAreas.find(x => x.id === id);
  const rows = filterProducts(d.products, filter, now);
  const exportCriteria = [filter.archived ? 'Vain arkistoidut tuotteet' : 'Käytössä olevat tuotteet (ei arkistoituja)',
    filter.q.trim() ? `Haku: ${filter.q}` : '',
    filter.area !== 'kaikki' ? `Palvelualue: ${areaLabel(filter.area)}` : '',
    filter.category !== 'kaikki' ? `Kategoria: ${categoryFilters.find(([id]) => id === filter.category)?.[1] ?? filter.category}` : '',
    filter.focus !== 'kaikki' ? `Kärki: ${focusFilters.find(([id]) => id === filter.focus)?.[1] ?? filter.focus}` : '',
    filter.state !== 'kaikki' ? `Tila: ${STATE_FILTERS.find(([id]) => id === filter.state)?.[1] ?? filter.state}` : '',
  ].filter(Boolean).join(' · ');
  const totals = productTotals(d.products, now);
  const archivedCount = d.products.filter(isArchived).length;
  const open = d.products.find(p => p.id === params.get('tuote')) ?? null;
  const filtered = !!filter.q || filter.area !== 'kaikki' || filter.state !== 'kaikki' || filter.category !== 'kaikki' || filter.focus !== 'kaikki';

  const copy = (p: Product) => { const id = crypto.randomUUID(); act.mutate(() => db.rpc('cat_product_copy', { p_id: p.id, p_new_id: id }), { onSuccess: () => { toast.success('Kopio tehty uudeksi luonnokseksi. Tarkista tiedot.'); set({ tuote: id, arkisto: null }); } }); };
  const restore = (p: Product) => act.mutate(() => db.rpc('cat_product_restore', { p_id: p.id }), { onSuccess: () => toast.success('Tuote palautettu luonnokseksi.') });
  const runConfirm = () => {
    if (!confirm) return;
    const { kind, product } = confirm; setConfirm(null);
    if (kind === 'delete') act.mutate(() => db.rpc('cat_product_delete_draft', { p_id: product.id }), { onSuccess: () => { toast.success('Luonnos poistettu.'); if (open?.id === product.id) set({ tuote: null }); } });
    else act.mutate(() => db.rpc('cat_product_archive', { p_id: product.id }), { onSuccess: () => toast.success('Tuote arkistoitu. Löydät sen kohdasta Näytä arkistoidut.') });
  };

  const actions = (p: Product) => {
    const use = productUse(p.id, d.offerings, d.prices, now);
    if (isArchived(p)) return [
      { key: 'open', label: 'Avaa tuotekortti', icon: Pencil, onSelect: () => set({ tuote: p.id }) },
      { key: 'restore', label: 'Palauta arkistosta', icon: ArchiveRestore, onSelect: () => restore(p) },
    ];
    return [
      { key: 'open', label: 'Avaa ja muokkaa', icon: Pencil, onSelect: () => set({ tuote: p.id }) },
      { key: 'review', label: 'Merkitse tarkistetuksi', icon: CheckCircle2, onSelect: () => setReviewing(p) },
      ...(PRODUCT_CREATION_PAUSED ? [] : [{ key: 'copy', label: 'Kopioi uudeksi luonnokseksi', icon: Copy, onSelect: () => copy(p) }]),
      { key: 'archive', label: 'Arkistoi', icon: Archive, onSelect: () => setConfirm({ kind: 'archive', product: p }), blocked: archiveBlock(p, use) },
      { key: 'delete', label: 'Poista luonnos', icon: Trash2, onSelect: () => setConfirm({ kind: 'delete', product: p }), blocked: deleteBlock(p, use), destructive: true },
    ];
  };

  const figure = (label: string, value: number, meta: string, state?: string, risk?: boolean) => {
    const body = <><dt className="text-xs text-muted-foreground">{label}</dt><dd className="flex flex-wrap items-baseline gap-x-2"><span className={`text-2xl font-bold tabular-nums ${risk ? 'text-destructive' : 'text-keuda-navy-section'}`}>{value}</span><span className="text-xs text-muted-foreground">{meta}</span></dd></>;
    return <button type="button" className="block w-full rounded-md px-4 py-3 text-left hover:bg-ws-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary" onClick={() => set({ tila: state ?? null, arkisto: null, palvelu: null, haku: null, kategoria: null, karki: null })}>{body}</button>;
  };

  return <div className="space-y-4">
    <dl aria-label="Tuoteluettelon luvut" className="grid divide-y rounded-xl border bg-card shadow-card sm:grid-cols-3 sm:divide-x sm:divide-y-0">
      {figure('Tuotteita yhteensä', totals.total, archivedCount ? `+ ${archivedCount} arkistossa` : 'Ei arkistoituja')}
      {figure('Tarkistettavaa', totals.toReview, totals.toReview ? `${totals.overdue} vanhentunut · ${totals.unreviewed} ei tarkistettu · ${totals.soon} pian` : 'Kaikki ajan tasalla', 'tarkistettavat', totals.overdue > 0)}
      {figure('Luonnoksia', totals.drafts, totals.drafts ? 'Julkaisemattomia työtilan tuotteita' : 'Ei luonnoksia', 'luonnokset')}
    </dl>

    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0 p-4">
        <CardTitle className="text-base">{filter.archived ? 'Arkistoidut tuotteet' : 'Tuotteet'}</CardTitle>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setTool('export')}><Download className="mr-2 h-4 w-4" />Vie listaus</Button>
          {isAdmin && <Button variant="outline" onClick={() => setTool('lists')}><ListChecks className="mr-2 h-4 w-4" />Listat</Button>}
          <Button variant="outline" disabled={PRODUCT_CREATION_PAUSED} onClick={() => setTool('csv')}><FileUp className="mr-2 h-4 w-4" />Tuo CSV</Button>
          <Button disabled={PRODUCT_CREATION_PAUSED} onClick={() => setAdding(true)}><Plus className="mr-2 h-4 w-4" />Lisää tuote</Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 p-4 pt-0">
        {PRODUCT_CREATION_PAUSED && <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{PRODUCT_CREATION_PAUSED_TEXT}</p>}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_11rem_13rem_13rem_11rem]">
          <div className="space-y-1"><label htmlFor="tuote-haku" className="text-xs font-medium text-muted-foreground">Haku</label>
            <div className="relative"><Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden /><Input id="tuote-haku" className="pl-8" value={filter.q} onChange={e => set({ haku: e.target.value })} placeholder="Nimi, tuotekoodi, kuvaus tai sivun osoite" /></div></div>
          <Choice label="Palvelualue" value={filter.area} onChange={v => set({ palvelu: v })} options={AREA_FILTERS} />
          <Choice label="Kategoria" value={filter.category} onChange={v => set({ kategoria: v })} options={categoryFilters} />
          <Choice label="Kärki" value={filter.focus} onChange={v => set({ karki: v })} options={focusFilters} />
          <Choice label="Tila" value={filter.state} onChange={v => set({ tila: v })} options={STATE_FILTERS} />
        </div>

        {rows.length === 0 ? <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          <p>{filter.archived ? 'Arkistossa ei ole tuotteita.' : filtered ? 'Yksikään tuote ei vastaa hakua tai suodattimia.' : 'Tuoteluettelossa ei ole vielä tuotteita.'}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {filtered && <Button variant="outline" size="sm" onClick={() => set({ haku: null, palvelu: null, tila: null, kategoria: null, karki: null })}>Tyhjennä suodattimet</Button>}
            {!filter.archived && <Button size="sm" disabled={PRODUCT_CREATION_PAUSED} onClick={() => setAdding(true)}><Plus className="mr-2 h-4 w-4" />Lisää tuote</Button>}
          </div>
        </div> : <ul className="divide-y" aria-label="Tuotteet">{rows.map(p => <li key={p.id} className="flex items-start gap-2 py-3">
          <div className="min-w-0 flex-1 space-y-1">
            <button type="button" className="break-words text-left font-semibold text-keuda-navy-section underline-offset-2 hover:underline" onClick={() => set({ tuote: p.id })}>{p.name}</button>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className={p.product_code ? 'font-mono' : 'border-amber-300 bg-amber-50 text-amber-900'}>{p.product_code ?? NO_PRODUCT_CODE_TEXT}</Badge>
              <Badge variant="secondary">{areaLabel(p.service_key)}</Badge>
              {categoryName(p.category_id) && <Badge variant="secondary">{categoryName(p.category_id)}</Badge>}
              {focusOf(p.focus_area_id) && focusOf(p.focus_area_id)!.name !== 'Ei kärki' && <Badge>{focusLabel(focusOf(p.focus_area_id)!)}</Badge>}
              <Badge variant="outline">{publicationLabel(p)}</Badge>
              {!isArchived(p) && <ReviewBadge product={p} now={now} />}
            </div>
            <p className="break-words text-xs text-muted-foreground">
              {p.reviewed_at ? `Tarkistettu ${fiDate(p.reviewed_at)} · ${personLabel(team, p.reviewed_by)}` : 'Ei tarkistettu'}
              {p.price_text ? ` · ${p.price_text}` : ''}
              {' · Vastuu: '}{personLabel(team, p.sales_owner_id)}
              {p.invoicer ? ` · Laskuttaa: ${choiceLabel(INVOICERS, p.invoicer)}` : ''}
              {p.public_path && <> · <a className="inline-flex items-center gap-0.5 underline" href={p.public_path} target="_blank" rel="noreferrer">{p.public_path}<ExternalLink className="h-3 w-3" aria-hidden /></a></>}
            </p>
            <p className="break-words text-xs font-medium text-keuda-navy-section">{pricingSummary(p.pricing_estimate)}</p>
            {p.review_note && <p className="break-words text-xs">Huomio: {p.review_note}</p>}
          </div>
          <RowActions label={p.name} actions={actions(p)} />
        </li>)}</ul>}

        {(archivedCount > 0 || filter.archived) && <Button variant="ghost" size="sm" onClick={() => set({ arkisto: filter.archived ? null : '1', tila: null })}>{filter.archived ? 'Näytä käytössä olevat tuotteet' : `Näytä arkistoidut (${archivedCount})`}</Button>}
      </CardContent>
    </Card>

    <ProductAddDialog open={adding} onOpenChange={setAdding} team={team} me={me} onCreated={id => { void qc.invalidateQueries({ queryKey: ['cat_admin'] }); set({ tuote: id, arkisto: null, tila: null, palvelu: null, haku: null, kategoria: null, karki: null }); }} />
    {tool === 'csv' && <ProductCsvDialog open onOpenChange={o => { if (!o) setTool(null); }} lists={lists} existingNames={d.products.map(p => p.name)} existingCodes={d.products.flatMap(p => (p.product_code ? [p.product_code] : []))} />}
    {tool === 'export' && <ProductExportDialog onClose={() => setTool(null)} filter={filter} criteria={exportCriteria} count={rows.length} total={d.products.length} />}
    {tool === 'lists' && <ProductListsDialog open onOpenChange={o => { if (!o) setTool(null); }} lists={lists} />}
    <ReviewDialog product={reviewing} onClose={() => setReviewing(null)} act={act} />
    {open && <ProductCardDialog product={open} d={d} team={team} act={act} now={now} onClose={() => set({ tuote: null })} onReview={() => setReviewing(open)} />}
    <AlertDialog open={!!confirm} onOpenChange={o => { if (!o) setConfirm(null); }}><AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{confirm?.kind === 'delete' ? 'Poistetaanko luonnos?' : 'Arkistoidaanko tuote?'}</AlertDialogTitle>
        <AlertDialogDescription>{confirm?.kind === 'delete'
          ? `”${confirm.product.name}” poistetaan kokonaan. Poisto jää muutoshistoriaan, mutta tuotetta ei voi palauttaa.`
          : `”${confirm?.product.name}” siirtyy arkistoon ja poistuu luettelon luvuista. Julkaistu kurssisivu sulkeutuu. Voit palauttaa tuotteen arkistosta luonnokseksi.`}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>Peruuta</AlertDialogCancel><AlertDialogAction className={confirm?.kind === 'delete' ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : ''} onClick={runConfirm}>{confirm?.kind === 'delete' ? 'Poista luonnos' : 'Arkistoi'}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </div>;
}
