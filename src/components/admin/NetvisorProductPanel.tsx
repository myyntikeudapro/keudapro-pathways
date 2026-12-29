import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert, Info, Loader2, PackagePlus, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { StepButton } from './StepButton';
import { TRANSFER_CLOSED_TEXT, actionResultText, type NetvisorActionResult } from '@/lib/netvisorInvoice';
import { productBlockerText, productStateText, type ProductStatus } from '@/lib/netvisorProduct';
import { fiRate } from '@/lib/vatRates';

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('netvisor-invoice', { body });
  if (error) throw error;
  return data as T;
}

/**
 * One product's code against Netvisor: is the code free, already there, or in another product's use. An admin approves
 * the proposed number, confirms an existing Netvisor product as the same one, or creates the product in Netvisor.
 * `auto` checks as soon as the panel shows (invoice preview); otherwise a person starts the check (product card).
 */
export function NetvisorProductPanel({ productId, auto = false }: { productId: string; auto?: boolean }) {
  const qc = useQueryClient();
  const [asked, setAsked] = useState(auto);
  const [group, setGroup] = useState('');
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const status = useQuery({ queryKey: ['netvisor_product', productId], enabled: asked, staleTime: 0, gcTime: 0, retry: false, queryFn: () => call<ProductStatus>({ action: 'productStatus', productId }) });
  const s = status.data;
  useEffect(() => { if (s?.create) setGroup(g => g || s.create!.draft.group); }, [s?.create?.hash]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = useMutation({
    mutationFn: (body: Record<string, unknown>) => call<NetvisorActionResult>(body),
    onSuccess: async (r) => { setResult(actionResultText(r)); await Promise.all(['netvisor_product', 'netvisor_invoice', 'cat_admin', 'cat_product_refs'].map(k => qc.invalidateQueries({ queryKey: [k] }))); },
    onError: () => setResult({ ok: false, text: 'Toimintoa ei voitu käynnistää. Yritä uudelleen.' }),
  });
  const busy = act.isPending || status.isFetching;
  const t = s?.state ? productStateText(s) : null;
  const Icon = t?.tone === 'ok' ? CheckCircle2 : t?.tone === 'info' ? Info : CircleAlert;
  const gid = `nv-group-${productId}`;
  return <section aria-label="Tuotekoodi ja Netvisor" className="space-y-2 rounded-lg border border-l-4 border-l-keuda-blue bg-ws-tint p-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold text-keuda-blue">Tuotekoodi ja Netvisor{s?.product ? ` · ${s.product.code ?? 'ei koodia'}` : ''}</h3>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setResult(null); if (asked) status.refetch(); else setAsked(true); }}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}Tarkista Netvisorista</Button>
    </div>
    {!asked && <p className="text-muted-foreground">Tarkistus kertoo, onko koodi Netvisorissa vapaa, jo käytössä tällä tuotteella vai toisen nimikkeen käytössä. Uuden numeron hyväksyy pääkäyttäjä.</p>}
    {status.isError && <p role="alert" className="text-destructive">Tarkistusta ei voitu tehdä. Yritä uudelleen.</p>}
    {s?.outcome === 'not_found' && <p role="alert" className="text-destructive">Tuotetta ei löytynyt.</p>}
    {s && t && <>
      <p role="status" className={`flex items-start gap-2 ${t.tone === 'warn' ? 'text-destructive' : ''}`}><Icon className={`mt-0.5 h-4 w-4 shrink-0 ${t.tone === 'ok' ? 'text-primary' : ''}`} /><span className="break-words">{t.text}</span></p>
      {s.environment === 'test' && s.state !== 'unavailable' && <p className="text-xs text-muted-foreground">Tarkistettu Netvisorin testiyrityksestä ({s.organisation}). Tarkistus toistuu laskun esikatselussa.</p>}
      {(s.proposal || s.linkOffer) && (s.isAdmin ? <div className="flex flex-wrap gap-2">
        {s.proposal && <Button type="button" size="sm" disabled={busy} onClick={() => act.mutate({ action: 'assignCode', productId, code: s.proposal, expected: s.product?.code ?? '' })}>{s.product?.code ? `Vaihda koodiksi ${s.proposal}` : `Hyväksy koodi ${s.proposal}`}</Button>}
        {s.linkOffer && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { if (window.confirm(`Vahvistatko, että Netvisorin nimike ”${s.linkOffer!.name}” on sama tuote? Netvisoriin ei kirjoiteta mitään, ja laskut käyttävät jatkossa tätä nimikettä.`)) act.mutate({ action: 'linkProduct', productId, hash: s.linkOffer!.hash }); }}>Sama tuote, käytä Netvisorin nimikettä</Button>}
      </div> : <p className="text-xs text-muted-foreground">Koodin hyväksyy pääkäyttäjä.</p>)}
      {s.create && <div className="space-y-2 border-t pt-2">
        <p className="text-muted-foreground">Tuote perustetaan Netvisoriin näillä tiedoilla. Hinta tulee laskulta, ja kirjanpidon tilit tarkistetaan Netvisorissa.</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1"><dt className="text-muted-foreground">Tuotekoodi</dt><dd>{s.create.draft.code}</dd><dt className="text-muted-foreground">Nimi</dt><dd className="break-words">{s.create.draft.name || 'puuttuu'}</dd>
          <dt className="text-muted-foreground">Yksikkö</dt><dd>{s.create.draft.unit}</dd><dt className="text-muted-foreground">Oletus-ALV</dt><dd>{fiRate(s.create.draft.vatRate)}</dd></dl>
        <div className="max-w-sm space-y-1"><Label htmlFor={gid}>Tuoteryhmä Netvisorissa</Label><Input id={gid} maxLength={50} value={group} disabled={!s.isAdmin} placeholder="Esim. Korttikoulutukset" onChange={e => setGroup(e.target.value)} /></div>
        {s.create.pending && <p role="status" className="text-destructive">Aiempi perustaminen jäi kesken. Uusi yritys tarkistaa ensin Netvisorista, syntyikö tuote.</p>}
        {s.isAdmin ? <div className="flex flex-wrap gap-2"><StepButton type="button" size="sm" variant="outline" busy={busy}
          missing={[...s.create.blockers.filter(b => b !== 'NO_GROUP').map(productBlockerText), ...(group.trim() ? [] : [{ label: productBlockerText('NO_GROUP'), focus: gid }]), ...(s.transferOpen ? [] : [TRANSFER_CLOSED_TEXT])]}
          onRun={() => act.mutate({ action: 'createProduct', productId, group: group.trim(), hash: s.create!.hash })}><PackagePlus className="mr-2 h-4 w-4" />Perusta tuote Netvisoriin</StepButton></div>
          : <p className="text-xs text-muted-foreground">Tuotteen perustaa pääkäyttäjä.</p>}
      </div>}
    </>}
    {result && <p role="status" className={`flex items-start gap-2 ${result.ok ? 'text-primary' : 'text-destructive'}`}>{result.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />}<span>{result.text}</span></p>}
  </section>;
}
