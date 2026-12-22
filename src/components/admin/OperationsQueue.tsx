import { ListExport } from './ListExport';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useOperationsData } from '@/hooks/useOperationsData';
import { QUEUES, TASK_QUEUES, queueRows, periodStart } from '@/lib/operationsCenter';
import { customerTaskHref } from '@/lib/customerTasks';
import { dateTime, money } from '@/lib/crm';
import { leadCardHref } from '@/lib/workspaceRoutes';
import { ArrowLeft, ArrowUpRight, Loader2 } from 'lucide-react';

export function OperationsQueue({ userId }: { userId: string }) {
  const [params] = useSearchParams();
  const query = useOperationsData(true, userId);
  const key = params.get('jono') ?? 'open';
  const valid = (s: string | null) => s && Number.isFinite(Date.parse(s)) ? s : null;
  const filter = { service: params.get('palvelu') ?? 'all', mine: params.get('oma') === '1', userId, since: valid(params.get('alku')) ?? periodStart(30), until: valid(params.get('loppu')) ?? new Date().toISOString() };
  const rows = queueRows(query.data, key, filter);
  const taskNote = TASK_QUEUES.includes(key) ? (filter.service === 'all' ? 'Mukana myyntitöiden tehtävät ja suoraan asiakkaalle kirjatut asiakkuustehtävät.' : 'Palvelurajaus on päällä: asiakkuustehtävät eivät ole mukana, koska niillä ei ole palvelua.') : '';
  return <section className="space-y-4">
    <Button asChild variant="outline"><Link to="/admin"><ArrowLeft className="mr-2 h-4 w-4"/>Tilannekeskus</Link></Button>
    <h2 className="text-xl font-semibold text-keuda-blue">{QUEUES[key] ?? 'Työjono'}</h2>
    <p className="text-sm text-muted-foreground">{filter.mine ? 'Omat vastuut' : 'Koko tiimi'} · Tilanne {dateTime(filter.until)}{['fresh','wins','revenue','missingValue','cycle'].includes(key) ? ` · Alkaen ${dateTime(filter.since)}` : ''}</p>
    {taskNote && <p className="text-sm text-muted-foreground">{taskNote}</p>}
    {query.pending ? <Loader2 className="h-5 w-5 animate-spin" aria-label="Ladataan työjonoa"/> : query.error ? <p role="alert" className="text-destructive">Työjonon tietoja ei voitu hakea.</p> : <>
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">{rows.length} kohdetta</p><ListExport title={QUEUES[key] ?? 'Työjono'} headers={['Nimi', 'Organisaatio', 'Projektinumero', 'Asia', 'Päivä', 'Arvo € (alv 0 %)']} criteria={`${filter.mine ? 'Omat vastuut' : 'Koko tiimi'} · tilanne ${dateTime(filter.until)}.${taskNote ? ` ${taskNote}` : ''}`} rows={() => rows.map(r => [r.lead?.name ?? '', r.lead ? r.lead.organization ?? '' : r.customer.name, r.lead?.project_number ? `#${r.lead.project_number}` : '', r.title, dateTime(r.date), r.amount === undefined ? '' : r.amount === null ? 'Arvo puuttuu' : r.amount.toLocaleString('fi-FI', { minimumFractionDigits: 2 })])} /></div>
      {rows.length === 0 && <p className="py-6 text-muted-foreground">Ei kohteita tässä työjonossa.</p>}
      <div className="space-y-2">{rows.map(r => !r.lead ? <Button key={r.id} asChild variant="outline" className="h-auto w-full justify-start whitespace-normal bg-background p-4 text-left"><Link to={customerTaskHref(r.customer.id, r.id)} aria-label={`Avaa asiakaskortti: ${r.customer.name}`}><span className="flex w-full flex-col gap-3 sm:flex-row sm:items-center"><span className="min-w-0 flex-1 space-y-1"><span className="block font-semibold break-words">{r.customer.name}</span><span className="block text-sm text-primary">Asiakkuustehtävä</span><span className="block text-sm font-normal text-muted-foreground">{r.title} · {dateTime(r.date)}</span></span><span className="inline-flex shrink-0 items-center text-sm">Avaa asiakaskortti<ArrowUpRight className="ml-2 h-4 w-4"/></span></span></Link></Button> : <Button key={r.id} asChild variant="outline" className="h-auto w-full justify-start whitespace-normal bg-background p-4 text-left"><Link to={leadCardHref(r.lead.id)} aria-label={`Avaa yhteydenotto: ${r.lead.name}${r.lead.organization ? `, ${r.lead.organization}` : ''}`}><span className="flex w-full flex-col gap-3 sm:flex-row sm:items-center"><span className="min-w-0 flex-1 space-y-1"><span className="block font-semibold break-words">{r.lead.name}</span>{r.lead.organization && <span className="block text-sm text-primary break-words">{r.lead.organization}</span>}<span className="block text-sm font-normal text-muted-foreground">{r.title} · {dateTime(r.date)}{r.amount !== undefined ? ` · ${r.amount === null ? 'Arvo puuttuu' : money(r.amount)}` : ''}</span></span><span className="inline-flex shrink-0 items-center text-sm">Avaa yhteydenotto<ArrowUpRight className="ml-2 h-4 w-4"/></span></span></Link></Button>)}</div>
    </>}
  </section>;
}