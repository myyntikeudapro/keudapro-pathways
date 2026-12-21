import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Package, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { money, readAll } from '@/lib/crm';
import { fiDate, productHref, PRODUCT_CREATION_PAUSED, PRODUCT_CREATION_PAUSED_TEXT } from '@/lib/productRegister';
import { salesTaskHref } from '@/lib/workspaceNextStep';
import { historyNet, historySummary, offerOutcome, offerProductError, productMatches, type OfferHistoryRow, type ProductOption } from '@/lib/offerProduct';

const db = supabase as any;
export const offerHistoryKey = (productId: string) => ['product_offer_history', productId];
const useHistory = (productId: string | null) => useQuery({
  queryKey: offerHistoryKey(productId ?? ''), enabled: !!productId,
  queryFn: async () => { const { data, error } = await db.rpc('cat_product_offer_history', { p_product: productId }); if (error) throw error; return (data ?? []) as OfferHistoryRow[]; },
});

/** Earlier offers for one product. Offer prices only; the product's own price versions are shown elsewhere. */
export function OfferHistoryList({ productId, exceptOfferId, detailed, onCopy, busy }: { productId: string; exceptOfferId?: string; detailed?: boolean; onCopy?: (row: OfferHistoryRow) => void; busy?: boolean }) {
  const q = useHistory(productId);
  if (q.isLoading) return <p role="status" className="text-sm text-muted-foreground">Haetaan aiempia tarjouksia…</p>;
  if (q.isError) return <p role="alert" className="text-sm text-destructive">Aiempia tarjouksia ei voitu hakea.</p>;
  const s = historySummary(q.data ?? [], exceptOfferId);
  if (!s.count) return <p className="text-sm text-muted-foreground">{exceptOfferId ? 'Tätä tuotetta ei ole tarjottu aiemmin muille.' : 'Tätä tuotetta ei ole vielä liitetty yhteenkään tarjoukseen.'}</p>;
  return <div className="space-y-2">
    <p className="text-xs text-muted-foreground">Tarjottu {s.count} kertaa, voitettu {s.won}{s.min !== null && <> · {s.min === s.max ? money(s.min) : `${money(s.min)} – ${money(s.max!)}`} (alv 0 %)</>}</p>
    <ul className="divide-y rounded-md border">{s.others.map(r => <li key={r.offer_id} className="space-y-1 p-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 break-words"><span className="font-medium">{r.customer ?? 'Asiakas'}</span> · {fiDate(r.created_at)} · {money(historyNet(r))}</span>
        <span className="flex items-center gap-2"><Badge variant="outline">{offerOutcome(r.status, r.lead_status)}</Badge>
          {onCopy && <Button size="sm" variant="outline" disabled={busy} onClick={() => onCopy(r)}><Copy className="mr-1.5 h-3.5 w-3.5" />Kopioi pohjaksi</Button>}</span>
      </div>
      {detailed && <>
        <p className="text-xs text-muted-foreground">{[r.title, r.participants && `osallistujia ${r.participants}`, r.duration, r.delivery_mode].filter(Boolean).join(' · ')}</p>
        {r.lines.length > 0 && <ul className="text-xs text-muted-foreground">{r.lines.map((l, i) => <li key={i}>{l.description}: {Number(l.quantity)} × {money(Number(l.unit_price))}</li>)}</ul>}
        <Link className="text-xs underline" to={salesTaskHref(r.lead_id, 'offers', r.offer_id)}>Avaa tarjous</Link>
      </>}
    </li>)}</ul>
  </div>;
}

