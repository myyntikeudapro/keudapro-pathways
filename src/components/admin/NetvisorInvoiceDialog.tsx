import { Fragment, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert, Loader2, Send, UserPlus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { StepButton } from './StepButton';
import { NetvisorProductPanel } from './NetvisorProductPanel';
import { fiRate } from '@/lib/vatRates';
import { projectNo } from '@/lib/crm';
import { TRANSFER_CLOSED_TEXT, actionResultText, blockerText, cents, customerBlockerText, transferStateText, type NetvisorActionResult, type NetvisorPreview } from '@/lib/netvisorInvoice';

const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fi-FI');
async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('netvisor-invoice', { body });
  if (error) throw error;
  return data as T;
}

/** Shows exactly the invoice that would go to Netvisor for one billing installment. Sending is admin-only and never repeats. */
export function NetvisorInvoiceDialog({ installmentId, onClose }: { installmentId: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [customerKey, setCustomerKey] = useState('');
  const [addressKey, setAddressKey] = useState('');
  /** VAT rate picked for each invoice line; null means every line keeps the order's rate. */
  const [lineVat, setLineVat] = useState<number[] | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const preview = useQuery({ queryKey: ['netvisor_invoice', installmentId, customerKey, addressKey, lineVat?.join('|') ?? ''], placeholderData: prev => prev, enabled: !!installmentId, staleTime: 0, gcTime: 0, retry: false,
    queryFn: () => call<NetvisorPreview>({ action: 'preview', installmentId, ...(customerKey ? { customerKey } : {}), ...(addressKey ? { addressKey } : {}), ...(lineVat ? { lineVat } : {}) }) });
  const refresh = () => Promise.all(['production_data', 'customer_register', 'billing_plan', 'flow_board', 'netvisor_transfers', 'netvisor_invoice'].map(k => qc.invalidateQueries({ queryKey: [k] })));
  const act = useMutation({
    mutationFn: (body: Record<string, unknown>) => call<NetvisorActionResult>(body),
    onSuccess: async (r) => { setResult(actionResultText(r)); await refresh(); },
    onError: () => setResult({ ok: false, text: 'Toimintoa ei voitu käynnistää. Yritä uudelleen.' }),
  });
  const close = () => { if (act.isPending) return; setResult(null); setCustomerKey(''); setAddressKey(''); setLineVat(null); onClose(); };
  const PRODUCT_GAPS = ['NO_PRODUCT_CODE', 'NETVISOR_PRODUCT_NOT_FOUND', 'NETVISOR_PRODUCT_CODE_TAKEN'];
  const cc = preview.data?.transfer ? null : preview.data?.customerCreate;
  const p = preview.data; const i = p?.invoice; const t = p?.transfer;
  const gaps = p ? [...p.blockers.map(b => blockerText(b, p)), ...(p.transferOpen ? [] : [TRANSFER_CLOSED_TEXT])] : [];
  return <Dialog open={!!installmentId} onOpenChange={o => { if (!o) close(); }}>
    <DialogContent className="max-h-[90vh] w-[calc(100%-1.5rem)] max-w-3xl overflow-y-auto">
      <DialogHeader><DialogTitle>Netvisor-lasku {projectNo(i?.projectNumber)}</DialogTitle>
        <DialogDescription>Esikatselu näyttää laskun sellaisena kuin se siirtyisi. Lasku saapuu Netvisoriin lähettämättömänä: se tarkistetaan ja lähetetään asiakkaalle Netvisorissa.</DialogDescription></DialogHeader>
      {preview.isPending && <p role="status" className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Muodostetaan laskua ja tarkistetaan Netvisorista…</p>}
      {(preview.isError || (p && !i)) && <p role="alert" className="text-sm text-destructive">Laskun esikatselua ei voitu muodostaa. Yritä uudelleen.</p>}
      {p && i && <div className="space-y-4 text-sm">
        {p.environment === 'test' && <p className="rounded-lg border border-l-4 border-l-keuda-blue bg-ws-tint p-3 text-muted-foreground">Yhteys on Netvisorin testiyritykseen ({p.organisation}). Asiakas ja tuotteet tarkistetaan sieltä.</p>}
        {t && <p role="status" className={`flex items-start gap-2 rounded-lg border p-3 ${transferStateText(t).tone === 'ok' ? 'border-primary/40 bg-primary/5' : 'border-destructive/40 bg-destructive/5 text-destructive'}`}>{transferStateText(t).tone === 'ok' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />}<span>{transferStateText(t).text}</span></p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1"><h3 className="font-semibold text-keuda-blue">Maksaja</h3><p className="break-words font-medium">{i.customer.name}</p><p>Y-tunnus: {i.customer.businessId ?? 'puuttuu'}</p><p>Verkkolaskuosoite: {i.customer.einvoiceAddress || 'ei tallennettu'}</p><p>Välittäjätunnus: {i.customer.einvoiceOperator || 'ei tallennettu'}</p>
            {i.customer.netvisorKey ? <p className="text-muted-foreground">Netvisorin asiakas: {i.customer.netvisorCode} · {i.customer.netvisorName}</p> : !t && <p className="text-muted-foreground">Netvisorin asiakasta ei ole vielä tunnistettu.</p>}
            {p.candidates.length > 1 && <div><label htmlFor="nv-customer" className="text-xs text-muted-foreground">Laskutettava asiakas Netvisorissa</label><select id="nv-customer" className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2" value={customerKey || i.customer.netvisorKey || ''} onChange={e => { setResult(null); setCustomerKey(e.target.value); }}><option value="">Valitse asiakas</option>{p.candidates.map(c => <option key={c.key} value={c.key}>{c.code} · {c.name}</option>)}</select></div>}
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1"><dt className="text-muted-foreground">Projekti</dt><dd>{projectNo(i.projectNumber) ?? 'puuttuu'}{i.installmentCount > 1 ? ` · erä ${i.seq}/${i.installmentCount}` : ''}</dd>
            <dt className="text-muted-foreground">Laskun päivä</dt><dd>{day(i.date)}</dd><dt className="text-muted-foreground">Maksuehto</dt><dd>{i.paymentTermDays} päivää netto</dd><dt className="text-muted-foreground">Eräpäivä</dt><dd>{day(i.dueDate)}</dd>
            <dt className="text-muted-foreground">Viitteemme</dt><dd>{i.ourReference || '–'}</dd><dt className="text-muted-foreground">Viitteenne</dt><dd className="break-words">{i.yourReference || '–'}</dd>
            <dt className="text-muted-foreground">Viitenumero</dt><dd>{t?.reference ?? 'annetaan siirrossa'}</dd></dl>
        </div>
        {cc && <section aria-labelledby="nv-new-customer" className="space-y-2 rounded-lg border border-l-4 border-l-keuda-blue bg-ws-tint p-3">
          <h3 id="nv-new-customer" className="font-semibold text-keuda-blue">Asiakasta ei ole vielä Netvisorissa</h3>
          <p className="text-muted-foreground">Asiakas perustetaan Netvisoriin näillä asiakaskortin tiedoilla ennen laskun siirtoa. Asiakasnumeron antaa Netvisor. Verkkolaskuosoite ja välittäjätunnus siirtyvät asiakaskortilta, jos ne on tallennettu. Muut laskutusasetukset tarkistetaan Netvisorissa.</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1"><dt className="text-muted-foreground">Nimi</dt><dd className="break-words">{cc.draft.name || 'puuttuu'}</dd><dt className="text-muted-foreground">Y-tunnus</dt><dd>{cc.draft.businessId ?? 'puuttuu'}</dd>
            <dt className="text-muted-foreground">Laskutusosoite</dt><dd className="break-words">{cc.draft.street ? `${cc.draft.street}, ${cc.draft.postalCode} ${cc.draft.city}` : 'puuttuu'}</dd><dt className="text-muted-foreground">Verkkolaskuosoite</dt><dd>{cc.draft.einvoiceAddress || 'ei tallennettu'}</dd><dt className="text-muted-foreground">Välittäjätunnus</dt><dd>{cc.draft.einvoiceOperator || 'ei tallennettu'}</dd></dl>
          {cc.addresses.length > 1 && <div><label htmlFor="nv-address" className="text-xs text-muted-foreground">Laskutusosoite</label><select id="nv-address" className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2" value={addressKey} onChange={e => { setResult(null); setAddressKey(e.target.value); }}><option value="">Valitse osoite</option>{cc.addresses.map(a => <option key={a.key} value={a.key}>{a.label}: {a.street}, {a.postalCode} {a.city}</option>)}</select></div>}
          {cc.pending && <p role="status" className="text-destructive">Aiempi perustaminen jäi kesken. Uusi yritys tarkistaa ensin Netvisorista, syntyikö asiakas.</p>}
          {p.isAdmin ? <div className="flex flex-wrap gap-2"><StepButton variant="outline" busy={act.isPending || preview.isFetching} missing={[...cc.blockers.map(customerBlockerText), ...(p.transferOpen ? [] : [TRANSFER_CLOSED_TEXT])]} onRun={() => act.mutate({ action: 'createCustomer', installmentId, hash: cc.hash, ...(addressKey ? { addressKey } : {}) })}><UserPlus className="mr-2 h-4 w-4" />Perusta asiakas Netvisoriin</StepButton></div>
            : <p className="text-xs text-muted-foreground">Asiakkaan perustaa pääkäyttäjä.</p>}
        </section>}
        <div className="overflow-x-auto"><table className="w-full min-w-[32rem] text-left"><thead><tr className="border-b text-xs text-muted-foreground"><th className="py-2 pr-2">Tuotekoodi</th><th className="pr-2">Kuvaus</th><th className="pr-2 text-right">Määrä</th><th className="pr-2 text-right">À (alv 0 %)</th><th className="pr-2">ALV</th><th className="text-right">Yhteensä (alv 0 %)</th></tr></thead>
          <tbody>{i.lines.map((l, n) => <tr key={n} className="border-b align-top"><td className="py-2 pr-2">{l.productCode ?? <span className="text-destructive">puuttuu</span>}{p.products?.find(x => x.code === l.productCode)?.name && <span className="block max-w-[12rem] break-words text-xs text-muted-foreground">Netvisorissa: {p.products.find(x => x.code === l.productCode)!.name}</span>}</td><td className="break-words pr-2">{l.description}</td><td className="pr-2 text-right tabular-nums">{l.quantity.toLocaleString('fi-FI')}</td><td className="whitespace-nowrap pr-2 text-right tabular-nums">{Number.isFinite(l.unitNetCents) ? cents(l.unitNetCents) : '–'}</td><td className="pr-2">{t ? fiRate(l.vatRate) : <select aria-label={`ALV-kanta rivillä ${n + 1}`} className="h-9 rounded-md border border-input bg-background px-1" value={String(l.vatRate)} disabled={preview.isFetching || act.isPending} onChange={e => { setResult(null); setLineVat(i.lines.map((x, k) => k === n ? Number(e.target.value) : x.vatRate)); }}>{[...new Set([...i.vatRates, l.vatRate])].map(r => <option key={r} value={String(r)}>{fiRate(r)}</option>)}</select>}</td><td className="whitespace-nowrap text-right tabular-nums">{Number.isFinite(l.netCents) ? cents(l.netCents) : '–'}</td></tr>)}</tbody></table></div>
        <dl className="ml-auto grid w-fit grid-cols-[auto_auto] gap-x-6 gap-y-1 text-right tabular-nums"><dt className="text-muted-foreground">Veroton</dt><dd>{cents(i.netCents)}</dd>{i.vat.map(v => <Fragment key={v.rate}><dt className="text-muted-foreground">ALV {fiRate(v.rate)}{i.vat.length > 1 ? ` summasta ${cents(v.netCents)}` : ''}</dt><dd>{cents(v.vatCents)}</dd></Fragment>)}<dt className="font-semibold">Yhteensä</dt><dd className="font-semibold">{cents(i.grossCents)}</dd></dl>
        {!t && lineVat && <p className="text-muted-foreground">ALV-kanta on vaihdettu tälle laskulle. Yleinen kanta on oletus: käytä muuta kantaa vain, kun myynti kuuluu siihen Verohallinnon ohjeen mukaan.</p>}
        {!t && i.productId && p.blockers.some(b => PRODUCT_GAPS.includes(b)) && <NetvisorProductPanel productId={i.productId} auto />}
        {!t && p.blockers.length > 0 && <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-destructive"><p className="font-semibold">Ennen siirtoa pitää korjata:</p><ul className="mt-1 list-disc space-y-0.5 pl-5">{p.blockers.map(b => <li key={b} className="break-words">{blockerText(b, p)}</li>)}</ul></div>}
        {!t && !p.transferOpen && <p className="text-muted-foreground">{TRANSFER_CLOSED_TEXT}</p>}
        {result && <p role="status" className={`flex items-start gap-2 ${result.ok ? 'text-primary' : 'text-destructive'}`}>{result.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />}<span>{result.text}</span></p>}
      </div>}
      <DialogFooter className="flex-wrap gap-2"><Button variant="outline" disabled={act.isPending} onClick={close}>Sulje</Button>
        {p?.isAdmin && t && t.state !== 'verified' && <>
          <Button variant="outline" disabled={act.isPending} onClick={() => act.mutate({ action: 'reconcile', transferId: t.id })}>Tarkista Netvisorista</Button>
          <Button variant="outline" disabled={act.isPending} onClick={() => { if (window.confirm('Erä vapautetaan vain, jos Netvisorissa ei ole laskua tällä viitteellä. Jatketaanko?')) act.mutate({ action: 'release', transferId: t.id }); }}>Vapauta erä</Button></>}
        {p?.isAdmin && i && !t && <StepButton busy={act.isPending || preview.isFetching} missing={gaps} onRun={() => act.mutate({ action: 'transfer', installmentId, customerKey: i.customer.netvisorKey, hash: p.hash, expectedVersion: p.version, ...(lineVat ? { lineVat } : {}) })}>{act.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}Siirrä Netvisoriin</StepButton>}
        {p && !p.isAdmin && !t && <p className="basis-full text-right text-xs text-muted-foreground">Laskun siirtää pääkäyttäjä.</p>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
