import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { ListExport } from '@/components/admin/ListExport';
import { projectNo, readAll } from '@/lib/crm';
import { backlogEuro, orderBacklog, type BacklogRow } from '@/lib/orderBacklog';
import type { ProductionData } from '@/lib/productionCenter';

const GROUPS: [keyof Pick<ReturnType<typeof orderBacklog>, 'open' | 'missing' | 'partial'>, string, string][] = [
  ['open', 'Mukana luvussa', 'Vahvistetut tilaukset, joiden toimitus ei ole alkanut.'],
  ['missing', 'Ilman vahvistettua arvoa', 'Tilauksella ei ole arvoa. Sitä ei lasketa nollana eikä lisätä lukuun.'],
  ['partial', 'Osittain toimitettu – ei mukana luvussa', 'Toimitus on alkanut, eikä jäljellä olevaa arvoa ole kohdistettu tilaukselle. Arvoa ei päätellä tunneista eikä laskutuksesta.'],
];
const STATE_LABEL = { open: 'Mukana luvussa', missing: 'Arvo puuttuu', partial: 'Osittain toimitettu, ei mukana' } as const;

/** The orders behind the "Avoin tilauskanta" figure of the production page. Needs unfiltered data: archived trainings are delivered ones. */
export function OrderBacklogList({ data, now, email, open }: { data: ProductionData; now: Date; email: (id: string | null) => string; open: (deliveryId: string) => void }) {
  const orgs = useQuery({ queryKey: ['funnel_organizations'], queryFn: async () => new Map((await readAll((f, t) => (supabase as any).from('crm_organizations').select('id,name').order('id').range(f, t)) as { id: string; name: string }[]).map(o => [o.id, o.name])) });
  const b = orderBacklog(data, now);
  const all = [...b.open, ...b.missing, ...b.partial];
  const customer = (r: BacklogRow) => (r.organizationId && orgs.data?.get(r.organizationId)) || 'Asiakas';
  const number = (r: BacklogRow) => projectNo(data.projectNumbers?.[r.orderId]) ?? '';
  const amount = (r: BacklogRow) => r.value === null ? 'Arvo puuttuu' : r.state === 'partial' ? `Tilauksen koko arvo ${backlogEuro(r.value)}` : backlogEuro(r.value);
  const body = (r: BacklogRow) => <span className="flex w-full flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
    <span className="min-w-0"><span className="block font-semibold text-keuda-navy-section">{number(r)} {r.title?.includes(customer(r)) ? r.title : `${customer(r)}${r.title ? ` · ${r.title}` : ''}`}</span><span className="block text-xs text-muted-foreground">{r.detail} · {email(r.ownerId)}</span></span>
    <span className={`shrink-0 text-sm tabular-nums ${r.state === 'open' ? 'font-semibold text-keuda-navy-section' : 'text-muted-foreground'}`}>{amount(r)}</span></span>;
  const row = (r: BacklogRow) => r.deliveryIds[0]
    ? <Button key={r.orderId} variant="ghost" className="h-auto w-full justify-start whitespace-normal rounded-none p-4 text-left" onClick={() => open(r.deliveryIds[0])}>{body(r)}</Button>
    : r.leadId ? <Button key={r.orderId} variant="ghost" className="h-auto w-full justify-start whitespace-normal rounded-none p-4 text-left" asChild><Link to={`/admin/myynti?${new URLSearchParams({ tab: 'leads', asiakas: r.leadId, kortti: 'yhteenveto' })}`}>{body(r)}</Link></Button>
    : <div key={r.orderId} className="p-4">{body(r)}</div>;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-4 shadow-card">
      <p className="text-sm"><span className="text-2xl font-bold tabular-nums text-keuda-navy-section">{backlogEuro(b.total)}</span> <span className="text-muted-foreground">alv 0 % · {b.open.length} {b.open.length === 1 ? 'tilaus' : 'tilausta'} luvussa</span></p>
      {all.length > 0 && <ListExport title="Avoin tilauskanta" headers={['Projektinumero', 'Asiakas', 'Koulutus', 'Tila', 'Arvo alv 0 %', 'Tiedot', 'Vastuuhenkilö']} criteria={`${all.length} tilausta, joista ${b.open.length} mukana luvussa. Perutut tilaukset, tarjoukset, puitesopimusten arviot ja kokonaan toimitetut työt eivät ole mukana.`} rows={() => all.map(r => [number(r), customer(r), r.title ?? '', STATE_LABEL[r.state], r.value ?? '', r.detail, email(r.ownerId)])} />}
    </div>
    <p className="text-xs text-muted-foreground">Mukana ovat vahvistetut tilaukset, joiden toimitus ei ole alkanut – myös ennakkoon laskutetut ja aiemmilta vuosilta jatkuvat. Perutut tilaukset, avoimet tarjoukset, puitesopimusten arviot ja kokonaan toimitetut työt eivät ole mukana.</p>
    {all.length === 0 && <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground shadow-card">Ei avoimia tilauksia.</p>}
    {GROUPS.map(([key, title, help]) => b[key].length > 0 && <section key={key} aria-label={title} className="divide-y overflow-hidden rounded-xl border bg-card shadow-card">
      <div className="p-4"><h3 className="text-sm font-semibold text-keuda-navy-section">{title} · {b[key].length}</h3><p className="text-xs text-muted-foreground">{help}</p></div>
      {b[key].map(row)}
    </section>)}
  </div>;
}
