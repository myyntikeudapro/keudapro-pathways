import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Choice } from '@/components/admin/CrmWorkspace';
import { ListExport } from '@/components/admin/ListExport';
import { OfferingRegistrations } from '@/components/admin/CatalogRegistrations';
import { dateTime, money } from '@/lib/crm';
import { OFFERING_STATUS, latestVersion, priceVersionFor } from '@/lib/catalog';
import { catalogDb as db, type CatalogAct, type CatalogData } from './catalogData';

/**
 * Offerings (dated runs) with their price versions. With `productId` the list and the add form are
 * limited to that product (product card); without it every workspace product is shown (offerings tab).
 * Website entries never get offerings, so they are not offered as a choice.
 */
export function CatalogOfferings({ d, act, productId }: { d: CatalogData; act: CatalogAct; productId?: string }) {
  const [o, setO] = useState({ product_id: productId ?? '', starts: '', ends: '', closes: '', location: '', capacity: '12', price: productId ? String(latestVersion(d.prices, productId)?.unit_price ?? '') : '' });
  const [adding, setAdding] = useState(false);
  const productName = (id: string) => d.products.find(x => x.id === id)?.name ?? '–';
  const rows = [...d.offerings].filter(x => !productId || x.product_id === productId).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const choices = d.products.filter(x => x.listing_kind === 'catalog' && x.status !== 'arkistoitu').map(x => [x.id, x.name] as [string, string]);

  const addOffering = (e: FormEvent) => {
    e.preventDefault();
    act.mutate(async () => {
      const choice = priceVersionFor(d.prices, o.product_id, Number(o.price || 0));
      let versionId: string;
      if ('reuse' in choice) versionId = choice.reuse.id;
      else {
        const r = await db.from('cat_price_versions').insert({ product_id: o.product_id, version_no: choice.create, unit_price: Number(o.price || 0), vat_basis: 'koulutus_veroton', valid_from: new Date().toISOString().slice(0, 10) }).select('id').single();
        if (r.error) return r; versionId = r.data.id;
      }
      const starts = new Date(o.starts).toISOString();
      return db.from('cat_offerings').insert({ product_id: o.product_id, price_version_id: versionId, starts_at: starts, ends_at: new Date(o.ends).toISOString(), location: o.location || null, reg_opens_at: new Date().toISOString(), reg_closes_at: o.closes ? new Date(o.closes).toISOString() : new Date(Date.parse(starts) - 86_400_000).toISOString(), capacity: Number(o.capacity) });
    }, { onSuccess: () => setAdding(false) });
  };

  const canAdd = productId ? choices.some(([id]) => id === productId) : choices.length > 0;
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-muted-foreground">{rows.length === 0 ? 'Ei vielä koulutuskertoja.' : `${rows.length} koulutuskertaa`}</p>
      <div className="flex flex-wrap gap-2">{rows.length > 0 && <ListExport title="Toteutuskerrat" headers={['Tuote', 'Alkaa', 'Päättyy', 'Paikka', 'Paikkoja', 'Hinta € (alv 0 %)', 'Ilmoittautuminen päättyy', 'Tila']} criteria={`${productId ? `Tuote ${productName(productId)}` : 'Kaikki tuotteet'}: ${rows.length} toteutuskertaa.`} rows={() => rows.map(x => { const v = d.prices.find(pv => pv.id === x.price_version_id); return [productName(x.product_id), dateTime(x.starts_at), dateTime(x.ends_at), x.location ?? 'Paikka avoinna', x.capacity, v ? Number(v.unit_price).toLocaleString('fi-FI', { minimumFractionDigits: 2 }) : '', dateTime(x.reg_closes_at), OFFERING_STATUS.find(s => s[0] === x.status)?.[1] ?? x.status]; })} />}{canAdd && !adding && <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>Lisää koulutuskerta</Button>}</div>
    </div>
    {!canAdd && !productId && <p className="text-sm text-muted-foreground">Koulutuskerta tehdään työtilassa perustetulle tuotteelle. Lisää ensin tuote Tuotteet-välilehdellä.</p>}
    <ul className="divide-y text-sm">{rows.map(x => { const v = d.prices.find(pv => pv.id === x.price_version_id); return <li key={x.id} className="grid items-end gap-2 py-3 sm:grid-cols-[1fr_12rem]">
      <span><strong>{productName(x.product_id)}</strong> · {dateTime(x.starts_at)}–{dateTime(x.ends_at)}<span className="block text-xs text-muted-foreground">{x.location ?? 'Paikka avoinna'} · {x.capacity} paikkaa · {v ? `${money(v.unit_price)} (v${v.version_no})` : ''} · ilmoittautuminen päättyy {dateTime(x.reg_closes_at)}</span>{x.status === 'julkaistu' && <Badge variant="outline" className="mt-1">Näkyy sivulla</Badge>}</span>
      <Choice label="Tila" value={x.status} onChange={s => act.mutate(() => db.from('cat_offerings').update({ status: s }).eq('id', x.id))} options={OFFERING_STATUS} />
      <div className="sm:col-span-2"><OfferingRegistrations offering={x} /></div></li>; })}</ul>
    {adding && <form className="grid gap-2 rounded-md border bg-muted/30 p-3 sm:grid-cols-3" onSubmit={addOffering}>
      {!productId && <Choice label="Tuote" value={o.product_id} onChange={v => setO({ ...o, product_id: v, price: String(latestVersion(d.prices, v)?.unit_price ?? '') })} options={choices} />}
      <label className="text-xs">Alkaa<Input type="datetime-local" value={o.starts} onChange={e => setO({ ...o, starts: e.target.value })} required /></label>
      <label className="text-xs">Päättyy<Input type="datetime-local" value={o.ends} onChange={e => setO({ ...o, ends: e.target.value })} required /></label>
      <label className="text-xs">Ilmoittautuminen päättyy (oletus vrk ennen)<Input type="datetime-local" value={o.closes} onChange={e => setO({ ...o, closes: e.target.value })} /></label>
      <label className="text-xs">Paikka<Input value={o.location} onChange={e => setO({ ...o, location: e.target.value })} placeholder="Esim. Mäntsälä tai Teams" /></label>
      <label className="text-xs">Paikkoja<Input type="number" min={1} value={o.capacity} onChange={e => setO({ ...o, capacity: e.target.value })} required /></label>
      <label className="text-xs">Hinta € (alv 0 %)<Input type="number" min={0} step="0.01" value={o.price} onChange={e => setO({ ...o, price: e.target.value })} required /></label>
      <div className="flex flex-wrap gap-2 self-end sm:col-span-2"><Button variant="secondary" disabled={!o.product_id || act.isPending}>Tallenna koulutuskerta (luonnos)</Button><Button type="button" variant="ghost" onClick={() => setAdding(false)}>Peruuta</Button></div>
    </form>}
    <p className="text-xs text-muted-foreground">Kun koulutuskerta julkaistaan, sen hinta lukittuu. Uusi hinta tekee automaattisesti uuden hintaversion.</p>
  </div>;
}