/** The offer's product: pick one from the register or found a draft from this offer. Optional, never changes prices or approval. */
export function OfferProduct({ offer, onSaved }: { offer: { id: string; lead_id: string; title: string; product_id: string | null }; onSaved: () => void }) {
  const qc = useQueryClient();
  const [query, setQuery] = useState(''); const [picking, setPicking] = useState(false); const [busy, setBusy] = useState(false);
  const products = useQuery({ queryKey: ['offer_products'], queryFn: () => readAll<ProductOption>((f, t) => db.from('cat_products').select('id,name,status,listing_kind').order('name').order('id').range(f, t)) });
  const current = products.data?.find(p => p.id === offer.product_id) ?? null;
  const matches = productMatches(products.data ?? [], query);
  const done = (text: string, productId?: string | null) => {
    toast.success(text); setPicking(false); setQuery('');
    qc.invalidateQueries({ queryKey: ['offer_products'] }); qc.invalidateQueries({ queryKey: ['catalog'] });
    for (const id of [offer.product_id, productId]) if (id) qc.invalidateQueries({ queryKey: offerHistoryKey(id) });
    onSaved();
  };
  const call = async (fn: string, args: Record<string, unknown>, text: string, productId?: string | null) => {
    setBusy(true); const { data, error } = await db.rpc(fn, args); setBusy(false);
    if (error) return toast.error(offerProductError(error.message));
    done(text, productId ?? (typeof data === 'string' ? data : null));
  };
  const copy = async (r: OfferHistoryRow) => {
    setBusy(true); const { error } = await db.rpc('crm_copy_offer', { p_offer: r.offer_id, p_lead: offer.lead_id }); setBusy(false);
    if (error) return toast.error('Tarjouksen kopiointi epäonnistui');
    done('Kopio tallennettu tälle asiakkaalle luonnoksena – tarkista sisältö, päivät ja hinta');
  };
  const id = `offer-product-${offer.id}`;
  return <div className="space-y-2 rounded-md border bg-muted/30 p-3" data-testid={id}>
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Package className="h-4 w-4 text-muted-foreground" aria-hidden /><span className="font-medium">Tuote:</span>
      {offer.product_id
        ? <><Link className="underline" to={productHref(offer.product_id)}>{current?.name ?? 'Tuoteluettelon tuote'}</Link>
            {current && current.listing_kind === 'catalog' && current.status === 'luonnos' && <Badge variant="outline">Tuoteaihio</Badge>}
            {!picking && <><Button size="sm" variant="ghost" onClick={() => setPicking(true)}>Vaihda</Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => call('crm_offer_set_product', { p_offer: offer.id, p_product: null }, 'Tuote poistettu tarjoukselta')}>Poista liitos</Button></>}</>
        : <><Badge variant="outline">Ei tuotetta</Badge>{!picking && <Button size="sm" variant="outline" onClick={() => setPicking(true)}>Valitse tai perusta tuote</Button>}</>}
    </div>
    {!offer.product_id && !picking && <p className="text-xs text-muted-foreground">Kun tarjous liitetään tuotteeseen, tuoteluettelosta näkee myöhemmin, mitä samasta aiheesta on tarjottu ja millä hinnalla. Liitos ei muuta tarjouksen hintaa tai sisältöä.</p>}
    {picking && <div className="space-y-2">
      <label htmlFor={`${id}-q`} className="text-xs text-muted-foreground">Hae tuoteluettelosta nimellä</label>
      <Input id={`${id}-q`} value={query} maxLength={200} placeholder="Esim. ruokakurssi" onChange={e => setQuery(e.target.value)} />
      {products.isError && <p role="alert" className="text-sm text-destructive">Tuoteluetteloa ei voitu hakea.</p>}
      {query.trim().length >= 2 && (matches.length
        ? <ul className="divide-y rounded-md border bg-background">{matches.map(p => <li key={p.id}><button type="button" disabled={busy} className="flex w-full items-center justify-between gap-2 p-2 text-left text-sm hover:bg-muted"
            onClick={() => call('crm_offer_set_product', { p_offer: offer.id, p_product: p.id }, 'Tuote liitetty tarjoukseen', p.id)}>
            <span className="min-w-0 break-words">{p.name}</span><span className="shrink-0 text-xs text-muted-foreground">{p.listing_kind === 'site_page' ? 'Verkkosivulla' : p.status === 'julkaistu' ? 'Julkaistu' : 'Luonnos'}</span></button></li>)}</ul>
        : <p className="text-sm text-muted-foreground">Ei osumia tuoteluettelossa.</p>)}
      <div className="flex flex-wrap gap-2">
        {!offer.product_id && !PRODUCT_CREATION_PAUSED && <Button size="sm" variant="outline" disabled={busy} onClick={() => call('crm_offer_create_product_draft', { p_offer: offer.id, p_name: query.trim().length >= 2 && !matches.length ? query.trim() : offer.title }, 'Tuoteaihio perustettu tuoteluetteloon luonnoksena')}>
          <Plus className="mr-1.5 h-4 w-4" />Perusta tuoteaihio tästä tarjouksesta</Button>}
        <Button size="sm" variant="ghost" onClick={() => { setPicking(false); setQuery(''); }}>Peruuta</Button>
      </div>
      {!offer.product_id && PRODUCT_CREATION_PAUSED && <p className="text-xs text-muted-foreground">{PRODUCT_CREATION_PAUSED_TEXT}</p>}
      {!offer.product_id && !PRODUCT_CREATION_PAUSED && <p className="text-xs text-muted-foreground">Aihio saa tarjouksen nimen, kuvauksen, kohderyhmän, keston ja toteutustavan. Se on luonnos: ei näy verkkosivuilla eikä saa hintaa.</p>}
    </div>}
    {offer.product_id && <details><summary className="cursor-pointer text-sm font-medium">Tarjottu aiemmin</summary>
      <div className="pt-2"><OfferHistoryList productId={offer.product_id} exceptOfferId={offer.id} onCopy={copy} busy={busy} /></div></details>}
  </div>;
}
