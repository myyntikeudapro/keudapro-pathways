import { StepButton } from './StepButton';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Save, Trash2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { useBillingPlan } from '@/hooks/useBillingPlan';
import { BILLING_MODES, billingError, billingMarkNeeds, contractBilling, installmentErrors, type BillingInstallment, type BillingMode, type BillingSnapshot } from '@/lib/contractBilling';
import { useAuth } from '@/hooks/useAuth';
import { InstallmentBillingDialog, type BillingAsk } from './InstallmentBillingDialog';
import { money, projectNo } from '@/lib/crm';
import { PAYMENT_LABEL } from '@/lib/productionStatus';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { NetvisorInvoiceDialog } from './NetvisorInvoiceDialog';
import { transferStateText, type NetvisorTransferRow } from '@/lib/netvisorInvoice';

export function BillingPlanPanel({ orderId, projectNumber }: { orderId: string; projectNumber?: number | null }) {
  const query = useBillingPlan(orderId);
  if (query.isPending) return <p role="status">Ladataan sopimuslaskutusta…</p>;
  if (query.isError) return <p role="alert" className="text-sm text-destructive">Sopimuslaskutusta ei voitu lukea.</p>;
  return <BillingPlanForm key={`${orderId}:${query.data.plan?.version ?? 0}`} snapshot={query.data} projectNumber={projectNumber} reload={() => query.refetch()} />;
}
function BillingPlanForm({ snapshot: s, projectNumber, reload }: { snapshot: BillingSnapshot; projectNumber?: number | null; reload: () => Promise<unknown> }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<BillingMode | ''>(s.plan?.mode ?? '');
  const [rows, setRows] = useState(s.plan?.mode === 'installments' ? s.installments.map(i => ({ amount: String(i.amount), due_on: i.due_on })) : [{ amount: String(s.order.total_net), due_on: s.order.starts_on ?? '' }]);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [result, setResult] = useState('');
  const [command, setCommand] = useState<{ fingerprint: string; key: string } | null>(null);
  const [invoiceFor, setInvoiceFor] = useState<string | null>(null);
  const { isAdmin } = useAuth();
  const [ask, setAsk] = useState<BillingAsk | null>(null);
  const day = (d?: string | null) => (d ? d.split('-').reverse().map(Number).join('.') : '');
  /** Leaving "ei laskutettu" asks for the Netvisor invoice number and date; going back asks an admin for a reason. */
  function change(i: BillingInstallment, status: string) {
    const need = billingMarkNeeds(i, status, isAdmin); const version = s.plan?.version ?? 0; const label = `${projectNo(projectNumber) ?? ''} Erä ${i.seq} · ${money(i.amount)}`.trim();
    if (need === 'invoice') setAsk({ kind: 'invoice', installmentId: i.id, version, label, status: status as 'laskutettu' | 'maksettu' });
    else if (need === 'reason') setAsk({ kind: 'revert', installmentId: i.id, version, label, invoiceNumber: i.invoice_source === 'manual' ? i.invoice_number : null });
    else if (need === 'admin') setError('Vain pääkäyttäjä voi palauttaa erän tilaan Ei laskutettu.');
    else run('payment', i.id, status);
  }
  const transfers = useQuery({ queryKey: ['netvisor_transfers', s.order.id], queryFn: async () => { const { data, error } = await supabase.from('crm_netvisor_transfers').select('id,installment_id,state,reference,netvisor_key,netvisor_invoice_number,last_error,created_at,verified_at,environment').eq('order_id', s.order.id); if (error) throw error; return data as (NetvisorTransferRow & { installment_id: string })[]; } });
  const saved = contractBilling(s.order, s.plan, s.installments, new Date(), s.cancelled);
  const input = rows.map(r => ({ amount: Number(r.amount.replace(',', '.')), due_on: r.due_on }));
  const selected = mode === 'installments' ? input : [];
  const errors = installmentErrors(s.order, mode, selected);
  const sum = selected.reduce((a, r) => a + (Number.isFinite(r.amount) ? r.amount : 0), 0);
  const locked = s.installments.some(i => i.payment_status !== 'ei_laskutettu');
  async function run(kind: 'save' | 'payment', installmentId?: string, status?: string) {
    const fingerprint = JSON.stringify([kind, mode, selected, installmentId, status, s.plan?.version ?? 0]);
    const op = command?.fingerprint === fingerprint ? command.key : crypto.randomUUID();
    setCommand({ fingerprint, key: op }); setBusy(true); setError('');
    try {
      const response = kind === 'save' ? await supabase.rpc('crm_save_billing_plan', { p_order_id: s.order.id, p_mode: mode, p_installments: selected, p_expected_version: s.plan?.version ?? 0, p_op_key: op })
        : await supabase.rpc('crm_set_installment_payment', { p_installment_id: installmentId ?? '', p_status: status ?? '', p_expected_version: s.plan?.version ?? 0, p_op_key: op });
      if (response.error) throw response.error;
      setResult('Tallennettu.');
      await Promise.all([qc.invalidateQueries({ queryKey: ['production_data'] }), qc.invalidateQueries({ queryKey: ['customer_register'] }), qc.invalidateQueries({ queryKey: ['billing_plan'] }), qc.invalidateQueries({ queryKey: ['flow_board'] })]);
      await reload();
    } catch (e) { setError(billingError(e)); }
    finally { setBusy(false); }
  }
  return <section aria-label="Sopimuslaskutus" className="space-y-4 border-t py-4">
    <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="text-lg font-semibold text-keuda-blue">Sopimuslaskutus {projectNo(projectNumber)}</h3><span className="text-sm font-semibold">Tilaus {money(s.order.total_net)} (alv 0 %)</span></div>
    <p className={saved.state === 'review' ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>{saved.label}</p>
    {s.plan && <div className="space-y-2"><p className="text-sm font-medium">Tallennettu: {BILLING_MODES[s.plan.mode]} · versio {s.plan.version}</p>
      {saved.rows.map(i => <div key={i.id} className="grid items-center gap-2 border-b py-2 sm:grid-cols-[2rem_1fr_1fr_minmax(12rem,2fr)]"><span className="text-sm">{i.seq}.</span><span className="text-sm">{i.due_on}</span><span className="text-sm tabular-nums">{money(i.amount)}</span><div><label htmlFor={`payment-${i.id}`} className="text-xs text-muted-foreground">Erän maksutila (käsin)</label><select id={`payment-${i.id}`} className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm" value={i.payment_status} disabled={busy} onChange={e => change(i, e.target.value)}>{Object.entries(PAYMENT_LABEL).map(([value, label]) => <option key={value} value={value} disabled={value !== 'ei_laskutettu' ? (i.due_on > s.today || saved.state === 'review' || s.cancelled) : (!isAdmin && i.payment_status !== 'ei_laskutettu')}>{label}</option>)}</select>{!isAdmin && i.payment_status !== 'ei_laskutettu' && <p className="mt-1 text-xs text-muted-foreground">Palautuksen tilaan Ei laskutettu tekee pääkäyttäjä.</p>}</div>
        <div className="space-y-1 text-xs sm:col-span-4">{i.invoice_number ? <p>Netvisorin lasku <span className="font-semibold tabular-nums">{i.invoice_number}</span>{i.invoice_date ? ` · ${day(i.invoice_date)}` : ''} · {i.invoice_source === 'manual' ? 'kirjattu käsin' : 'työtilan Netvisor-siirrosta'}</p> : i.payment_status !== 'ei_laskutettu' && <p className="text-muted-foreground">Laskunumeroa ei ole kirjattu.</p>}
          {i.payment_status === 'ei_laskutettu' && i.invoice_number && i.invoice_source === 'manual' && <div className="flex flex-wrap items-center gap-2"><p className="text-destructive">Laskunumero on yhä voimassa: erää ei voi laskuttaa uudelleen eikä siirtää Netvisoriin ennen kuin numero mitätöidään.</p>{isAdmin ? <Button size="sm" variant="outline" onClick={() => setAsk({ kind: 'void', installmentId: i.id, version: s.plan?.version ?? 0, label: `Erä ${i.seq} · ${money(i.amount)}`, invoiceNumber: i.invoice_number })}>Mitätöi laskunumero</Button> : <span className="text-muted-foreground">Mitätöinnin tekee pääkäyttäjä.</span>}</div>}
          {i.voided_invoices?.map(v => <p key={v.voided_at} className="text-muted-foreground">Mitätöity laskunumero {v.invoice_number} ({day(v.invoice_date)}): {v.void_reason}</p>)}</div>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-4">{(() => { const t = transfers.data?.find(x => x.installment_id === i.id); const st = t && transferStateText(t); return st ? <span className={`text-xs ${st.tone === 'ok' ? 'text-primary' : 'text-destructive'}`}>{st.text}</span> : null; })()}<Button size="sm" variant="outline" className="ml-auto" onClick={() => setInvoiceFor(i.id)}><FileText className="mr-2 h-4 w-4" />Netvisor-lasku</Button></div></div>)}
      <NetvisorInvoiceDialog installmentId={invoiceFor} onClose={() => setInvoiceFor(null)} />
      <InstallmentBillingDialog ask={ask} onClose={() => setAsk(null)} onDone={reload} />
    </div>}
    {locked ? <p className="text-sm text-muted-foreground">Erissä on käsin tehtyjä laskutusmerkintöjä. Suunnitelmaa ei voi korvata.</p> : <>
      <div><label htmlFor={`billing-mode-${s.order.id}`} className="text-sm font-medium">Sopimuksen laskutustapa</label><select id={`billing-mode-${s.order.id}`} className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={mode} onChange={e => setMode(e.target.value as BillingMode | '')}><option value="">Laskutustapa vahvistamatta</option>{Object.entries(BILLING_MODES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
      {mode === 'installments' ? <div className="space-y-2">{rows.map((r, i) => <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] items-end gap-2"><div><label htmlFor={`amount-${s.order.id}-${i}`} className="text-xs text-muted-foreground">Erä {i + 1} € (alv 0 %)</label><Input id={`amount-${s.order.id}-${i}`} inputMode="decimal" value={r.amount} onChange={e => setRows(rows.map((x, j) => j === i ? { ...x, amount: e.target.value } : x))} /></div><div><label htmlFor={`date-${s.order.id}-${i}`} className="text-xs text-muted-foreground">Erä {i + 1} laskutuspäivä</label><Input id={`date-${s.order.id}-${i}`} type="date" value={r.due_on} onChange={e => setRows(rows.map((x, j) => j === i ? { ...x, due_on: e.target.value } : x))} /></div><Button size="icon" variant="ghost" title="Poista erä" aria-label={`Poista erä ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button></div>)}<Button variant="outline" size="sm" onClick={() => setRows([...rows, { amount: '', due_on: '' }])}><Plus className="mr-2 h-4 w-4" />Lisää laskutuserä</Button><p className="text-sm">Erät yhteensä {money(sum)} · erotus tilaukseen {money(Math.round((s.order.total_net - sum) * 100) / 100)}</p></div>
        : mode && <p className="text-sm">Laskutuspäivä: {mode === 'start' ? s.order.starts_on : s.order.ends_on} (Helsingin sopimuskalenteri) · {money(s.order.total_net)}</p>}
      {mode && errors.length > 0 && <ul className="list-inside list-disc text-sm text-destructive">{errors.map(e => <li key={e}>{e}</li>)}</ul>}
      <StepButton busy={busy} missing={errors} onRun={() => run('save')}><Save className="mr-2 h-4 w-4" />Vahvista laskutussuunnitelma</StepButton>
    </>}
    {error && <div><p role="alert" className="text-sm text-destructive">{error}</p><Button variant="ghost" size="sm" onClick={() => reload()}><RotateCcw className="mr-2 h-4 w-4" />Lataa tallennettu suunnitelma</Button></div>}
    {result && <p role="status" className="text-sm text-primary">{result}</p>}
  </section>;
}
