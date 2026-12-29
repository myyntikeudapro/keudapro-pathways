import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { supabase } from '@/integrations/supabase/client';
import { billingError, helsinkiDay, manualInvoiceGaps } from '@/lib/contractBilling';
import { StepButton } from './StepButton';

/** invoice: mark invoiced or paid with the Netvisor number and date. revert: back to not invoiced (admin, reason). void: void the recorded number (admin, reason). */
export type BillingAsk = { kind: 'invoice' | 'revert' | 'void'; installmentId: string; version: number; label: string; status?: 'laskutettu' | 'maksettu'; invoiceNumber?: string | null };

const TEXT = {
  invoice: { title: 'Merkitse erä laskutetuksi', action: 'Merkitse laskutetuksi', help: 'Kirjaa Netvisorissa tehdyn laskun numero ja päivä. Sama laskunumero ei kelpaa kahdelle erälle.' },
  revert: { title: 'Palauta erä tilaan Ei laskutettu', action: 'Palauta erä', help: 'Palautus kirjataan lokiin syyn kanssa.' },
  void: { title: 'Mitätöi laskunumero', action: 'Mitätöi laskunumero', help: 'Mitätöity numero jää historiaan syyn kanssa. Vasta mitätöinnin jälkeen erän voi laskuttaa uudelleen.' },
};

export function InstallmentBillingDialog({ ask, onClose, onDone }: { ask: BillingAsk | null; onClose: () => void; onDone?: () => Promise<unknown> | void }) {
  const qc = useQueryClient();
  const [number, setNumber] = useState(''); const [date, setDate] = useState(''); const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [command, setCommand] = useState<{ fingerprint: string; key: string } | null>(null);
  useEffect(() => { if (ask) { setNumber(''); setDate(helsinkiDay(new Date())); setReason(''); setError(''); setCommand(null); } }, [ask?.kind, ask?.installmentId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ask) return null;
  const t = TEXT[ask.kind];
  const gaps = ask.kind === 'invoice' ? manualInvoiceGaps(number, date) : reason.trim() ? [] : ['Kirjoita syy.'];
  async function run() {
    if (!ask) return;
    const fingerprint = JSON.stringify([ask, number.trim(), date, reason.trim()]);
    // The same key is reused when the same request is repeated, so a retry never writes twice.
    const key = command?.fingerprint === fingerprint ? command.key : crypto.randomUUID();
    setCommand({ fingerprint, key }); setBusy(true); setError('');
    try {
      const db = supabase as any;
      const { error: e } = ask.kind === 'void'
        ? await db.rpc('crm_void_installment_invoice', { p_installment_id: ask.installmentId, p_reason: reason.trim(), p_expected_version: ask.version, p_op_key: key })
        : await db.rpc('crm_set_installment_billing', { p_installment_id: ask.installmentId, p_status: ask.kind === 'revert' ? 'ei_laskutettu' : ask.status ?? 'laskutettu', p_expected_version: ask.version, p_op_key: key,
          p_invoice_number: ask.kind === 'invoice' ? number.trim() : null, p_invoice_date: ask.kind === 'invoice' ? date : null, p_reason: ask.kind === 'revert' ? reason.trim() : null });
      if (e) throw e;
      await Promise.all(['production_data', 'customer_register', 'billing_plan', 'flow_board'].map(k => qc.invalidateQueries({ queryKey: [k] })));
      await onDone?.();
      onClose();
    } catch (e) { setError(billingError(e)); }
    finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={o => { if (!o && !busy) onClose(); }}>
    <DialogContent>
      <DialogHeader><DialogTitle>{t.title}</DialogTitle><DialogDescription>{ask.label}. {t.help}</DialogDescription></DialogHeader>
      {ask.kind === 'invoice' ? <div className="grid gap-3 sm:grid-cols-2">
        <div><Label htmlFor="manual-invoice-number">Netvisorin laskunumero</Label><Input id="manual-invoice-number" inputMode="numeric" autoComplete="off" value={number} onChange={e => setNumber(e.target.value)} /></div>
        <div><Label htmlFor="manual-invoice-date">Laskun päivä</Label><Input id="manual-invoice-date" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
        {ask.status === 'maksettu' && <p className="text-sm text-muted-foreground sm:col-span-2">Erä merkitään samalla maksetuksi.</p>}
      </div> : <div className="space-y-2">
        {ask.invoiceNumber && <p className="text-sm">{ask.kind === 'revert'
          ? `Laskunumero ${ask.invoiceNumber} jää voimaan. Erä ei avaudu Netvisor-siirtoon eikä uuteen laskutukseen ennen kuin numero mitätöidään erikseen.`
          : `Mitätöitävä laskunumero: ${ask.invoiceNumber}.`}</p>}
        <div><Label htmlFor="manual-invoice-reason">Syy</Label><Textarea id="manual-invoice-reason" rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></div>
      </div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter className="flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={onClose}>Peruuta</Button><StepButton busy={busy} missing={gaps} variant={ask.kind === 'invoice' ? 'default' : 'destructive'} onRun={run}>{t.action}</StepButton></DialogFooter>
    </DialogContent>
  </Dialog>;
}
