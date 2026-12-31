import { NoEmailContacts } from './NoEmailContacts';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FRAMEWORKS_KEY, useFrameworks, type FrameworkData } from '@/hooks/useFrameworks';
import { PIPELINE_ORDERS_KEY } from '@/hooks/usePipelineOrders';
import { CRM_SERVICES, money } from '@/lib/crm';
import { boardRows } from '@/lib/productionBoard';
import type { ProductionData } from '@/lib/productionCenter';
import { funnelLabel } from '@/lib/productionFunnel';
import { salesTaskHref, trainingTaskHref } from '@/lib/workspaceNextStep';
import { FRAMEWORK_STATUS, VAT_OPTIONS, activationGaps, endingSoon, frameworkError, frameworkHref, frameworkSummary, helsinkiDay, orderWarnings, parseAmount, parseSeveraNumbers, severaNumbersGap, priceLines, priceVersionFor, type Framework, type FrameworkSummary } from '@/lib/frameworks';
import { Choice } from './CrmWorkspace';
import { ListExport } from './ListExport';
import { StepButton } from './StepButton';

const db = supabase as any;
const day = (s: string | null) => (s ? new Intl.DateTimeFormat('fi-FI', { timeZone: 'UTC' }).format(new Date(s)) : '–');
const num = (n: number) => new Intl.NumberFormat('fi-FI', { maximumFractionDigits: 2 }).format(n);
const TONE: Record<Framework['status'], 'default' | 'secondary' | 'outline'> = { voimassa: 'default', luonnos: 'secondary', paattynyt: 'outline' };
type Team = { id: string; email: string }[];
type Line = { description: string; unit: string; price: string };
const APPROVAL: [string, string][] = [['sahkoposti', 'Sähköposti'], ['allekirjoitus', 'Allekirjoitus'], ['suullinen_muistio', 'Suullinen, muistio']];

