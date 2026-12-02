import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CheckCircle2 } from 'lucide-react';
import { contractValue, type Contract } from '@/lib/orderReview';
import { APPROVAL_METHODS, approveOfferVersion, versionApprovalErrors, versionContentErrors } from '@/lib/offerVersionApproval';

// Step before order confirmation: a person records how the customer approved this exact version.
export function OfferVersionApproval({ version, busy, run }: { version: { id: string; versionNo: number; contract: Contract }; busy: boolean; run: (fn: () => Promise<unknown>, ok: string) => void }) {
  const c = version.contract;
  const [d, setD] = useState({ startsOn: c.starts_on ?? '', endsOn: c.ends_on ?? '', terms: c.terms ?? '', paymentTerms: c.payment_terms ?? '', method: '', note: '' });
  const set = (k: keyof typeof d) => (e: { target: { value: string } }) => setD(x => ({ ...x, [k]: e.target.value }));
  const blocked = versionContentErrors(c);
  const missing = versionApprovalErrors(d);
  const field = (k: keyof typeof d, label: string, type = 'text', placeholder?: string) => <div className="min-w-0"><label htmlFor={`ova-${k}`} className="text-xs text-muted-foreground">{label}</label><Input id={`ova-${k}`} type={type} value={d[k]} placeholder={placeholder} onChange={set(k)} /></div>;
  return <section aria-label="Asiakkaan hyväksynnän kirjaus" className="space-y-3 rounded-md border border-amber-300 bg-amber-50/60 p-3">
    <h4 className="font-semibold">Vaihe 1/2: Kirjaa asiakkaan hyväksyntä tarjousversiolle {version.versionNo}</h4>
    <p className="text-sm">Tarjous on tallennettu, mutta kukaan ei ole vielä kirjannut, miten asiakas sen hyväksyi. Täydennä puuttuvat sopimustiedot ja hyväksynnän viite. Sen jälkeen tilauksen vahvistuslomake avautuu tähän.</p>
    <div className="space-y-1 border-l-2 border-border pl-3 text-sm">
      <p className="whitespace-pre-wrap break-words">{c.content || 'Sisältö puuttuu'}</p>
      <p className="whitespace-pre-wrap break-words">{contractValue('lines', c.lines)}</p>
      <p>Yhteensä {c.amount.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € (alv 0 %) · {contractValue('vat_basis', c.vat_basis)} · Laskutustapa: {contractValue('billing_mode', c.billing_mode)}</p>
    </div>
    {blocked.length > 0 ? <p role="alert" className="text-sm text-destructive">Tarjousversiosta puuttuu: {blocked.join(', ')}. Tuo tarjous uudelleen korjattuna; tätä versiota ei voi hyväksyä.</p> : <>
      <div className="grid gap-3 sm:grid-cols-2">
        {field('startsOn', 'Koulutus alkaa', 'date')}{field('endsOn', 'Koulutus päättyy', 'date')}
        {field('terms', 'Sopimusehdot', 'text', 'esim. KeudaPRO:n yleiset sopimusehdot')}{field('paymentTerms', 'Maksuehto', 'text', 'esim. 14 päivää netto')}
        <div className="min-w-0"><label htmlFor="ova-method" className="text-xs text-muted-foreground">Miten asiakas hyväksyi</label><select id="ova-method" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={d.method} onChange={set('method')}><option value="">Valitse</option>{APPROVAL_METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        {field('note', 'Hyväksynnän viite ja päiväys', 'text', 'esim. Emilia Pesosen sähköposti 26.11.2026')}
      </div>
      <p className="text-xs text-muted-foreground">Hyväksynnän jälkeen tätä versiota ei voi enää muuttaa. Kirjaus ei vahvista tilausta, laskuta eikä lähetä viestejä.</p>
      {missing.length > 0 && <p className="text-xs text-muted-foreground">Puuttuu: {missing.join(', ')}</p>}
      <Button disabled={busy || missing.length > 0} onClick={() => run(() => approveOfferVersion(supabase as any, version.id, d), 'Asiakkaan hyväksyntä kirjattu. Vahvista tilaus seuraavaksi.')}><CheckCircle2 className="mr-2 h-4 w-4" />Kirjaa asiakkaan hyväksyntä</Button>
    </>}
  </section>;
}
