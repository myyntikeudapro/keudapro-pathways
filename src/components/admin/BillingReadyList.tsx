import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MISSING } from '@/lib/billingQueue';
import type { QueueRow } from '@/lib/productionCenter';
import { ListExport } from './ListExport';
import { NetvisorInvoiceDialog } from './NetvisorInvoiceDialog';
import { InstallmentBillingDialog, type BillingAsk } from './InstallmentBillingDialog';

const Fact = ({ label, value }: { label: string; value: string }) => <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className={value === MISSING ? 'font-medium text-destructive' : 'font-medium tabular-nums'}>{value}</dd></div>;

/** Due installments with what a hand-made Netvisor invoice needs on each row; the row id is the installment. */
export function BillingReadyList({ rows, label, project, ownerName, owner }: { rows: QueueRow[]; label: string; project: (deliveryId: string | null) => string | null; ownerName: (id: string | null) => string; owner: (id: string | null) => ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  const [ask, setAsk] = useState<BillingAsk | null>(null);
  const no = (x: QueueRow) => (x.facts && x.facts.projectNumber !== MISSING ? x.facts.projectNumber : project(x.deliveryId));
  return <section aria-label={label} className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
    {rows.length > 0 && <div className="flex justify-end p-2"><ListExport title={label} headers={['Projektinumero', 'Kohde', 'Tiedot', 'Tuotekoodi', 'ALV-peruste', 'Maksuehto', 'Vastuuhenkilö']} criteria={`${rows.length} riviä.`} rows={() => rows.map(x => [x.facts?.projectNumber ?? project(x.deliveryId) ?? '', x.title, x.detail, x.facts?.productCode ?? '', x.facts?.vat ?? '', x.facts?.paymentTerm ?? '', ownerName(x.ownerId)])} /></div>}
    {rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">Ei rivejä.</p>}
    {rows.map(x => <div key={x.id} className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">{x.href ? <Link to={x.href} className="block font-semibold text-keuda-navy-section underline-offset-2 hover:underline">{no(x)} {x.title}</Link> : <span className="block font-semibold text-keuda-navy-section">{no(x)} {x.title}</span>}
          <span className="block text-xs text-muted-foreground">{x.detail} · {owner(x.ownerId)}</span></div>
        <Button size="sm" variant="outline" className="shrink-0" onClick={() => setOpen(x.id)}><FileText className="mr-2 h-4 w-4" />Netvisor-lasku</Button>
        {!x.invoiceNumber && <Button size="sm" className="shrink-0" onClick={() => setAsk({ kind: 'invoice', installmentId: x.id, version: x.planVersion ?? 0, label: `${no(x) ?? ''} ${x.title}`.trim(), status: 'laskutettu' })}><CheckCircle2 className="mr-2 h-4 w-4" />Merkitse laskutetuksi</Button>}
      </div>
      {x.facts && <dl aria-label={`Laskun tiedot ${x.title}`} className="grid gap-x-6 gap-y-2 rounded-lg bg-muted/40 p-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Projektinumero" value={x.facts.projectNumber} />
        <Fact label={x.facts.productName ? `Tuotekoodi · ${x.facts.productName}` : 'Tuotekoodi'} value={x.facts.productCode} />
        <Fact label="ALV-peruste" value={x.facts.vat} />
        <Fact label="Maksuehto" value={x.facts.paymentTerm} />
      </dl>}
      {x.invoiceNumber && <p className="text-sm text-destructive">Erä on palautettu laskuttamattomaksi, mutta laskunumero {x.invoiceNumber} on yhä voimassa. Erää ei voi laskuttaa uudelleen eikä siirtää Netvisoriin ennen kuin pääkäyttäjä mitätöi numeron tilauksen sopimuslaskutuksessa.</p>}
    </div>)}
    <NetvisorInvoiceDialog installmentId={open} onClose={() => setOpen(null)} />
    <InstallmentBillingDialog ask={ask} onClose={() => setAsk(null)} />
  </section>;
}
