import { ListExport } from './ListExport';
import { OrderApprovalHistory } from './OrderApprovalHistory';
import { useProductionData } from '@/hooks/useProductionData';
import { orderBillingQueue } from '@/lib/billingQueue';
import { CustomerNextStep, CaseNextStep } from './CaseNextStep';
import { BillingPlanPanel } from './BillingPlanPanel';
import { contactHref } from '@/lib/contactRegister';
import { useEffect, useState, type ReactNode } from 'react';
import { CustomerCardActions } from './CustomerActions';
import { CustomerFiles, useCustomerFiles } from './CustomerFiles';
import { RegistryInfo } from './RegistryLookup';
import { attentionItems } from '@/lib/customerAttention';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, AlertTriangle, Building2, Check, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CustomerFrameworks } from './Frameworks';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CUSTOMER_STATES, customerProjectLabel, customerOrderProjectNumber, leadHref, deliveryHref, serviceLabel, shortDate, type CustomerData, type CustomerRecord } from '@/lib/customerRegister';
import { dateTime, money, projectNo } from '@/lib/crm';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Choice } from './CrmWorkspace';
import { SIZE_CLASSES } from '@/lib/productClassification';
import { CustomerUnits } from './CustomerUnits';
import { LegacyProjects } from './LegacyProjects';
import { AccountManagerCard } from './AccountManager';
import { CustomerTasks, CUSTOMER_TASK_EXPORT_HEADERS, customerTaskExportRows } from './CustomerTasks';
import { proposedCustomerTask, taskState, DIRECT_TARGET, type TaskDraft } from '@/lib/customerTasks';

