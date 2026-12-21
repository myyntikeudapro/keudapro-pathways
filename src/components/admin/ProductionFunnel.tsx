import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Archive, ArrowRight, ExternalLink, Plus } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useCompanyHandoffs } from '@/hooks/useCompanyHandoffs';
import { useFrameworks } from '@/hooks/useFrameworks';
import { frameworkHref } from '@/lib/frameworks';
import { projectNo, readAll } from '@/lib/crm';
import { boardRows, isMine, type Tone } from '@/lib/productionBoard';
import type { ProductionData } from '@/lib/productionCenter';
import { archiveGaps, funnelColumns, openHandoff, type OpenHandoff } from '@/lib/productionFunnel';
import { StepButton } from './StepButton';
import { RowActions } from './RowActions';
import { TaskDialog } from './TaskTools';
import { WorkspacePerson } from './WorkspacePerson';

const DOT: Record<Tone, string> = { ok: 'bg-ws-ok', warn: 'bg-ws-warn', risk: 'bg-destructive' };
const TEXT: Record<Tone, string> = { ok: 'text-ws-ok', warn: 'text-ws-warn', risk: 'text-destructive' };
const LABEL: Record<Tone, string> = { ok: 'Kunnossa', warn: 'Seurattava', risk: 'Este' };

/** Production funnel, the default view of the training list; it follows the list's search, owner and "own" filters. */
export function ProductionFunnel({ data, now, mineId, team, email, onArchive, busy }: { data: ProductionData; now: Date; mineId?: string; team: { id: string; email: string }[]; email: (id: string | null) => string; onArchive: (id: string) => void; busy: boolean }) {
  const [params, setParams] = useSearchParams(); const navigate = useNavigate();
  const [taskFor, setTaskFor] = useState<{ id: string; title: string } | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; title: string } | null>(null);
  const handoffs = useCompanyHandoffs();
  const orgs = useQuery({ queryKey: ['funnel_organizations'], queryFn: async () => new Map((await readAll((f, t) => (supabase as any).from('crm_organizations').select('id,name').order('id').range(f, t)) as { id: string; name: string }[]).map(o => [o.id, o.name])) });
  const owner = params.get('vastuu') ?? ''; const search = (params.get('haku') ?? '').trim().toLowerCase();
  const orderOf = (deliveryId: string) => data.deliveries.find(d => d.id === deliveryId)?.order_id ?? null;
  const customer = (orderId: string | null) => { const org = orderId ? data.orders?.find(o => o.id === orderId)?.organization_id : null; return org ? orgs.data?.get(org) ?? null : null; };
  const frameworks = useFrameworks().data; const fwFilter = params.get('puite') ?? '';
  const frameworkOf = (orderId: string | null) => { const id = orderId ? (data.orders?.find(o => o.id === orderId) as { framework_id?: string | null } | undefined)?.framework_id : null; return id ? frameworks?.frameworks.find(f => f.id === id) ?? null : null; };
  const used = (frameworks?.frameworks ?? []).filter(f => frameworks?.orders.some(o => o.framework_id === f.id));
  const numberOf = (orderId: string | null) => projectNo(orderId ? data.projectNumbers?.[orderId] : null);
  const match = (title: string, ownerId: string, client: string | null, no: string | null = null) => (!owner || ownerId === owner) && (!search || title.toLowerCase().includes(search) || !!client?.toLowerCase().includes(search) || !!no?.includes(search));
  const rows = boardRows(data, now, undefined, true).filter(r => (!mineId || isMine(r, mineId)) && match(r.title, r.ownerId, customer(orderOf(r.id)), numberOf(orderOf(r.id))));
  const open = (handoffs.data ?? []).map(openHandoff).filter((h): h is OpenHandoff => !!h && (!mineId || h.ownerId === mineId) && match(h.title, h.ownerId, customer(h.orderId), numberOf(h.orderId)));
  const columns = funnelColumns(rows, open, orderOf).map(c => (fwFilter ? { ...c, cards: c.cards.filter(card => frameworkOf(card.orderId)?.id === fwFilter) } : c));
  return <section aria-label="Tuotannon suppilo" className="space-y-3">
    {used.length > 0 && <label className="flex flex-wrap items-center gap-2 text-sm">Puitesopimus <select aria-label="Puitesopimus" className="h-8 max-w-full rounded-md border bg-background px-2 text-sm" value={fwFilter} onChange={e => { const n = new URLSearchParams(params); e.target.value ? n.set('puite', e.target.value) : n.delete('puite'); setParams(n); }}><option value="">Kaikki koulutukset</option>{used.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>}
    {handoffs.isPending && <p role="status" className="text-xs text-muted-foreground">Luovutusten tilaa ladataan…</p>}
    {handoffs.isError && <p role="alert" className="text-sm text-destructive">Luovutusten tilaa ei voitu lukea. Luovutuksessa-sarake voi olla vajaa.</p>}
    <div className="flex snap-x gap-3 overflow-x-auto pb-2">{columns.map(c => <section key={c.key} aria-label={c.label} className="min-w-[250px] flex-1 snap-start rounded-lg border bg-muted/50">
      <header className="rounded-t-lg bg-keuda-blue px-3 py-2 text-primary-foreground"><h4 className="text-sm font-semibold text-primary-foreground">{c.label}</h4><p className="text-xs opacity-90">{c.cards.length} kpl</p></header>
      <ul className="max-h-[70vh] space-y-2 overflow-y-auto p-2">
        {c.cards.length === 0 && <li className="py-6 text-center text-xs text-muted-foreground">Ei koulutuksia</li>}
        {c.cards.map(card => { const client = customer(card.orderId); const gaps = c.key === 'paattyneet' && card.deliveryId ? archiveGaps(data, card.deliveryId, now) : [];
          return <li key={card.key} data-ui="card" className="space-y-2 rounded-md border bg-background p-3">
            <div className="flex items-start justify-between gap-1"><div className="min-w-0"><p className="break-words text-sm font-medium leading-snug">{numberOf(card.orderId) && <span className="mr-1.5 text-xs font-normal text-muted-foreground">{numberOf(card.orderId)}</span>}{card.title}</p>{client && client !== card.title && <p className="break-words text-xs text-primary">{client}</p>}{frameworkOf(card.orderId) && <p className="break-words text-xs text-muted-foreground">Puitesopimus: <Link className="underline" to={frameworkHref(frameworkOf(card.orderId)!.id)}>{frameworkOf(card.orderId)!.name}</Link></p>}</div>
              <RowActions label={card.title} className="-mr-1 -mt-1" actions={[{ key: 'open', label: 'Avaa', icon: ExternalLink, onSelect: () => navigate(card.href) }, ...(card.deliveryId ? [{ key: 'task', label: 'Lisää tehtävä', icon: Plus, onSelect: () => setTaskFor({ id: card.deliveryId as string, title: card.title }) }] : [])]} /></div>
            <p className={`flex items-start gap-1.5 text-xs font-medium ${TEXT[card.tone]}`}><span className={`mt-1 inline-block h-2 w-2 shrink-0 rounded-full ${DOT[card.tone]}`} aria-hidden /><span className="break-words"><span className="sr-only">{LABEL[card.tone]}: </span>{card.reason}</span></p>
            <p className="text-xs"><WorkspacePerson person={team.find(m => m.id === card.ownerId)} name={email(card.ownerId)} size="xs" /></p>
            <Button asChild size="sm" variant={c.key === 'paattyneet' ? 'outline' : 'default'} className="h-auto w-full justify-between whitespace-normal py-1.5 text-left"><Link to={card.href}>{card.action}<ArrowRight className="ml-2 h-4 w-4 shrink-0" aria-hidden /></Link></Button>
            {c.key === 'paattyneet' && card.deliveryId && <div className="flex flex-wrap items-center gap-2 border-t pt-2">
              <p className="mr-auto text-xs text-muted-foreground">{gaps.length ? gaps[0].split(' – ')[0] : 'Valmis arkistoitavaksi'}</p>
              <StepButton size="sm" variant={gaps.length ? 'outline' : 'default'} busy={busy} missing={gaps} onRun={() => setConfirm({ id: card.deliveryId as string, title: card.title })}><Archive className="mr-1.5 h-4 w-4" aria-hidden />Arkistoi</StepButton>
            </div>}
          </li>; })}
      </ul>
    </section>)}</div>
    <TaskDialog open={!!taskFor} onOpenChange={o => { if (!o) setTaskFor(null); }} deliveries={taskFor ? [taskFor] : []} deliveryId={taskFor?.id} team={team} />
    <AlertDialog open={!!confirm} onOpenChange={o => { if (!o) setConfirm(null); }}>
      <AlertDialogContent className="ws-dialog">
        <AlertDialogHeader><AlertDialogTitle>Arkistoidaanko koulutus?</AlertDialogTitle>
          <AlertDialogDescription>{confirm?.title} poistuu suppilosta ja työlistoilta. Mitään ei poisteta: koulutus säilyy asiakaskortin historiassa, ja sen voi palauttaa suppilon alla olevalla Näytä arkistoidut -valinnalla. Arkistointi ei lähetä viestejä eikä muuta laskutusta.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Peruuta</AlertDialogCancel><AlertDialogAction onClick={() => { if (confirm) onArchive(confirm.id); setConfirm(null); }}>Arkistoi</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}
