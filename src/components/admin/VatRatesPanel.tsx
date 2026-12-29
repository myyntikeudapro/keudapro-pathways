import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert, ExternalLink, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { rateLabel, vatCheckDue, vatCheckText, type VatCheckResult, type VatCheckRow, type VatRateRow } from '@/lib/vatRates';

const VERO_URL = 'https://www.vero.fi/yritykset-ja-yhteisot/verot-ja-maksut/arvonlisaverotus/arvonlisaveroprosentit/';
const fiDay = (iso: string) => new Date(iso).toLocaleDateString('fi-FI', { timeZone: 'Europe/Helsinki' });

/** VAT rates selectable on invoice lines, with the yearly reminder to compare them with the Tax Administration's page. */
export function VatRatesPanel({ isAdmin, now }: { isAdmin: boolean; now: Date }) {
  const qc = useQueryClient();
  const [result, setResult] = useState<VatCheckResult | null>(null);
  const autoChecked = useRef(false);
  const q = useQuery({ queryKey: ['vat_rates'], queryFn: async () => {
    const [rates, checks] = await Promise.all([
      supabase.from('crm_vat_rates').select('rate,kind,active').eq('active', true).order('rate', { ascending: false }),
      supabase.from('crm_vat_rate_checks').select('checked_at,differs,applied').order('checked_at', { ascending: false }).limit(5),
    ]);
    if (rates.error || checks.error) throw rates.error ?? checks.error;
    return { rates: (rates.data ?? []).map(r => ({ ...r, rate: Number(r.rate) })) as VatRateRow[], checks: (checks.data ?? []) as VatCheckRow[] };
  } });
  const act = useMutation({
    mutationFn: async (body: Record<string, unknown>) => { const { data, error } = await supabase.functions.invoke('vat-rates', { body }); if (error) throw error; return data as VatCheckResult; },
    onSuccess: async (r) => { setResult(r); await qc.invalidateQueries({ queryKey: ['vat_rates'] }); await qc.invalidateQueries({ queryKey: ['netvisor_invoice'] }); },
    onError: () => setResult({ outcome: 'failed' }),
  });
  // Check once on the first admin visit in the new year (or the first-ever visit), never by a polling schedule.
  // A changed or unreadable page stays visible for the person to decide: nothing is applied automatically.
  const dueInfo = q.data ? vatCheckDue(q.data.checks, now) : null;
  useEffect(() => {
    if (isAdmin && dueInfo && ['never', 'new_year'].includes(dueInfo.reason ?? '') && !autoChecked.current) {
      autoChecked.current = true; act.mutate({ action: 'check' });
    }
  }, [isAdmin, dueInfo?.reason]); // eslint-disable-line react-hooks/exhaustive-deps
  if (q.isPending) return null;
  if (q.isError) return <p role="alert" className="text-sm text-destructive">Verokantoja ei voitu lukea.</p>;
  const due = vatCheckDue(q.data.checks, now);
  const text = result ? vatCheckText(result) : null;
  const reason = due.reason === 'never' ? 'Verokantoja ei ole vielä verrattu Verohallinnon tietoihin.'
    : due.reason === 'new_year' ? `Vuosi ${due.year} on alkanut: tarkista, että verokannat ovat ennallaan.`
    : due.reason === 'differs' ? 'Viime tarkistuksessa Verohallinnon sivulla oli eri verokannat kuin työtilassa.' : null;
  return <section aria-label="ALV-kannat" className={`space-y-2 rounded-xl border bg-card p-4 text-sm shadow-card ${due.due ? 'border-l-4 border-l-amber-500' : ''}`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold text-keuda-blue">ALV-kannat</h3>
      {isAdmin && <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => { setResult(null); act.mutate({ action: 'check' }); }}>{act.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Tarkista Verohallinnosta</Button>}
    </div>
    <p>Laskuilla käytetään oletuksena yleistä kantaa. Laskun esikatselussa riville voi valita toisen voimassa olevan kannan: <span className="font-medium">{q.data.rates.map(rateLabel).join(', ')}</span>.</p>
    <p className="text-muted-foreground">{due.last ? `Verrattu Verohallinnon sivuun viimeksi ${fiDay(due.last.checked_at)}.` : ''} {reason} <a className="inline-flex items-center gap-1 underline" href={VERO_URL} target="_blank" rel="noreferrer">Verohallinnon verokantasivu<ExternalLink className="h-3 w-3" aria-hidden /></a></p>
    {due.due && !isAdmin && <p className="text-xs text-muted-foreground">Tarkistuksen tekee pääkäyttäjä.</p>}
    {text && <p role="status" className={`flex items-start gap-2 ${text.ok ? 'text-primary' : 'text-destructive'}`}>{text.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />}<span>{text.text}</span></p>}
    {isAdmin && result?.outcome === 'differs' && result.hash && <Button size="sm" disabled={act.isPending} onClick={() => { if (window.confirm(`Päivitetäänkö työtilan verokannoiksi ${result.found?.map(rateLabel).join(', ')}? Muutos koskee uusia laskuja; jo siirrettyjä laskuja ei muuteta.`)) act.mutate({ action: 'apply', hash: result.hash }); }}>Päivitä työtilan verokannat</Button>}
  </section>;
}