const offerLabels: Record<string, string> = { draft: 'Luonnos', sent: 'Lähetetty', accepted: 'Hyväksytty', declined: 'Hylätty', withdrawn: 'Peruttu' };
const programmeLabels: Record<string, string> = { draft: 'Luonnos', approved: 'Hyväksytty', submitted: 'Vastaanottoa odottava', accepted: 'Vastaanotettu', returned: 'Palautettu' };
const historyLabels: Record<string, string> = { call: 'Puhelu', email: 'Sähköposti', meeting: 'Tapaaminen', note: 'Muistiinpano' };
function Empty({ children }: { children: ReactNode }) { return <p className="py-8 text-sm text-muted-foreground">{children}</p>; }
function Jump({ to, children }: { to: string; children: ReactNode }) { return <Button asChild variant="outline" size="sm"><Link to={to}>{children}<ArrowUpRight className="ml-2 h-4 w-4 shrink-0" /></Link></Button>; }
function Fact({ label, children }: { label: string; children: ReactNode }) { return <div className="min-w-0 border-b pb-4"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-semibold">{children}</dd></div>; }

export function CustomerCard({ record: r, person, data, team, me, onSaved }: { record: CustomerRecord; person: (id: string | null) => string; data: CustomerData; team: { id: string; email: string }[]; me: string; onSaved: () => void }) {

  const label = (id: string) => customerProjectLabel(r, id);
  const orderNumber = (id: string | null) => customerOrderProjectNumber(r, id);
  const billingData = useProductionData(true);
  const due = billingData.data ? orderBillingQueue({ ...billingData.data, orders: billingData.data.orders?.filter(o => r.orders.some(x => x.id === o.id)) }) : [];
  const [params, setParams] = useSearchParams();
  // ?korjaa= from the list only opens the edit form on the named field; nothing is saved by the link.
  const fixParam = params.get('korjaa');
  const fixField = fixParam === 'owner' || fixParam === 'businessId' ? fixParam : null;
  const [edit, setEdit] = useState<null | { focus: 'owner' | 'businessId' | null }>(fixField ? { focus: fixField } : null);
  // An accepted Asiakkuusjohtaja proposal opens the existing contact or sales-work form, or focuses the size choice; the link saves nothing.
  const [opened, setOpened] = useState<{ dialog: 'contact' | 'work'; title?: string; n: number } | null>(fixParam === 'contact' || fixParam === 'work' ? { dialog: fixParam, title: params.get('ehdotus_nimi')?.slice(0, 200) || undefined, n: 0 } : null);
  // korjaa=customer-task (an accepted Asiakkuusjohtaja proposal) opens the customer-task form prefilled; tehtava=<id> points at one task.
  const [taskProposal, setTaskProposal] = useState<{ draft: TaskDraft; n: number } | null>(null);
  useEffect(() => {
    if (!fixParam) return;
    if (fixParam === 'customer-task') { const draft = proposedCustomerTask(params, r.organization.owner_id); setTaskProposal(prev => ({ draft, n: (prev?.n ?? 0) + 1 })); }
    if (fixField) setEdit({ focus: fixField });
    if (fixParam === 'contact' || fixParam === 'work') setOpened(prev => ({ dialog: fixParam, title: params.get('ehdotus_nimi')?.slice(0, 200) || undefined, n: (prev?.n ?? 0) + 1 }));
    if (fixParam === 'size') window.setTimeout(() => { const el = document.getElementById('customer-size'); el?.scrollIntoView({ block: 'center' }); el?.focus(); }, 50);
    setParams(prev => { const n = new URLSearchParams(prev); n.delete('korjaa'); n.delete('ehdotus_nimi'); if (fixParam === 'customer-task') { n.delete('ehdotus_tehtava'); n.delete('ehdotus_maaraaika'); n.delete('ehdotus_vastuu'); n.set('osio', 'yhteenveto'); } return n; }, { replace: true });
  }, [fixParam, fixField, setParams]); // eslint-disable-line react-hooks/exhaustive-deps
  const attention = attentionItems(r);
  const [sizeBusy, setSizeBusy] = useState(false);
  const setSize = async (v: string) => {
    if (sizeBusy || v === r.organization.size_class) return;
    setSizeBusy(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any).rpc('crm_organization_set_size', { p_id: r.organization.id, p_size: v });
    setSizeBusy(false);
    if (error) { toast.error('Kokoluokan tallennus ei onnistunut. Yritä uudelleen.'); return; }
    toast.success('Kokoluokka tallennettu.'); onSaved();
  };
  const org = r.organization.name;
  /** Section heading with the shared export tool; the file holds this customer's rows of that section. */
  const head = (title: string, headers: string[], rows: () => unknown[][], count: number) => <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg">{title}</h3>{count > 0 && <ListExport title={`${title} ${org}`} headers={headers} criteria={`Asiakas ${org}: ${count} riviä.`} rows={rows} />}</div>;
  const panes = ['yhteenveto', 'yksikot', 'severa', 'yhteyshenkilot', 'myynti', 'tilaukset', 'koulutukset', 'tiedostot', 'historia'];
  const fileLeads = r.leads.map(l => ({ id: l.id, label: `${label(l.id)} · ${serviceLabel(l.service_key)}` }));
  const fileDeliveries = r.deliveries.map(d => ({ id: d.id, label: [projectNo(orderNumber(d.order_id)), d.title].filter(Boolean).join(' · ') }));
  const fileScope = { organizationId: r.organization.id };
  const files = useCustomerFiles(fileScope, fileLeads, fileDeliveries);
  const fileCount = files.data ? files.data.files.length + files.data.sources.length : null;
  const value = panes.includes(params.get('osio') ?? '') ? params.get('osio') ?? 'yhteenveto' : 'yhteenveto';
  const back = params.get('paluu');
  const listHref = `/admin/asiakkaat${back ? `?${back}` : ''}`;
  return <div className="space-y-3 sm:space-y-6">
    <Button asChild variant="ghost" className="px-0"><Link to={listHref}><ArrowLeft className="mr-2 h-4 w-4" />Asiakkaat</Link></Button>
    <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3 sm:gap-4 sm:pb-5">
      <div className="min-w-0"><div className="flex items-start gap-3"><Building2 className="mt-1 h-7 w-7 shrink-0 text-primary" /><h2 className="break-words text-2xl text-keuda-navy-section">{r.organization.name}</h2></div><p className="mt-2 text-sm text-muted-foreground">Y-tunnus {r.organization.business_id || 'puuttuu'} · Asiakkuusvastaava {person(r.organization.owner_id)}</p><div className="mt-2"><RegistryInfo organization={r.organization} onSaved={onSaved} /></div><div className="mt-3 w-52"><Choice id="customer-size" label="Kokoluokka" value={r.organization.size_class ?? 'ei_maaritelty'} onChange={v => void setSize(v)} options={SIZE_CLASSES} /></div></div>
      <div className="flex flex-wrap gap-2"><Badge variant={r.state === 'unknown' ? 'outline' : 'secondary'}>{CUSTOMER_STATES[r.state]}</Badge>{r.openOffers.length > 0 && <Badge variant="outline">{r.openOffers.length} avointa tarjousta</Badge>}{r.needsContact && <Badge variant="destructive">Yhteydenotto tarpeen</Badge>}</div>
    </div>
    {attention.length > 0 && <section aria-labelledby="customer-attention" className="rounded-lg border border-l-4 border-destructive/40 border-l-destructive bg-destructive/5 p-4"><h3 id="customer-attention" className="flex items-center gap-2 text-base"><AlertTriangle className="h-4 w-4 text-destructive" />Huomiota vaativat asiat ({attention.length})</h3><p className="mt-1 text-sm text-muted-foreground">Asiakas näkyy huomiota vaativissa, kunnes nämä on korjattu. Painike avaa oikean kohdan; mikään ei tallennu ennen kuin tallennat itse.</p><ol className="mt-3 divide-y">{attention.map((i, n) => <li key={i.key} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="break-words font-medium">{n + 1}. {i.why}</p><p className="mt-1 break-words text-sm text-muted-foreground">{i.fix}</p></div>{i.action.kind === 'edit' ? <Button size="sm" className="shrink-0" onClick={() => { const a = i.action; if (a.kind === 'edit') setEdit({ focus: a.field }); }}>{i.action.label}</Button> : <Button asChild size="sm" className="shrink-0"><Link to={i.action.href}>{i.action.label}<ArrowUpRight className="ml-2 h-4 w-4" /></Link></Button>}</li>)}</ol></section>}
    {r.leads.some(l => l.project_number) && <nav aria-label="Asiakkaan projektit" className="flex flex-wrap gap-2">{r.leads.filter(l => l.project_number).map(l => <Button key={l.id} asChild variant="outline" size="sm" className="h-auto max-w-full whitespace-normal break-words py-2 text-left"><Link to={leadHref(l.id)}>{label(l.id)}</Link></Button>)}</nav>}
    <CustomerCardActions record={r} data={data} team={team} me={me} onSaved={onSaved} edit={edit} setEdit={setEdit} open={opened} />
    <CustomerNextStep record={r} person={person} />
    <AccountManagerCard record={r} data={data} person={person} />
    <Tabs value={value} onValueChange={v => { const n = new URLSearchParams(params); n.set('osio', v); setParams(n, { replace: true }); }}>
      <div className="overflow-x-auto pb-1"><TabsList className="h-auto justify-start gap-1 bg-muted p-1">
        {([['yhteenveto', 'Yhteenveto'], ['yksikot', `Yksiköt (${r.units.filter(u => !u.archived_at).length})`], ['severa', `Severa-historia (${r.legacyProjects.length})`], ['yhteyshenkilot', `Yhteyshenkilöt (${r.contacts.length})`], ['myynti', `Myynti (${r.leads.length})`], ['tilaukset', `Tilaukset (${r.orders.length})`], ['koulutukset', `Koulutukset (${r.deliveries.length})`], ['tiedostot', fileCount === null ? 'Tiedostot' : `Tiedostot (${fileCount})`], ['historia', 'Historia ja tehtävät']] as const).map(([id, label]) => <TabsTrigger key={id} value={id} className="shrink-0">{label}</TabsTrigger>)}
      </TabsList></div>
      <TabsContent value="yhteenveto" className="space-y-8 pt-5">
        <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4"><Fact label="Vahvistetut tilaukset">{r.orders.length}</Fact><Fact label="Tilausarvo yhteensä (alv 0 %)">{money(r.totalNet)}</Fact><Fact label="Viimeisin vahvistettu tilaus">{shortDate(r.lastOrder?.confirmed_at)}</Fact><Fact label="Palvelut">{r.services.map(serviceLabel).join(', ') || 'Ei palvelutietoa'}</Fact></dl>
        <CustomerTasks record={r} team={team} me={me} person={person} onSaved={onSaved} proposal={taskProposal} focusId={params.get('tehtava')} />
        {r.noNext.length > 0 && <section className="space-y-1"><h3 className="text-lg">Myyntityöt ilman jatkotoimea</h3>{r.noNext.map(l => <div key={l.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-3"><p className="text-sm">{label(l.id)} · Avoimelta myyntimahdollisuudelta puuttuu jatkotoimi</p><Jump to={leadHref(l.id)}>Avaa myyntimahdollisuus</Jump></div>)}</section>}
      </TabsContent>
      <TabsContent value="yksikot" className="pt-5"><CustomerUnits organizationId={r.organization.id} units={r.units} team={team} me={me} person={person} onSaved={onSaved} /></TabsContent>
      <TabsContent value="severa" className="pt-5"><LegacyProjects record={r} data={data} person={person} onSaved={onSaved} /></TabsContent>
      <TabsContent value="yhteyshenkilot" className="pt-4">{head('Yhteyshenkilöt', ['Nimi', 'Sähköposti', 'Puhelin'], () => r.contacts.map(c => [c.name, c.email ?? '', c.phone ?? '']), r.contacts.length)}{r.contacts.length ? <div className="divide-y">{r.contacts.map(c => <div key={c.id} className="flex flex-col gap-2 py-5 sm:flex-row sm:items-center sm:justify-between"><h3 className="break-words text-base"><Link to={`${contactHref(c.id)}?${new URLSearchParams({ paluu: `jono=henkilot&horg=${r.organization.id}` })}`} className="text-primary underline-offset-4 hover:underline">{c.name}</Link></h3><div className="flex flex-wrap gap-4 text-sm"><a className="break-all text-primary underline" href={`mailto:${c.email}`} target="_blank" rel="noopener noreferrer">{c.email}</a>{c.phone ? <a className="text-primary underline" href={`tel:${c.phone}`} target="_blank" rel="noopener noreferrer">{c.phone}</a> : <span className="text-muted-foreground">Puhelin: Ei tallennettu</span>}</div></div>)}</div> : <Empty>Ei tallennettuja yhteyshenkilöitä.</Empty>}</TabsContent>
      <TabsContent value="myynti" className="space-y-7 pt-5">
        <section>{head('Yhteydenotot ja myyntimahdollisuudet', ['Projekti', 'Palvelu', 'Tila', 'Myyntivastuu', 'Saapunut'], () => r.leads.map(l => [label(l.id), serviceLabel(l.service_key), l.status, person(l.owner_id), shortDate(l.created_at)]), r.leads.length)}{r.leads.length ? r.leads.map(l => <div key={l.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-4"><div className="min-w-0 space-y-1"><p className="break-words font-medium">{label(l.id)}</p><p className="text-xs text-muted-foreground">{serviceLabel(l.service_key)} · {l.status} · Myyntivastuu {person(l.owner_id)} · {shortDate(l.created_at)}</p></div><Jump to={leadHref(l.id)}>Avaa yhteydenotto</Jump></div>) : <Empty>Ei linkitettyjä yhteydenottoja.</Empty>}</section>
        <section>{head('Tarjoukset', ['Projektinumero', 'Tarjous', 'Summa € (alv 0 %)', 'Tila', 'Päätösarvio'], () => r.offers.map(o => [projectNo(r.leads.find(l => l.id === o.lead_id)?.project_number) ?? '', o.title, Number(o.amount).toLocaleString('fi-FI', { minimumFractionDigits: 2 }), offerLabels[o.status] ?? o.status, shortDate(o.expected_close)]), r.offers.length)}{r.offers.length ? r.offers.map(o => <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-4"><div className="min-w-0"><h4 className="break-words text-base">{projectNo(r.leads.find(l => l.id === o.lead_id)?.project_number)} {o.title}</h4><p className="mt-1 text-sm text-muted-foreground">{money(Number(o.amount))} (alv 0 %) · {offerLabels[o.status] ?? o.status} · Päätösarvio {shortDate(o.expected_close)}</p></div><Jump to={leadHref(o.lead_id)}>Avaa tarjouksen yhteydenotto</Jump></div>) : <Empty>Ei tarjouksia.</Empty>}</section>
        {r.versions.length > 0 && <section><h3 className="mb-3 text-lg">Sopimusversiot</h3>{r.versions.map(v => { const offer = r.offers.find(o => o.id === v.offer_id); return <details key={v.id} className="border-b py-3"><summary className="cursor-pointer text-sm font-medium">{offer ? label(offer.lead_id) : 'Sopimus'} · Versio {v.version_no} · {v.approved_at ? 'Hyväksytty' : 'Hyväksyntää odottava'}</summary><div className="space-y-2 py-3 text-sm"><p className="whitespace-pre-wrap break-words">{v.content || 'Sisältö puuttuu'}</p><p>{shortDate(v.starts_on)}–{shortDate(v.ends_on)} · {serviceLabel(v.service_key)}</p><p className="break-words">Sopimusehdot: {v.terms || '–'}</p><p className="break-words">Maksuehto: {v.payment_terms || '–'}</p>{offer && <Jump to={leadHref(offer.lead_id)}>Avaa sopimuksen yhteydenotto</Jump>}</div></details>; })}</section>}
      </TabsContent>
      <TabsContent value="tilaukset" className="space-y-6 pt-5"><CustomerFrameworks organizationId={r.organization.id} /><div>{head('Vahvistetut tilaukset ja ostohistoria', ['Projekti', 'Alkaa', 'Päättyy', 'Vahvistettu', 'Myyntivastuu', 'Arvo € (alv 0 %)', 'Maksuehto'], () => r.orders.map(o => [label(o.lead_id), shortDate(o.starts_on), shortDate(o.ends_on), shortDate(o.confirmed_at), person(o.owner_id), Number(o.total_net).toLocaleString('fi-FI', { minimumFractionDigits: 2 }), o.payment_terms ?? '']), r.orders.length)}{billingData.isError ? <p role="alert" className="text-sm text-destructive">Laskutusjonon tietoja ei voitu hakea.</p> : billingData.isPending ? <p role="status">Ladataan laskutusjonoa…</p> : <p className="py-3 text-sm">{due.length} sopimuksen erää laskutusvalmiina · {r.orders.filter(o => !billingData.data?.billingPlans?.some(p => p.order_id === o.id)).length} tilauksen laskutustapa vahvistamatta</p>}{r.orders.length ? r.orders.map(o => { const version = r.versions.find(v => v.id === o.offer_version_id); return <div key={o.id} className="space-y-3 border-b py-5"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h4 className="break-words text-base">{label(o.lead_id)} · {shortDate(o.starts_on)}–{shortDate(o.ends_on)}</h4><p className="mt-1 text-sm text-muted-foreground">Vahvistettu {shortDate(o.confirmed_at)} · Myyntivastuu {person(o.owner_id)}</p></div><p className="font-semibold">{money(Number(o.total_net))} (alv 0 %)</p></div>{version?.content && <p className="whitespace-pre-wrap break-words text-sm">{version.content}</p>}<p className="break-words text-sm text-muted-foreground">Maksuehto: {o.payment_terms}</p><OrderApprovalHistory order={o} person={person} /><CaseNextStep leadId={o.lead_id} record={r} person={person} orderId={o.id} offerId={version?.offer_id} /><BillingPlanPanel orderId={o.id} projectNumber={orderNumber(o.id)} /><div className="flex flex-wrap gap-2"><Jump to={leadHref(o.lead_id)}>Avaa tilauksen yhteydenotto</Jump>{r.deliveries.filter(d => d.order_id === o.id).map(d => <Jump key={d.id} to={deliveryHref(d.id)}>Avaa koulutuskortti</Jump>)}</div>{r.handoffs.filter(h => h.order_id === o.id).map(h => <p key={h.id} className="text-xs text-muted-foreground">{projectNo(orderNumber(h.order_id))} · Luovutus {shortDate(h.handed_at)} · {h.cancelled_at ? 'Peruttu' : programmeLabels[h.company_state ?? ''] ?? h.company_state ?? 'Luovutettu'} · Tuotantovastuu {person(h.production_owner_id)}</p>)}</div>; }) : <Empty>Ei vahvistettuja tilauksia.</Empty>}</div></TabsContent>
      <TabsContent value="koulutukset" className="space-y-7 pt-5"><section>{head('Koulutustoteutukset', ['Projektinumero', 'Koulutus', 'Tila', 'Tuotantovastuu'], () => r.deliveries.map(d => [projectNo(orderNumber(d.order_id)) ?? '', d.title, d.production_status, person(d.production_owner_id)]), r.deliveries.length)}{r.deliveries.length ? r.deliveries.map(d => <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-4"><div className="min-w-0"><h4 className="break-words text-base">{projectNo(orderNumber(d.order_id))} {d.title}</h4><p className="mt-1 text-sm text-muted-foreground">{d.production_status} · Tuotantovastuu {person(d.production_owner_id)}</p></div><Jump to={deliveryHref(d.id)}>Avaa koulutuskortti</Jump></div>) : <Empty>Ei koulutustoteutuksia.</Empty>}</section><section>{head('Koulutusohjelmien versiot', ['Projekti', 'Versio', 'Tila', 'Luotu'], () => r.programmes.map(x => [label(x.case_lead_id), x.revision, programmeLabels[x.state] ?? x.state, shortDate(x.created_at)]), r.programmes.length)}{r.programmes.length ? r.programmes.map(p => <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-4"><p className="text-sm">{label(p.case_lead_id)} · Versio {p.revision} · {programmeLabels[p.state] ?? p.state} · {shortDate(p.created_at)}</p><Jump to={leadHref(p.case_lead_id)}>Avaa koulutusohjelma</Jump></div>) : <Empty>Ei valmisteltuja koulutusohjelmia.</Empty>}</section></TabsContent>
      <TabsContent value="tiedostot" className="pt-5"><CustomerFiles scope={fileScope} leads={fileLeads} deliveries={fileDeliveries} person={person} /></TabsContent>
      <TabsContent value="historia" className="space-y-7 pt-5">{r.orders.map(o => <OrderApprovalHistory key={o.id} order={o} person={person} />)}<section>{head('Sovitut tehtävät', CUSTOMER_TASK_EXPORT_HEADERS, () => customerTaskExportRows(r, person), r.allTasks.length)}{r.allTasks.length ? r.allTasks.map(t => <div key={`${t.kind}-${t.id}`} className="flex flex-wrap items-center justify-between gap-3 border-b py-4"><div className="min-w-0"><p className="flex items-start gap-2 break-words text-sm font-medium">{t.completedAt ? <Check className="h-4 w-4 shrink-0 text-primary" /> : <Clock className="h-4 w-4 shrink-0" />}{t.title}</p><p className="text-sm text-primary">{t.leadId ? label(t.leadId) : DIRECT_TARGET}</p><p className="mt-1 text-xs text-muted-foreground">{dateTime(t.dueAt)} · {person(t.ownerId)} · {taskState(t)}</p></div>{t.leadId ? <Jump to={leadHref(t.leadId)}>Avaa tehtävän yhteydenotto</Jump> : <Button variant="outline" size="sm" onClick={() => setParams(prev => { const n = new URLSearchParams(prev); n.set('osio', 'yhteenveto'); n.set('tehtava', t.id); return n; }, { replace: true })}>Avaa tehtävä</Button>}</div>) : <Empty>Ei sovittuja tehtäviä.</Empty>}</section><section>{head('Yhteydenpitohistoria', ['Ajankohta', 'Projekti', 'Tapa', 'Yhteenveto'], () => r.interactions.map(i => [dateTime(i.occurred_at), label(i.lead_id), historyLabels[i.kind] ?? i.kind, i.summary]), r.interactions.length)}{r.interactions.length ? r.interactions.map(i => <div key={i.id} className="space-y-2 border-b py-4"><p className="text-xs text-muted-foreground">{label(i.lead_id)} · {historyLabels[i.kind] ?? i.kind} · {dateTime(i.occurred_at)}</p><p className="whitespace-pre-wrap break-words text-sm">{i.summary}</p><Jump to={leadHref(i.lead_id)}>Avaa lähdeyhteydenotto</Jump></div>) : <Empty>Ei kirjattua yhteydenpitoa.</Empty>}</section></TabsContent>
    </Tabs>
  </div>;
}