function Field({ label, id, children, hint }: { label: string; id: string; children: React.ReactNode; hint?: string }) {
  return <div className="min-w-0 space-y-1"><label htmlFor={id} className="text-xs font-medium text-muted-foreground">{label}</label>{children}{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>;
}

export function SummaryLine({ f, s }: { f: Framework; s: FrameworkSummary }) {
  return <p className="text-sm text-muted-foreground">Tilattu {money(s.orderedAmount)} · {s.orders} tilausta · toteutettu {money(s.deliveredAmount)}
    {s.remainingAmount !== null && <> · katosta jäljellä {money(s.remainingAmount)} / {money(Number(f.cap_amount))}</>}
    {s.remainingQuantity !== null && <> · määrästä jäljellä {num(s.remainingQuantity)} / {num(Number(f.cap_quantity))}</>}</p>;
}

/** Orders whose training has ended (or is archived) count as delivered. */
function useDelivered(data: ProductionData, now: Date) {
  return useMemo(() => {
    const rows = new Map(boardRows(data, now, undefined, true).map(r => [r.id, r]));
    const stage = new Map<string, { label: string; deliveryId: string }>(); const delivered = new Set<string>();
    for (const d of data.deliveries) {
      if (!d.order_id) continue; const row = rows.get(d.id); const archived = !!(d as { archived_at?: string | null }).archived_at;
      stage.set(d.order_id, { deliveryId: d.id, label: archived ? 'Arkistoitu' : (row && funnelLabel(row.stage)) ?? 'Tuotannossa' });
      if (archived || row?.stage === 'paattynyt') delivered.add(d.order_id);
    }
    return { stage, delivered };
  }, [data, now]);
}

/** Tuotanto → Puitesopimukset: the agreements, what has been ordered under each, and the card of the one in the URL. */
export function FrameworksPanel({ data, now, team, email }: { data: ProductionData; now: Date; team: Team; email: (id: string | null) => string }) {
  const [params, setParams] = useSearchParams(); const query = useFrameworks(); const today = helsinkiDay(now);
  const { stage, delivered } = useDelivered(data, now);
  const [showEnded, setShowEnded] = useState(false); const [creating, setCreating] = useState(false);
  const openId = params.get('puite'); const presetOrg = params.get('uusi');
  const set = (k: string, v: string | null) => { const n = new URLSearchParams(params); v ? n.set(k, v) : n.delete(k); if (k === 'puite') n.delete('uusi'); setParams(n); };
  useEffect(() => { if (presetOrg) setCreating(true); }, [presetOrg]);
  if (query.isPending) return <p role="status" className="text-sm">Ladataan puitesopimuksia…</p>;
  if (query.isError) return <p role="alert" className="text-sm text-destructive">Puitesopimuksia ei voitu hakea.</p>;
  const d = query.data; const org = (id: string) => d.organizations.find(o => o.id === id)?.name ?? 'Asiakas';
  const list = d.frameworks.filter(f => showEnded || f.status !== 'paattynyt'); const ended = d.frameworks.length - d.frameworks.filter(f => f.status !== 'paattynyt').length;
  const open = d.frameworks.find(f => f.id === openId);
  return <section aria-label="Puitesopimukset" className="space-y-4">
    <div className="flex flex-wrap items-start gap-3"><div className="mr-auto min-w-0"><h2 className="text-lg font-semibold text-keuda-navy-section">Puitesopimukset</h2>
      <p className="text-sm text-muted-foreground">Sopimukset, joista asiakas tilaa koulutuksia sovituilla hinnoilla ilman uutta tarjousta. Jokainen tilaus kulkee suppilossa omana koulutuksenaan.</p></div>
      <div className="flex flex-wrap gap-2">{list.length > 0 && <ListExport title="Puitesopimukset" headers={['Puitesopimus', 'Asiakas', 'Tila', 'Voimassa alkaen', 'Voimassa asti', 'Sopimusviite', 'Severa-numerot', 'Tuotantovastuu', 'Tilauksia', 'Tilattu € (alv 0 %)', 'Toteutettu € (alv 0 %)']} criteria={`${showEnded ? 'Kaikki puitesopimukset' : 'Voimassa olevat ja luonnokset'}: ${list.length} riviä.`} rows={() => list.map(f => { const s = frameworkSummary(f, d.orders, delivered); return [f.name, org(f.organization_id), FRAMEWORK_STATUS[f.status], day(f.valid_from), day(f.valid_to), f.contract_ref ?? '', (f.severa_numbers ?? []).join(', '), email(f.production_owner_id), s.orders, s.orderedAmount.toLocaleString('fi-FI', { minimumFractionDigits: 2 }), s.deliveredAmount.toLocaleString('fi-FI', { minimumFractionDigits: 2 })]; })} />}<Button onClick={() => setCreating(true)}><Plus className="mr-1.5 h-4 w-4" aria-hidden />Uusi puitesopimus</Button></div></div>
    {list.length === 0 && <p className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">Ei puitesopimuksia. Lisää uusi tästä tai tee hyväksytystä tarjouksesta puitesopimus tarjouksen valikosta.</p>}
    <ul className="space-y-2">{list.map(f => { const s = frameworkSummary(f, d.orders, delivered); const soon = endingSoon(f, today);
      return <li key={f.id} data-ui="card" className="flex flex-wrap items-center gap-3 rounded-lg border bg-background p-4">
        <div className="mr-auto min-w-0 space-y-1"><p className="break-words font-medium">{f.name} <Badge variant={TONE[f.status]} className="ml-1 align-middle">{FRAMEWORK_STATUS[f.status]}</Badge></p>
          <p className="break-words text-sm text-primary">{org(f.organization_id)}</p>
          <p className="text-xs text-muted-foreground">{day(f.valid_from)}–{day(f.valid_to)}{f.contract_ref ? ` · ${f.contract_ref}` : ''}{f.severa_numbers?.length ? ` · Severa ${f.severa_numbers.join(', ')}` : ''} · Tuotantovastuu {email(f.production_owner_id)}</p>
          <SummaryLine f={f} s={s} />
          {soon !== null && <p className="flex items-center gap-1.5 text-xs font-medium text-ws-warn"><AlertTriangle className="h-3.5 w-3.5" aria-hidden />{soon < 0 ? 'Voimassaolo on päättynyt – merkitse päättyneeksi tai jatka voimassaoloa' : `Voimassaolo päättyy ${soon} päivän päästä`}</p>}</div>
        <Button variant="outline" onClick={() => set('puite', f.id)}>Avaa puitesopimus<ArrowRight className="ml-2 h-4 w-4" aria-hidden /></Button></li>; })}</ul>
    {ended > 0 && <Button variant="link" className="px-0" onClick={() => setShowEnded(v => !v)}>{showEnded ? 'Piilota päättyneet' : `Näytä päättyneet (${ended})`}</Button>}
    <NewFramework open={creating} presetOrg={presetOrg} data={d} onClose={() => { setCreating(false); if (presetOrg) set('uusi', null); }} onCreated={id => { setCreating(false); set('puite', id); }} />
    {open && <FrameworkCard key={open.id} f={open} data={d} stage={stage} summary={frameworkSummary(open, d.orders, delivered)} today={today} team={team} email={email} onClose={() => set('puite', null)} />}
  </section>;
}

function useRefresh() {
  const qc = useQueryClient();
  return () => Promise.all([FRAMEWORKS_KEY, PIPELINE_ORDERS_KEY, ['production_data'], ['flow_board'], ['company_handoffs']].map(k => qc.invalidateQueries({ queryKey: k })));
}

function NewFramework({ open, presetOrg, data, onClose, onCreated }: { open: boolean; presetOrg: string | null; data: FrameworkData; onClose: () => void; onCreated: (id: string) => void }) {
  const [org, setOrg] = useState(''); const [search, setSearch] = useState(''); const [name, setName] = useState(''); const [busy, setBusy] = useState(false); const refresh = useRefresh();
  useEffect(() => { if (open) { setOrg(presetOrg ?? ''); setSearch(''); setName(''); } }, [open, presetOrg]);
  const q = search.trim().toLowerCase(); const hits = q.length < 2 ? [] : data.organizations.filter(o => o.name.toLowerCase().includes(q) || (o.business_id ?? '').includes(q)).slice(0, 8);
  const chosen = data.organizations.find(o => o.id === org);
  const missing = [!chosen && 'Asiakas', name.trim().length < 2 && 'Puitesopimuksen nimi'].filter(Boolean) as string[];
  const save = async () => {
    const id = crypto.randomUUID(); setBusy(true);
    const { error } = await db.rpc('crm_framework_save', { p_id: id, p: { organization_id: org, name: name.trim() } }); setBusy(false);
    if (error) return toast.error(frameworkError(error.message));
    await refresh(); toast.success('Puitesopimus tallennettu luonnoksena'); onCreated(id);
  };
  return <Dialog open={open} onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="ws-dialog max-w-lg">
    <DialogHeader><DialogTitle>Uusi puitesopimus</DialogTitle><DialogDescription>Valitse asiakas ja anna sopimukselle nimi. Hinnat, ehdot ja voimassaolo täytetään seuraavaksi; sopimus on luonnos, kunnes merkitset sen voimassa olevaksi.</DialogDescription></DialogHeader>
    <div className="space-y-3">
      {chosen ? <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 p-3"><p className="min-w-0 break-words text-sm"><span className="font-medium">{chosen.name}</span>{chosen.business_id ? ` · ${chosen.business_id}` : ' · Y-tunnus puuttuu'}</p><Button size="sm" variant="ghost" onClick={() => setOrg('')}>Vaihda</Button></div>
        : <Field label="Asiakas asiakasrekisteristä" id="fw-org"><Input id="fw-org" type="search" placeholder="Hae nimellä tai Y-tunnuksella" value={search} onChange={e => setSearch(e.target.value)} />
          {hits.length > 0 && <ul className="divide-y rounded-md border">{hits.map(o => <li key={o.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => setOrg(o.id)}>{o.name}{o.business_id ? ` · ${o.business_id}` : ''}</button></li>)}</ul>}
          {q.length >= 2 && hits.length === 0 && <p className="text-xs text-muted-foreground">Asiakasta ei löytynyt. <Link className="underline" to="/admin/asiakkaat">Lisää asiakas asiakasrekisteriin</Link> ja palaa tähän.</p>}</Field>}
      <Field label="Puitesopimuksen nimi" id="fw-name" hint="Esim. Ensiapukoulutukset 2026–2028"><Input id="fw-name" maxLength={200} value={name} onChange={e => setName(e.target.value)} /></Field>
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Peruuta</Button><StepButton busy={busy} missing={missing} onRun={save}>Tallenna luonnos</StepButton></div>
    </div></DialogContent></Dialog>;
}

function PriceEditor({ lines, onChange, idPrefix }: { lines: Line[]; onChange: (l: Line[]) => void; idPrefix: string }) {
  const edit = (i: number, k: keyof Line, v: string) => onChange(lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  return <div className="space-y-2">{lines.map((l, i) => <div key={i} className="grid grid-cols-[1fr_7rem_7rem_auto] items-end gap-2">
    <Field label={i === 0 ? 'Hinnoiteltava asia' : ''} id={`${idPrefix}-d-${i}`}><Input id={`${idPrefix}-d-${i}`} aria-label={`Hinnastorivi ${i + 1}: kuvaus`} placeholder="Esim. Koulutuspäivä" maxLength={300} value={l.description} onChange={e => edit(i, 'description', e.target.value)} /></Field>
    <Field label={i === 0 ? 'Yksikkö' : ''} id={`${idPrefix}-u-${i}`}><Input id={`${idPrefix}-u-${i}`} aria-label={`Hinnastorivi ${i + 1}: yksikkö`} placeholder="päivä" maxLength={40} value={l.unit} onChange={e => edit(i, 'unit', e.target.value)} /></Field>
    <Field label={i === 0 ? '€ (alv 0 %)' : ''} id={`${idPrefix}-p-${i}`}><Input id={`${idPrefix}-p-${i}`} aria-label={`Hinnastorivi ${i + 1}: yksikköhinta`} inputMode="decimal" value={l.price} onChange={e => edit(i, 'price', e.target.value)} /></Field>
    <Button size="icon" variant="ghost" aria-label={`Poista hinnastorivi ${i + 1}`} onClick={() => onChange(lines.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button></div>)}
    <Button size="sm" variant="outline" onClick={() => onChange([...lines, { description: '', unit: 'päivä', price: '' }])}><Plus className="mr-1.5 h-4 w-4" aria-hidden />Lisää hinnastorivi</Button></div>;
}
const lineGaps = (lines: Line[]) => lines.some(l => !l.description.trim() || parseAmount(l.price) === null) ? ['Hinnaston riveillä kuvaus ja hinta'] : [];
const linePayload = (lines: Line[]) => lines.map(l => ({ description: l.description.trim(), unit: l.unit.trim() || 'kpl', unit_price: Math.round((parseAmount(l.price) ?? 0) * 100) / 100 }));

function FrameworkCard({ f, data, stage, summary, today, team, email, onClose }: { f: Framework; data: FrameworkData; stage: Map<string, { label: string; deliveryId: string }>; summary: FrameworkSummary; today: string; team: Team; email: (id: string | null) => string; onClose: () => void }) {
  const refresh = useRefresh(); const draft = f.status === 'luonnos'; const org = data.organizations.find(o => o.id === f.organization_id);
  const prices = data.prices.filter(p => p.framework_id === f.id); const currentVersion = priceVersionFor(prices, today); const versions = [...new Set(prices.map(p => p.version_no))].sort((a, b) => b - a);
  const initial = () => ({ name: f.name, contract_ref: f.contract_ref ?? '', valid_from: f.valid_from ?? '', valid_to: f.valid_to ?? '', sales_owner_id: f.sales_owner_id, production_owner_id: f.production_owner_id, service_key: f.service_key,
    vat_basis: f.vat_basis ?? '', vat_rate: f.vat_rate === null ? '' : String(f.vat_rate).replace('.', ','), vat_reason: f.vat_reason ?? '', terms: f.terms ?? '', payment_terms: f.payment_terms ?? '', billing_mode: f.billing_mode ?? '',
    duration: f.model.duration ?? '', delivery: f.model.delivery ?? '', participants: f.model.participants ?? '', programme: f.model.programme ?? '',
    cap_amount: f.cap_amount === null ? '' : String(f.cap_amount).replace('.', ','), cap_quantity: f.cap_quantity === null ? '' : String(f.cap_quantity).replace('.', ','), estimated_value: f.estimated_value === null ? '' : String(f.estimated_value).replace('.', ','), note: f.note ?? '', severa: (f.severa_numbers ?? []).join(', ') });
  const [v, setV] = useState(initial); const [lines, setLines] = useState<Line[]>(() => priceLines(prices, 1).map(p => ({ description: p.description, unit: p.unit, price: String(p.unit_price).replace('.', ',') })));
  const [busy, setBusy] = useState(false); const [panel, setPanel] = useState<'order' | 'prices' | null>(null);
  // After a save the form shows what the server stored (trimmed texts, the VAT rate of the chosen handling).
  useEffect(() => { setV(initial()); setLines(priceLines(prices, 1).map(p => ({ description: p.description, unit: p.unit, price: String(p.unit_price).replace('.', ',') }))); }, [f.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const up = (k: keyof ReturnType<typeof initial>) => (e: { target: { value: string } } | string) => setV(s => ({ ...s, [k]: typeof e === 'string' ? e : e.target.value }));
  // The current owners stay selectable even when the team directory has not loaded or no longer lists them.
  const teamOptions = [...team.map(m => [m.id, m.email] as [string, string]), ...[...new Set([f.sales_owner_id, f.production_owner_id])].filter(id => !team.some(m => m.id === id)).map(id => [id, email(id)] as [string, string])];
  const badNumber = ([['cap_amount', 'Enimmäisarvo'], ['cap_quantity', 'Enimmäismäärä'], ['estimated_value', 'Arvioitu kokonaisarvo'], ...(draft && v.vat_basis === 'muu' ? [['vat_rate', 'ALV-prosentti']] : [])] as [keyof ReturnType<typeof initial>, string][]).filter(([k]) => v[k].trim() && parseAmount(v[k]) === null).map(([, l]) => l);
  const saveGaps = [v.name.trim().length < 2 && 'Puitesopimuksen nimi', v.valid_from && v.valid_to && v.valid_to < v.valid_from && 'Loppupäivä ennen alkupäivää', ...badNumber, severaNumbersGap(v.severa), ...(draft ? lineGaps(lines) : [])].filter(Boolean) as string[];
  const payload = () => {
    const vat = VAT_OPTIONS.find(o => o[0] === v.vat_basis);
    const base = { name: v.name.trim(), contract_ref: v.contract_ref, valid_from: v.valid_from, valid_to: v.valid_to, sales_owner_id: v.sales_owner_id, production_owner_id: v.production_owner_id,
      model: { duration: v.duration, delivery: v.delivery, participants: v.participants, programme: v.programme }, cap_amount: parseAmount(v.cap_amount) ?? '', cap_quantity: parseAmount(v.cap_quantity) ?? '', estimated_value: parseAmount(v.estimated_value) ?? '', note: v.note, severa_numbers: parseSeveraNumbers(v.severa) };
    return draft ? { ...base, service_key: v.service_key, vat_basis: v.vat_basis, vat_rate: vat ? vat[2] ?? parseAmount(v.vat_rate) ?? '' : '', vat_reason: v.vat_reason, terms: v.terms, payment_terms: v.payment_terms, billing_mode: v.billing_mode, prices: linePayload(lines) } : base;
  };
  const call = async (fn: string, args: Record<string, unknown>, done: string, after?: () => void) => {
    setBusy(true); const { error } = await db.rpc(fn, args); setBusy(false);
    if (error) { toast.error(frameworkError(error.message)); return false; }
    await refresh(); toast.success(done); after?.(); return true;
  };
  const save = () => call('crm_framework_save', { p_id: f.id, p: payload(), p_expected: f.updated_at }, 'Puitesopimus tallennettu');
  const dirty = JSON.stringify(v) !== JSON.stringify(initial()) || (draft && JSON.stringify(linePayload(lines)) !== JSON.stringify(priceLines(prices, 1).map(p => ({ description: p.description, unit: p.unit, unit_price: p.unit_price }))));
  const gaps = [...(dirty ? ['Tallenna muutokset ensin'] : []), ...activationGaps(f, prices, !!org?.business_id)];
  const orders = data.orders.filter(o => o.framework_id === f.id);
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}><DialogContent className="ws-dialog max-h-[92vh] max-w-4xl overflow-y-auto">
    <DialogHeader><DialogTitle className="break-words">{f.name} <Badge variant={TONE[f.status]} className="ml-1 align-middle">{FRAMEWORK_STATUS[f.status]}</Badge></DialogTitle>
      <DialogDescription>{org?.name ?? 'Asiakas'}{org?.business_id ? ` · ${org.business_id}` : ' · Y-tunnus puuttuu'} · <Link className="underline" to={`/admin/asiakkaat/${f.organization_id}`}>Avaa asiakaskortti</Link></DialogDescription></DialogHeader>

    {!draft && <section aria-label="Tilaukset puitesopimuksesta" className="space-y-3 rounded-lg border bg-muted/30 p-4">
      <div className="flex flex-wrap items-center gap-3"><div className="mr-auto min-w-0"><h3 className="text-base font-semibold">Tilaukset ja koulutukset</h3><SummaryLine f={f} s={summary} /></div>
        {f.status === 'voimassa' && panel !== 'order' && <Button onClick={() => setPanel('order')}><Plus className="mr-1.5 h-4 w-4" aria-hidden />Uusi tilaus puitesopimuksesta</Button>}</div>
      {panel === 'order' && <NewOrder f={f} prices={prices} summary={summary} today={today} onClose={() => setPanel(null)} refresh={refresh} />}
      {orders.length === 0 ? <p className="text-sm text-muted-foreground">Tästä puitesopimuksesta ei ole vielä tilattu.</p> : <ul className="divide-y rounded-md border bg-background">{orders.map(o => { const st = stage.get(o.id);
        return <li key={o.id} className="flex flex-wrap items-center gap-3 p-3 text-sm"><div className="mr-auto min-w-0"><p className="font-medium">{day(o.starts_on)}{o.ends_on !== o.starts_on ? `–${day(o.ends_on)}` : ''} · {money(o.total_net)}{o.cancelled_at && <Badge variant="outline" className="ml-2">Peruttu</Badge>}</p>
          <p className="text-xs text-muted-foreground">{st ? st.label : 'Odottaa luovutusta tuotannolle'} · hinnasto {o.framework_price_version ?? '–'}{o.framework_exception ? ` · Poikkeus: ${o.framework_exception}` : ''}</p></div>
          {st ? <Button asChild size="sm" variant="outline"><Link to={trainingTaskHref(st.deliveryId, 'yhteenveto')}>Avaa koulutus</Link></Button> : o.lead_id && <Button asChild size="sm" variant="outline"><Link to={salesTaskHref(o.lead_id, 'order', undefined, o.id)}>Avaa tilaus myynnissä</Link></Button>}</li>; })}</ul>}
    </section>}

    <section aria-label="Sopimuksen tiedot" className="space-y-3"><h3 className="text-base font-semibold">Sopimuksen tiedot</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Puitesopimuksen nimi" id="fwc-name"><Input id="fwc-name" maxLength={200} value={v.name} onChange={up('name')} /></Field>
        <Field label="Sopimusviite tai hankintanumero" id="fwc-ref"><Input id="fwc-ref" maxLength={200} value={v.contract_ref} onChange={up('contract_ref')} /></Field>
        <Field label="Severan projektinumerot (valinnainen)" id="fwc-severa" hint="Useita numeroita pilkulla erotettuna. Sama numero voi olla vain yhdellä puitesopimuksella."><Input id="fwc-severa" maxLength={320} placeholder="Esim. 1452, 1533" value={v.severa} onChange={up('severa')} /></Field>
        <div className="hidden sm:block" aria-hidden />
        <Field label="Voimassa alkaen" id="fwc-from"><Input id="fwc-from" type="date" value={v.valid_from} onChange={up('valid_from')} /></Field>
        <Field label="Voimassa asti" id="fwc-to"><Input id="fwc-to" type="date" value={v.valid_to} onChange={up('valid_to')} /></Field>
        <Choice label="Myynnin vastuuhenkilö" value={v.sales_owner_id} onChange={up('sales_owner_id')} options={teamOptions} />
        <Choice label="Tuotannon vastuuhenkilö" value={v.production_owner_id} onChange={up('production_owner_id')} options={teamOptions} />
      </div></section>

    <section aria-label="Hinnat ja ehdot" className="space-y-3"><h3 className="text-base font-semibold">Hinnat ja ehdot</h3>
      {!draft && <p className="text-sm text-muted-foreground">Ehdot ja hinnasto on lukittu, koska sopimus on merkitty voimassa olevaksi. Hinnanmuutos tehdään uutena hinnastona; aiemmat tilaukset säilyttävät hintansa.</p>}
      {draft ? <>
        <div className="grid gap-3 sm:grid-cols-2">
          <Choice label="Palvelu" value={v.service_key} onChange={up('service_key')} options={Object.entries(CRM_SERVICES).filter(([k]) => k !== 'all') as [string, string][]} />
          <Choice label="ALV-käsittely" value={v.vat_basis} onChange={up('vat_basis')} options={VAT_OPTIONS.map(o => [o[0], o[1]] as [string, string])} />
          {v.vat_basis === 'muu' && <Field label="ALV-prosentti" id="fwc-vat"><Input id="fwc-vat" inputMode="decimal" value={v.vat_rate} onChange={up('vat_rate')} /></Field>}
          {v.vat_basis && v.vat_basis !== 'yleinen' && <Field label="ALV-käsittelyn peruste" id="fwc-vatr"><Input id="fwc-vatr" maxLength={500} value={v.vat_reason} onChange={up('vat_reason')} /></Field>}
          <Field label="Maksuehto" id="fwc-pay"><Input id="fwc-pay" maxLength={500} placeholder="Esim. 14 pv netto" value={v.payment_terms} onChange={up('payment_terms')} /></Field>
          <Choice label="Laskutus tilauksittain" value={v.billing_mode || 'none'} onChange={x => up('billing_mode')(x === 'none' ? '' : x)} options={[['none', 'Valitaan tilauksella'], ['end', 'Koulutuksen päätyttyä'], ['start', 'Koulutuksen alkaessa']]} />
        </div>
        <Field label="Sopimusehdot" id="fwc-terms"><Textarea id="fwc-terms" rows={3} maxLength={4000} value={v.terms} onChange={up('terms')} /></Field>
        <h4 className="text-sm font-semibold">Hinnasto</h4><PriceEditor lines={lines} onChange={setLines} idPrefix="fwc" />
      </> : <>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2"><div><dt className="text-xs text-muted-foreground">ALV</dt><dd>{VAT_OPTIONS.find(o => o[0] === f.vat_basis)?.[1] ?? '–'}{f.vat_reason ? ` · ${f.vat_reason}` : ''}</dd></div><div><dt className="text-xs text-muted-foreground">Maksuehto</dt><dd className="break-words">{f.payment_terms}</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Sopimusehdot</dt><dd className="whitespace-pre-wrap break-words">{f.terms}</dd></div></dl>
        {versions.map(n => { const rows = priceLines(prices, n); return <div key={n} className="rounded-md border"><p className="border-b bg-muted/40 px-3 py-1.5 text-xs font-medium">Hinnasto {n}{rows[0]?.valid_from ? ` · voimassa ${day(rows[0].valid_from)} alkaen` : ''}{n === currentVersion ? ' · käytössä nyt' : ''}</p>
          <ul className="divide-y text-sm">{rows.map(p => <li key={p.line_no} className="flex justify-between gap-3 px-3 py-1.5"><span className="min-w-0 break-words">{p.description}</span><span className="shrink-0 tabular-nums">{money(p.unit_price)} / {p.unit}</span></li>)}</ul></div>; })}
        {f.status === 'voimassa' && (panel === 'prices' ? <NewPrices f={f} current={priceLines(prices, versions[0])} today={today} busy={busy} onClose={() => setPanel(null)} run={call} /> : <Button size="sm" variant="outline" onClick={() => setPanel('prices')}>Uusi hinnasto (hinnanmuutos)</Button>)}
      </>}</section>

    <section aria-label="Toteutusmalli" className="space-y-3"><h3 className="text-base font-semibold">Toteutusmalli</h3>
      <p className="text-sm text-muted-foreground">Nämä tulevat jokaisen tilauksen pohjaksi, jotta niitä ei kirjoiteta uudelleen.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Kesto" id="fwc-dur"><Input id="fwc-dur" maxLength={200} placeholder="Esim. 2 päivää, 16 h" value={v.duration} onChange={up('duration')} /></Field>
        <Field label="Toteutustapa" id="fwc-del"><Input id="fwc-del" maxLength={200} placeholder="Esim. lähiopetus asiakkaan tiloissa" value={v.delivery} onChange={up('delivery')} /></Field>
        <Field label="Osallistujia" id="fwc-part"><Input id="fwc-part" maxLength={200} placeholder="Esim. enintään 15" value={v.participants} onChange={up('participants')} /></Field></div>
      <Field label="Ohjelman runko" id="fwc-prog"><Textarea id="fwc-prog" rows={4} maxLength={8000} value={v.programme} onChange={up('programme')} /></Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Enimmäisarvo € (valinnainen)" id="fwc-capa"><Input id="fwc-capa" inputMode="decimal" value={v.cap_amount} onChange={up('cap_amount')} /></Field>
        <Field label="Enimmäismäärä (valinnainen)" id="fwc-capq" hint="Tilattujen rivien määrä yhteensä, esim. päivät"><Input id="fwc-capq" inputMode="decimal" value={v.cap_quantity} onChange={up('cap_quantity')} /></Field>
        <Field label="Arvioitu kokonaisarvo €" id="fwc-est" hint="Ei lasketa toteutuneeseen myyntiin"><Input id="fwc-est" inputMode="decimal" value={v.estimated_value} onChange={up('estimated_value')} /></Field></div>
      <Field label="Muistiinpanot" id="fwc-note"><Textarea id="fwc-note" rows={2} maxLength={2000} value={v.note} onChange={up('note')} /></Field>
      <p className="pb-2 text-sm text-muted-foreground">Sopimusasiakirja liitetään <Link className="underline" to={`/admin/asiakkaat/${f.organization_id}`}>asiakaskortin Tiedostot-välilehdelle</Link>.</p></section>

    <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-wrap items-center justify-end gap-2 border-t bg-background px-6 py-3">
      {draft && <Button variant="ghost" className="mr-auto text-destructive" disabled={busy} onClick={() => { if (window.confirm('Poistetaanko puitesopimuksen luonnos?')) void call('crm_framework_delete_draft', { p_id: f.id }, 'Luonnos poistettu', onClose); }}><Trash2 className="mr-1.5 h-4 w-4" aria-hidden />Poista luonnos</Button>}
      {f.status === 'voimassa' && <Button variant="outline" className="mr-auto" disabled={busy} onClick={() => { if (window.confirm('Merkitäänkö puitesopimus päättyneeksi? Uusia tilauksia ei voi sen jälkeen tehdä; nykyiset tilaukset ja koulutukset jatkuvat.')) void call('crm_framework_set_status', { p_id: f.id, p_status: 'paattynyt' }, 'Puitesopimus merkitty päättyneeksi'); }}>Merkitse päättyneeksi</Button>}
      {f.status === 'paattynyt' && <Button variant="outline" className="mr-auto" disabled={busy} onClick={() => void call('crm_framework_set_status', { p_id: f.id, p_status: 'voimassa' }, 'Puitesopimus palautettu voimaan')}>Palauta voimaan</Button>}
      <StepButton variant={draft ? 'outline' : 'default'} busy={busy} missing={saveGaps} onRun={save}>Tallenna</StepButton>
      {draft && <StepButton busy={busy} missing={gaps} onRun={() => { if (window.confirm('Merkitäänkö puitesopimus voimassa olevaksi? Ehdot ja hinnasto lukittuvat.')) void call('crm_framework_set_status', { p_id: f.id, p_status: 'voimassa' }, 'Puitesopimus on voimassa – siitä voi nyt tilata'); }}>Merkitse voimassa olevaksi</StepButton>}
    </div>
  </DialogContent></Dialog>;
}

function NewPrices({ f, current, today, busy, onClose, run }: { f: Framework; current: { description: string; unit: string; unit_price: number }[]; today: string; busy: boolean; onClose: () => void; run: (fn: string, args: Record<string, unknown>, done: string, after?: () => void) => Promise<boolean> }) {
  const [from, setFrom] = useState(''); const [lines, setLines] = useState<Line[]>(() => current.map(p => ({ description: p.description, unit: p.unit, price: String(p.unit_price).replace('.', ',') })));
  const missing = [!from && 'Hinnaston alkamispäivä', lines.length === 0 && 'Vähintään yksi rivi', ...lineGaps(lines)].filter(Boolean) as string[];
  return <div className="space-y-3 rounded-md border bg-muted/40 p-3"><h4 className="text-sm font-semibold">Uusi hinnasto</h4>
    <Field label="Voimassa alkaen" id="fwp-from" hint="Tästä päivästä alkavat koulutukset hinnoitellaan uudella hinnastolla."><Input id="fwp-from" type="date" min={today} className="max-w-48" value={from} onChange={e => setFrom(e.target.value)} /></Field>
    <PriceEditor lines={lines} onChange={setLines} idPrefix="fwp" />
    <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Peruuta</Button><StepButton busy={busy} missing={missing} onRun={() => void run('crm_framework_new_prices', { p_id: f.id, p_valid_from: from, p_lines: linePayload(lines) }, 'Uusi hinnasto tallennettu', onClose)}>Tallenna uusi hinnasto</StepButton></div></div>;
}

/** A call-off order: rows and quantities from the locked price list, dates, the orderer and the customer's order confirmation. */
function NewOrder({ f, prices, summary, today, onClose, refresh }: { f: Framework; prices: FrameworkData['prices']; summary: FrameworkSummary; today: string; onClose: () => void; refresh: () => Promise<unknown> }) {
  const contacts = useQuery({ queryKey: ['framework_contacts', f.organization_id], queryFn: async () => { const { data, error } = await db.from('crm_contacts').select('id,name,email').eq('organization_id', f.organization_id).order('name'); if (error) throw error; return data as { id: string; name: string; email: string | null }[]; } });
  const [title, setTitle] = useState(f.name); const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [contact, setContact] = useState(''); const [method, setMethod] = useState(''); const [reference, setReference] = useState('');
  const [qty, setQty] = useState<Record<number, string>>({}); const [note, setNote] = useState(''); const [why, setWhy] = useState(''); const [busy, setBusy] = useState(false); const [opKey] = useState(() => crypto.randomUUID()); const [done, setDone] = useState<{ order_id: string; lead_id: string } | null>(null);
  const version = priceVersionFor(prices, from || today); const rows = priceLines(prices, version);
  const picked = rows.map(p => ({ p, q: parseAmount(qty[p.line_no] ?? '') })).filter(x => x.q !== null && x.q > 0) as { p: typeof rows[number]; q: number }[];
  const amount = Math.round(picked.reduce((s, x) => s + x.q * x.p.unit_price, 0) * 100) / 100; const quantity = picked.reduce((s, x) => s + x.q, 0);
  const end = to || from; const warnings = orderWarnings(f, summary, { starts_on: from, ends_on: end, amount, quantity });
  const missing = [title.trim().length < 2 && 'Koulutuksen nimi', !from && 'Koulutuksen alkupäivä', end && from && end < from && 'Loppupäivä ennen alkupäivää', picked.length === 0 && 'Vähintään yhden hinnastorivin määrä',
    Object.values(qty).some(x => x.trim() && parseAmount(x) === null) && 'Määrät numeroina', !contact && 'Tilaajan yhteyshenkilö', !method && 'Tilausvahvistuksen tapa', !reference.trim() && 'Tilausvahvistuksen viite', warnings.length > 0 && !why.trim() && 'Perustelu poikkeukselle'].filter(Boolean) as string[];
  const save = async () => {
    setBusy(true);
    const { data, error } = await db.rpc('crm_framework_order', { p_framework: f.id, p_op_key: opKey, p: { title: title.trim(), starts_on: from, ends_on: end, contact_id: contact, approval_method: method, approval_note: reference.trim(), price_version: version, lines: picked.map(x => ({ line_no: x.p.line_no, quantity: x.q })), note, exception: warnings.length ? why.trim() : '' } });
    setBusy(false);
    if (error) return toast.error(frameworkError(error.message));
    await refresh(); toast.success('Tilaus vahvistettu puitesopimuksesta'); setDone(data);
  };
  if (done) return <div className="space-y-2 rounded-md border border-ws-ok/40 bg-background p-3"><p className="text-sm font-medium">Tilaus on vahvistettu ({money(amount)}). Seuraavaksi koulutus luovutetaan tuotannolle kuten muutkin tilaukset.</p>
    <div className="flex flex-wrap gap-2"><Button asChild size="sm"><Link to={salesTaskHref(done.lead_id, 'order', undefined, done.order_id)}>Avaa tilaus ja luovuta tuotannolle<ArrowRight className="ml-2 h-4 w-4" aria-hidden /></Link></Button><Button size="sm" variant="ghost" onClick={onClose}>Sulje</Button></div></div>;
  return <div className="space-y-3 rounded-md border bg-background p-3"><h4 className="text-sm font-semibold">Uusi tilaus puitesopimuksesta</h4>
    <p className="text-xs text-muted-foreground">Hinnat, ALV, ehdot ja toteutusmalli tulevat puitesopimukselta. Uutta tarjousta ei tehdä.</p>
    <div className="grid gap-3 sm:grid-cols-3">
      <div className="sm:col-span-3"><Field label="Koulutuksen nimi" id="fwo-title"><Input id="fwo-title" maxLength={200} value={title} onChange={e => setTitle(e.target.value)} /></Field></div>
      <Field label="Ensimmäinen koulutuspäivä" id="fwo-from"><Input id="fwo-from" type="date" value={from} onChange={e => setFrom(e.target.value)} /></Field>
      <Field label="Viimeinen koulutuspäivä" id="fwo-to" hint="Tyhjä = sama päivä"><Input id="fwo-to" type="date" min={from} value={to} onChange={e => setTo(e.target.value)} /></Field>
      {contacts.isError ? <p role="alert" className="text-sm text-destructive">Yhteyshenkilöitä ei voitu hakea.</p> : (contacts.data?.length ?? 0) > 0 || contacts.isPending
        ? <Choice label="Tilaajan yhteyshenkilö" value={contact} onChange={setContact} options={(contacts.data ?? []).filter(c => c.email?.trim()).map(c => [c.id, `${c.name} · ${c.email}`])} />
        : <p className="text-sm text-muted-foreground">Asiakkaalla ei ole yhteyshenkilöä. <Link className="underline" to={`/admin/asiakkaat/${f.organization_id}`}>Lisää yhteyshenkilö asiakaskortilla</Link>.</p>}
      <div className="sm:col-span-3"><NoEmailContacts contacts={contacts.data ?? []} /></div>
    </div>
    <div className="rounded-md border"><p className="border-b bg-muted/40 px-3 py-1.5 text-xs font-medium">Hinnasto {version ?? '–'} – anna tilattavat määrät</p>
      <ul className="divide-y">{rows.map(p => <li key={p.line_no} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm"><label htmlFor={`fwo-q-${p.line_no}`} className="mr-auto min-w-0 break-words">{p.description} <span className="text-muted-foreground">· {money(p.unit_price)} / {p.unit}</span></label>
        <Input id={`fwo-q-${p.line_no}`} inputMode="decimal" className="h-8 w-24" placeholder="0" value={qty[p.line_no] ?? ''} onChange={e => setQty(s => ({ ...s, [p.line_no]: e.target.value }))} /><span className="w-10 text-xs text-muted-foreground">{p.unit}</span></li>)}</ul>
      <p className="border-t px-3 py-2 text-right text-sm font-medium">Yhteensä {money(amount)} (alv 0 %)</p></div>
    <div className="grid gap-3 sm:grid-cols-2">
      <Choice label="Asiakkaan tilausvahvistuksen tapa" value={method} onChange={setMethod} options={APPROVAL} />
      <Field label="Tilausvahvistuksen viite" id="fwo-ref" hint="Esim. sähköpostin päivä ja lähettäjä tai tilausnumero"><Input id="fwo-ref" maxLength={500} value={reference} onChange={e => setReference(e.target.value)} /></Field></div>
    <Field label="Lisätiedot tuotannolle (valinnainen)" id="fwo-note"><Textarea id="fwo-note" rows={2} maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /></Field>
    {warnings.length > 0 && <div className="space-y-2 rounded-md border border-ws-warn/50 bg-ws-warn-light p-3"><ul className="space-y-1 text-sm font-medium">{warnings.map(w => <li key={w} className="flex items-start gap-1.5"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{w}</li>)}</ul>
      <Field label="Perustelu (pakollinen)" id="fwo-why"><Textarea id="fwo-why" rows={2} maxLength={1000} value={why} onChange={e => setWhy(e.target.value)} /></Field></div>}
    <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Peruuta</Button><StepButton busy={busy} missing={missing} onRun={save}>Vahvista tilaus</StepButton></div></div>;
}

/** Customer card: the customer's framework agreements with the same summary as in production. */
export function CustomerFrameworks({ organizationId }: { organizationId: string }) {
  const q = useFrameworks(); const mine = q.data?.frameworks.filter(f => f.organization_id === organizationId) ?? [];
  return <section className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg">Puitesopimukset</h3><div className="flex flex-wrap gap-2">{mine.length > 0 && q.data && <ListExport title="Asiakkaan puitesopimukset" headers={['Puitesopimus', 'Tila', 'Voimassa alkaen', 'Voimassa asti', 'Tilattu € (alv 0 %)']} criteria={`Asiakkaan puitesopimukset: ${mine.length} riviä.`} rows={() => mine.map(f => [f.name, FRAMEWORK_STATUS[f.status], day(f.valid_from), day(f.valid_to), frameworkSummary(f, q.data!.orders).orderedAmount.toLocaleString('fi-FI', { minimumFractionDigits: 2 })])} />}<Button asChild size="sm" variant="outline"><Link to={`${frameworkHref()}&uusi=${organizationId}`}><Plus className="mr-1.5 h-4 w-4" aria-hidden />Uusi puitesopimus</Link></Button></div></div>
    {q.isError && <p role="alert" className="text-sm text-destructive">Puitesopimuksia ei voitu hakea.</p>}
    {q.data && mine.length === 0 && <p className="py-2 text-sm text-muted-foreground">Ei puitesopimuksia.</p>}
    {mine.map(f => <div key={f.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-3"><div className="min-w-0"><h4 className="break-words text-base">{f.name} <Badge variant={TONE[f.status]} className="ml-1 align-middle">{FRAMEWORK_STATUS[f.status]}</Badge></h4>
      <p className="text-sm text-muted-foreground">{day(f.valid_from)}–{day(f.valid_to)} · tilattu {money(frameworkSummary(f, q.data!.orders).orderedAmount)}</p></div>
      <Button asChild size="sm" variant="outline"><Link to={frameworkHref(f.id)}>Avaa puitesopimus</Link></Button></div>)}</section>;
}
