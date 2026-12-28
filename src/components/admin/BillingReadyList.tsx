import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ListExport } from './ListExport';
import { NetvisorInvoiceDialog } from './NetvisorInvoiceDialog';

type Row = { id: string; title: string; detail: string; href?: string; ownerId: string | null; deliveryId: string | null };
/** Due installments with the Netvisor invoice preview on each row; the row id is the installment. */
export function BillingReadyList({ rows, label, project, ownerName, owner }: { rows: Row[]; label: string; project: (deliveryId: string | null) => string | null; ownerName: (id: string | null) => string; owner: (id: string | null) => ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  return <section aria-label={label} className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
    {rows.length > 0 && <div className="flex justify-end p-2"><ListExport title={label} headers={['Projektinumero', 'Kohde', 'Tiedot', 'Vastuuhenkilö']} criteria={`${rows.length} riviä.`} rows={() => rows.map(x => [project(x.deliveryId) ?? '', x.title, x.detail, ownerName(x.ownerId)])} /></div>}
    {rows.length === 0 && <p className="p-4 text-sm text-muted-foreground">Ei rivejä.</p>}
    {rows.map(x => <div key={x.id} className="flex flex-wrap items-center gap-3 p-4">
      <div className="min-w-0 flex-1">{x.href ? <Link to={x.href} className="block font-semibold text-keuda-navy-section underline-offset-2 hover:underline">{project(x.deliveryId)} {x.title}</Link> : <span className="block font-semibold text-keuda-navy-section">{project(x.deliveryId)} {x.title}</span>}
        <span className="block text-xs text-muted-foreground">{x.detail} · {owner(x.ownerId)}</span></div>
      <Button size="sm" variant="outline" className="shrink-0" onClick={() => setOpen(x.id)}><FileText className="mr-2 h-4 w-4" />Netvisor-lasku</Button>
    </div>)}
    <NetvisorInvoiceDialog installmentId={open} onClose={() => setOpen(null)} />
  </section>;
}
