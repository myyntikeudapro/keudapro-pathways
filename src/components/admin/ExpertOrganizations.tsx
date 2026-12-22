import { ListExport } from './ListExport';
import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Pencil, Plus, Save, Search, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { useStaffProfiles } from '@/components/admin/WorkspacePerson';
import { fiDate, type Expert } from '@/lib/expertNetwork';
import { todayIso } from '@/lib/expertRequirementsData';
import { AFFILIATION_KINDS, AFFILIATION_LABEL, affiliationGap, affiliationRemoveBlock, AGREEMENT_KINDS, AGREEMENT_LABEL, AUTHORITIES, AUTHORITY_LABEL, availableThrough, organizationError, organizationGap, organizationIdText, organizationRoles, PARTNER_STATES, PARTNER_STATE_LABEL, partnerStanding, PERIOD_LABEL, periodState, REFERENCE_STATE_LABEL, RELATIONS, RELATION_LABEL, type Affiliation, type Agreement, type Organization, type OrgReference, type Partner, type Relation } from '@/lib/expertOrganizations';
import { orgCall, partnerLink, useOrgData, useOrgRefresh, type OrgData } from '@/lib/expertOrganizationsData';

import { RegistryResults, useAutoLookup } from './RegistryLookup';
import { registryByBusinessId } from '@/lib/ytj';
import { normalizeBusinessId } from '@/lib/customerLink';
import { PartnerServices } from './PartnerServices';

const db = supabase as any;
const field = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';
const period = (from: string | null, to: string | null) => from || to ? `${from ? fiDate(from) : 'alku avoin'} – ${to ? fiDate(to) : 'toistaiseksi'}` : 'Voimassaoloa ei kirjattu';
function useRun() {
  const refresh = useOrgRefresh(); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const run = async (work: () => Promise<unknown>) => { setBusy(true); setError(''); try { const out = await work(); await refresh(); return out ?? true; } catch (e) { setError(organizationError(e)); await refresh(); return false; } finally { setBusy(false); } };
  return { busy, error, setError, run };
}
const Field = ({ id, label, children, wide }: { id: string; label: string; children: ReactNode; wide?: boolean }) => <div className={`space-y-1.5 ${wide ? 'sm:col-span-2' : ''}`}><Label htmlFor={id}>{label}</Label>{children}</div>;
const Problem = ({ text }: { text: string }) => text ? <p role="alert" className="text-sm text-destructive sm:col-span-2">{text}</p> : null;

/** Partner organisations: the organisations of the shared customer register that KeudaPRO works with as partner or subcontractor, or that are its own legal entities. */
export function PartnersView({ experts }: { experts: Expert[] }) {
  const [params, setParams] = useSearchParams(); const { data, loading, failed } = useOrgData(); const [adding, setAdding] = useState(false); const today = todayIso();
  const set = (patch: Record<string, string>) => { const next = new URLSearchParams(params); Object.entries(patch).forEach(([k, v]) => v ? next.set(k, v) : next.delete(k)); setParams(next, { replace: true }); };
  if (failed) return <p role="alert" className="text-destructive">Kumppaniorganisaatioita ei voitu lukea. Päivitä näkymä ja yritä uudelleen.</p>;
  if (loading) return <p className="text-sm text-muted-foreground">Ladataan…</p>;
  const search = (params.get('kumppanihaku') ?? '').trim().toLocaleLowerCase('fi'); const relation = params.get('suhde') ?? '';
  const org = (id: string) => data.organizations.find(o => o.id === id);
  const rows = data.partners.map(p => ({ p, o: org(p.organization_id) })).filter((r): r is { p: Partner; o: Organization } => !!r.o)
    .filter(({ p, o }) => (!search || [o.name, o.business_id, o.foreign_registration_id, ...p.service_areas].some(v => v?.toLocaleLowerCase('fi').includes(search))) && (!relation || (relation === 'oma' ? p.own_entity : relation === 'asiakas' ? data.customers.includes(o.id) : p.relations.includes(relation as Relation))))
    .sort((a, b) => a.o.name.localeCompare(b.o.name, 'fi'));
  const open = data.organizations.find(o => o.id === params.get('organisaatio')) ?? null; const openPartner = open ? data.partners.find(p => p.organization_id === open.id) ?? null : null;
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="min-w-[16rem] flex-1 text-sm text-muted-foreground">Organisaatiot ovat samat kuin Asiakkaat-sivulla: sama yritys voi olla yhtä aikaa asiakas, kumppani ja alihankkija. Rooli yksittäisessä hankinnassa kirjataan hankinnalle, ei tänne.</p>
      <Button onClick={() => setAdding(true)}><Plus className="mr-2 h-4 w-4" />Lisää kumppaniorganisaatio</Button></div>
    <div className="grid gap-3 sm:grid-cols-3"><Input aria-label="Hae kumppaniorganisaatiota" placeholder="Hae nimellä, tunnuksella tai palvelulla" className="sm:col-span-2" value={params.get('kumppanihaku') ?? ''} onChange={e => set({ kumppanihaku: e.target.value })} />
      <select aria-label="Organisaation rooli" className={field} value={relation} onChange={e => set({ suhde: e.target.value })}><option value="">Kaikki roolit</option>{RELATIONS.map(r => <option key={r} value={r}>{RELATION_LABEL[r]}</option>)}<option value="asiakas">Myös asiakas</option><option value="oma">KeudaPROn omat toimijat</option></select></div>
    <div className="flex flex-wrap items-center justify-between gap-2"><p role="status" className="text-sm text-muted-foreground">{rows.length} / {data.partners.length} organisaatiota</p><ListExport title="Kumppaniorganisaatiot" headers={['Organisaatio', 'Y-tunnus tai rekisteritunnus', 'Roolit', 'Tila', 'Palvelut', 'Voimassa alkaen', 'Voimassa asti', 'Asiantuntijoita']} criteria={`Haun ja rajauksen organisaatiot: ${rows.length} / ${data.partners.length}.`} rows={() => rows.map(({ p, o }) => [o.name, o.business_id ?? o.foreign_registration_id ?? '', organizationRoles(p, data.customers.includes(o.id)).join(', '), partnerStanding(p, today).label, p.service_areas.join(', '), p.valid_from ?? '', p.valid_to ?? '', data.affiliations.filter(a => a.organization_id === o.id && periodState(a, today) === 'voimassa').length])} /></div>
    {!rows.length ? <p className="border-y py-8 text-muted-foreground">{data.partners.length ? 'Hakua vastaavia organisaatioita ei löytynyt.' : 'Kumppaniorganisaatioita ei ole vielä. Aloita painikkeesta Lisää kumppaniorganisaatio.'}</p> : <ul className="divide-y border-y">{rows.map(({ p, o }) => { const standing = partnerStanding(p, today); const people = data.affiliations.filter(a => a.organization_id === o.id && periodState(a, today) === 'voimassa');
      return <li key={o.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
        <div className="min-w-0 flex-1 space-y-1.5"><Button variant="link" className="h-auto max-w-full whitespace-normal p-0 text-left text-base" onClick={() => set({ organisaatio: o.id })}>{o.name}</Button>
          <p className="break-words text-sm">{organizationIdText(o)} · {period(p.valid_from, p.valid_to)}</p>
          <p className="break-words text-sm text-muted-foreground">{p.service_areas.join(', ') || 'Palveluita ei kirjattu'} · {people.length} asiantuntijaa · {data.agreements.filter(a => a.organization_id === o.id).length} sopimusta</p>
          <div className="flex flex-wrap gap-1.5"><Badge variant={standing.active ? 'default' : 'outline'}>{standing.label}</Badge>{organizationRoles(p, data.customers.includes(o.id)).map(r => <Badge key={r} variant="outline">{r}</Badge>)}</div></div>
        <Button size="sm" variant="outline" onClick={() => set({ organisaatio: o.id })}>Avaa organisaatiokortti<ArrowRight className="ml-2 h-4 w-4" /></Button></li>; })}</ul>}
    <Dialog open={!!open} onOpenChange={next => { if (!next) set({ organisaatio: '' }); }}><DialogContent className="ws-dialog ws-area-experts max-h-[90dvh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{open?.name}</DialogTitle><DialogDescription>Organisaatiokortti</DialogDescription></DialogHeader>
      {open && (openPartner ? <OrganizationCard key={open.id} org={open} partner={openPartner} data={data} experts={experts} /> : <div className="space-y-3 text-sm"><p>Tällä organisaatiolla ei ole vielä kumppanuustietoja.</p><PartnerForm org={open} partner={null} data={data} onDone={() => undefined} /></div>)}</DialogContent></Dialog>
    <Dialog open={adding} onOpenChange={setAdding}><DialogContent className="ws-dialog ws-area-experts max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Lisää kumppaniorganisaatio</DialogTitle><DialogDescription>Valitse organisaatio yhteisestä rekisteristä tai lisää uusi. Samaa yritystä ei tallenneta kahdesti.</DialogDescription></DialogHeader>
      {adding && <NewPartner data={data} onDone={id => { setAdding(false); if (id) set({ organisaatio: id }); }} />}</DialogContent></Dialog>
  </>;
}

function NewPartner({ data, onDone }: { data: OrgData; onDone: (id: string | null) => void }) {
  const { busy, error, setError, run } = useRun(); const [mode, setMode] = useState<'existing' | 'new'>(data.organizations.length ? 'existing' : 'new');
  const [f, setF] = useState({ organization_id: '', name: '', country_code: 'FI', business_id: '', foreign_registration_id: '', relations: ['kumppani'] as Relation[] });
  const free = data.organizations.filter(o => !data.partners.some(p => p.organization_id === o.id)); const foreign = f.country_code.trim().toUpperCase() !== 'FI';
  const refresh = useOrgRefresh(); const lookup = useAutoLookup(f.name, f.business_id, mode === 'new' && !foreign);
  // The shared register is the only list of known companies: a hit that is already there is chosen, never created again.
  const known = data.organizations.map(o => ({ id: o.id, name: o.name, business_id: o.business_id, match: 'business_id' as const }));
  const pickKnown = (id: string) => { if (data.partners.some(p => p.organization_id === id)) { onDone(id); return; } setMode('existing'); setF({ ...f, organization_id: id }); };
  return <form className="grid gap-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault();
    if (mode === 'existing' && !f.organization_id) { setError('Valitse organisaatio.'); return; } const gap = mode === 'new' ? organizationGap({ ...f, business_id: foreign ? '' : f.business_id, foreign_registration_id: foreign ? f.foreign_registration_id : '' }) : null; if (gap) { setError(gap); return; } if (!f.relations.length) { setError('Valitse vähintään yksi rooli.'); return; }
    const out = await run(() => orgCall('exp_org_partner_save', { p: mode === 'existing' ? { organization_id: f.organization_id, relations: f.relations } : { name: f.name.trim(), country_code: f.country_code.trim().toUpperCase(), business_id: foreign ? '' : f.business_id, foreign_registration_id: foreign ? f.foreign_registration_id.trim() : '', relations: f.relations } })) as { id: string } | false;
    if (!out) return;
    // Official address, company form and business line are fetched and stored by the server for the saved business ID.
    const bid = mode === 'new' && !foreign ? normalizeBusinessId(f.business_id) : null;
    if (bid) { await registryByBusinessId(bid, out.id).then(refresh).catch(() => toast.warning('Organisaatio tallennettiin, mutta virallisia yritystietoja ei saatu haettua. Päivitä ne Asiakkaat-sivun asiakaskortilta.')); }
    onDone(out.id); }}>
    <fieldset className="flex flex-wrap gap-4 text-sm sm:col-span-2"><legend className="sr-only">Organisaation valinta</legend><label className="flex items-center gap-2"><input type="radio" name="org-mode" checked={mode === 'existing'} onChange={() => setMode('existing')} />Rekisterissä jo oleva organisaatio</label><label className="flex items-center gap-2"><input type="radio" name="org-mode" checked={mode === 'new'} onChange={() => setMode('new')} />Uusi organisaatio</label></fieldset>
    {mode === 'existing' ? <Field id="np-org" label="Organisaatio *" wide><select id="np-org" className={field} value={f.organization_id} onChange={e => setF({ ...f, organization_id: e.target.value })}><option value="">Valitse organisaatio</option>{free.map(o => <option key={o.id} value={o.id}>{o.name} ({organizationIdText(o)})</option>)}</select></Field>
      : <><Field id="np-name" label="Organisaation virallinen nimi *" wide><Input id="np-name" maxLength={200} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
        <Field id="np-country" label="Maa (maakoodi) *"><Input id="np-country" maxLength={2} value={f.country_code} onChange={e => setF({ ...f, country_code: e.target.value.toUpperCase() })} /></Field>
        {foreign ? <Field id="np-foreign" label="Rekisteritunnus omassa maassa"><Input id="np-foreign" maxLength={60} value={f.foreign_registration_id} onChange={e => setF({ ...f, foreign_registration_id: e.target.value })} /></Field> : <Field id="np-bid" label="Y-tunnus *"><Input id="np-bid" placeholder="1234567-8" value={f.business_id} onChange={e => setF({ ...f, business_id: e.target.value })} /></Field>}
        {!foreign && <div className="space-y-2 sm:col-span-2">{!lookup && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Search className="h-3 w-3" />Kirjoita nimi tai Y-tunnus, niin yritys tunnistetaan automaattisesti virallisesta yritysrekisteristä (PRH / YTJ).</p>}
          {lookup && <RegistryResults query={lookup} known={known} selected={normalizeBusinessId(f.business_id)} labels={{ pick: 'Käytä näitä tietoja', picked: 'Tiedot valittu', existing: 'Jo rekisterissä – valitse' }} onPick={c => setF({ ...f, name: c.name, business_id: c.businessId })} onPickExisting={k => pickKnown(k.id)} />}</div>}
        <p className="text-xs text-muted-foreground sm:col-span-2">{foreign ? 'Ulkomaiselle organisaatiolle ei anneta suomalaista Y-tunnusta.' : 'Jos Y-tunnus on jo rekisterissä, kumppanuustiedot lisätään samalle organisaatiolle.'}</p></>}
    <fieldset className="space-y-1.5 text-sm sm:col-span-2"><legend className="mb-1 font-medium">Rooli KeudaPROlle *</legend>{RELATIONS.map(r => <label key={r} className="mr-4 inline-flex items-center gap-2"><input type="checkbox" checked={f.relations.includes(r)} onChange={e => setF({ ...f, relations: e.target.checked ? [...f.relations, r] : f.relations.filter(x => x !== r) })} />{RELATION_LABEL[r]}</label>)}</fieldset>
    <Problem text={error} />
    <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" disabled={busy}><Save className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : 'Tallenna kumppaniorganisaatio'}</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => onDone(null)}>Peruuta</Button></div>
  </form>;
}

function PartnerForm({ org, partner, data, onDone }: { org: Organization; partner: Partner | null; data: OrgData; onDone: () => void }) {
  const { isAdmin } = useAuth(); const { busy, error, setError, run } = useRun();
  const [f, setF] = useState({ relations: partner?.relations ?? [], own_entity: partner?.own_entity ?? false, state: partner?.state ?? 'ehdolla', valid_from: partner?.valid_from ?? '', valid_to: partner?.valid_to ?? '', areas: partner?.service_areas ?? [], note: partner?.note ?? '' });
  void data;
  return <form className="grid gap-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); if (f.valid_from && f.valid_to && f.valid_to < f.valid_from) { setError('Päättymispäivä ei voi olla ennen alkamispäivää.'); return; }
    if (await run(() => orgCall('exp_org_partner_save', { p: { organization_id: org.id, relations: f.relations, ...(isAdmin ? { own_entity: f.own_entity } : {}), state: f.state, valid_from: f.valid_from, valid_to: f.valid_to, service_areas: f.areas, note: f.note } }))) onDone(); }}>
    <fieldset className="space-y-1.5 text-sm sm:col-span-2"><legend className="mb-1 font-medium">Rooli KeudaPROlle</legend>{RELATIONS.map(r => <label key={r} className="mr-4 inline-flex items-center gap-2"><input type="checkbox" checked={f.relations.includes(r)} onChange={e => setF({ ...f, relations: e.target.checked ? [...f.relations, r] : f.relations.filter(x => x !== r) })} />{RELATION_LABEL[r]}</label>)}
      <label className="inline-flex items-center gap-2"><input type="checkbox" disabled={!isAdmin} checked={f.own_entity} onChange={e => setF({ ...f, own_entity: e.target.checked })} />KeudaPROn oma oikeudellinen toimija{!isAdmin && ' (vain pääkäyttäjä voi muuttaa)'}</label></fieldset>
    <Field id="pf-state" label="Yhteistyön tila"><select id="pf-state" className={field} value={f.state} onChange={e => setF({ ...f, state: e.target.value as Partner['state'] })}>{PARTNER_STATES.map(s => <option key={s} value={s}>{PARTNER_STATE_LABEL[s]}</option>)}</select></Field><div className="hidden sm:block" />
    <Field id="pf-from" label="Yhteistyö voimassa alkaen"><Input id="pf-from" type="date" value={f.valid_from} onChange={e => setF({ ...f, valid_from: e.target.value })} /></Field>
    <Field id="pf-to" label="Yhteistyö voimassa asti"><Input id="pf-to" type="date" value={f.valid_to} onChange={e => setF({ ...f, valid_to: e.target.value })} /></Field>
    <PartnerServices value={f.areas} onChange={areas => setF({ ...f, areas })} />
    <Field id="pf-note" label="Lisätieto" wide><Textarea id="pf-note" rows={2} maxLength={2000} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field>
    <Problem text={error} />
    <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" disabled={busy}><Save className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : 'Tallenna yhteistyön tiedot'}</Button>{partner && <Button type="button" variant="ghost" disabled={busy} onClick={onDone}>Peruuta</Button>}</div>
  </form>;
}

const Row = ({ title, children }: { title: string; children: ReactNode }) => <div><dt className="text-xs text-muted-foreground">{title}</dt><dd className="whitespace-pre-line break-words text-sm">{children || 'Ei kirjattu'}</dd></div>;

/** One organisation's card: register facts, cooperation, contacts, people, agreements, references and admin-only commercial terms. */
function OrganizationCard({ org, partner, data, experts }: { org: Organization; partner: Partner; data: OrgData; experts: Expert[] }) {
  const { isAdmin } = useAuth(); const [editing, setEditing] = useState(false); const today = todayIso(); const standing = partnerStanding(partner, today);
  const contacts = useQuery({ queryKey: ['exp_org_contacts', org.id], queryFn: async () => { const { data: rows, error } = await db.from('crm_contacts').select('id,name,email,phone').eq('organization_id', org.id).order('name').limit(200); if (error) throw error; return rows as { id: string; name: string; email: string; phone: string | null }[]; } });
  const used = useQuery({ queryKey: ['exp_org_assignments', org.id], queryFn: async () => { const { count, error } = await db.from('exp_assignments').select('id', { count: 'exact', head: true }).or(`performing_org_id.eq.${org.id},billing_org_id.eq.${org.id}`); if (error) throw error; return count ?? 0; } });
  return <div className="space-y-5">
    <div className="flex flex-wrap gap-1.5"><Badge variant={standing.active ? 'default' : 'outline'}>{standing.label}</Badge>{organizationRoles(partner, data.customers.includes(org.id)).map(r => <Badge key={r} variant="outline">{r}</Badge>)}</div>
    <section><h3>Perustiedot</h3><dl className="grid gap-3 sm:grid-cols-2"><Row title="Virallinen nimi">{org.name}</Row><Row title="Tunnus">{organizationIdText(org)}</Row><Row title="Maa">{org.country_code}</Row><Row title="Yhtiömuoto (YTJ)">{org.registry_company_form}</Row><Row title="Toimiala (YTJ)">{org.registry_business_line}</Row><Row title="Osoite (YTJ)">{[org.registry_street, [org.registry_postal_code, org.registry_city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}</Row></dl>
      <p className="mt-2 text-xs text-muted-foreground">Nimi ja Y-tunnus ovat yhteisestä asiakasrekisteristä, ja niitä muokataan Asiakkaat-sivulla. Jokainen Y-tunnus on oma oikeudellinen toimijansa.</p></section>
    <section><div className="flex flex-wrap items-center justify-between gap-2"><h3>Yhteistyön tila ja palvelut</h3>{!editing && <Button size="sm" variant="outline" onClick={() => setEditing(true)}><Pencil className="mr-2 h-4 w-4" />Muokkaa yhteistyön tietoja</Button>}</div>
      {editing ? <PartnerForm org={org} partner={partner} data={data} onDone={() => setEditing(false)} /> : <dl className="grid gap-3 sm:grid-cols-2"><Row title="Tila">{standing.label}</Row><Row title="Voimassaolo">{period(partner.valid_from, partner.valid_to)}</Row><Row title="Palvelut">{partner.service_areas.join(', ')}</Row><Row title="Lisätieto">{partner.note}</Row></dl>}</section>
    <section><h3>Yhteyshenkilöt</h3>{contacts.isError ? <p role="alert" className="text-sm text-destructive">Yhteyshenkilöitä ei voitu lukea.</p> : !contacts.data?.length ? <p className="text-sm text-muted-foreground">Ei yhteyshenkilöitä. Yhteyshenkilöt lisätään Asiakkaat-sivulla.</p> : <ul className="divide-y rounded-md border">{contacts.data.map(c => <li key={c.id} className="break-words px-3 py-2 text-sm">{c.name} · {c.email ?? 'ei sähköpostia'}{c.phone ? ` · ${c.phone}` : ''}</li>)}</ul>}</section>
    <section><h3>Organisaatioon liittyvät asiantuntijat</h3><AffiliationList organization={org} data={data} experts={experts} /></section>
    <section><h3>Yhteistyösopimukset</h3><Agreements org={org} data={data} /></section>
    <section><h3>Referenssit ja näyttö</h3><References org={org} data={data} /></section>
    <section><h3>Tarjouskilpailut ja toteutukset</h3><p className="text-sm">{used.isError ? 'Toimeksiantoja ei voitu lukea.' : `Toimeksiantoja, joissa organisaatio on toteuttaja tai laskuttaja: ${used.data ?? 0}.`}</p><p className="text-sm text-muted-foreground">Tarjouskilpailut ja organisaation rooli niissä (ryhmittymän jäsen, voimavara-alihankkija, alihankkija, muu kumppani) kirjataan hankintakortille, joka toteutetaan seuraavassa erässä.</p></section>
    {isAdmin && <OrgCommercial orgId={org.id} />}
  </div>;
}

function Agreements({ org, data }: { org: Organization; data: OrgData }) {
  const { busy, error, setError, run } = useRun(); const empty = { id: '', kind: 'yhteistyösopimus', title: '', contract_ref: '', own_entity_id: '', valid_from: '', valid_to: '', note: '' }; const [f, setF] = useState<typeof empty | null>(null); const today = todayIso();
  const rows = data.agreements.filter(a => a.organization_id === org.id); const own = data.partners.filter(p => p.own_entity).map(p => data.organizations.find(o => o.id === p.organization_id)).filter(Boolean) as Organization[];
  const edit = (a: Agreement) => setF({ id: a.id, kind: a.kind, title: a.title, contract_ref: a.contract_ref ?? '', own_entity_id: a.own_entity_id ?? '', valid_from: a.valid_from ?? '', valid_to: a.valid_to ?? '', note: a.note ?? '' });
  return <>{!rows.length ? <p className="text-sm text-muted-foreground">Ei kirjattuja sopimuksia.</p> : <ul className="mb-3 divide-y rounded-md border">{rows.map(a => <li key={a.id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2 text-sm"><div className="min-w-0 break-words"><p className="font-medium">{a.title}</p><p>{AGREEMENT_LABEL[a.kind]}{a.contract_ref ? ` · viite ${a.contract_ref}` : ''} · {period(a.valid_from, a.valid_to)} · {PERIOD_LABEL[periodState(a, today)].toLocaleLowerCase('fi')}</p>{a.own_entity_id && <p className="text-muted-foreground">KeudaPROn sopijaosapuoli: {data.organizations.find(o => o.id === a.own_entity_id)?.name}</p>}{a.note && <p className="text-muted-foreground">{a.note}</p>}</div>
    <div className="flex shrink-0 gap-1"><Button type="button" size="icon" variant="ghost" aria-label={`Muokkaa sopimusta ${a.title}`} onClick={() => edit(a)}><Pencil className="h-4 w-4" /></Button><Button type="button" size="icon" variant="ghost" aria-label={`Poista sopimus ${a.title}`} disabled={busy} onClick={() => { if (window.confirm(`Poistetaanko sopimus: ${a.title}?`)) run(() => orgCall('exp_org_agreement_remove', { p_id: a.id })); }}><Trash2 className="h-4 w-4" /></Button></div></li>)}</ul>}
    {!f ? <><Problem text={error} /><Button size="sm" variant="outline" onClick={() => setF(empty)}><Plus className="mr-2 h-4 w-4" />Lisää sopimus</Button></> : <form className="grid gap-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); if (!f.title.trim()) { setError('Anna sopimuksen nimi.'); return; } if (f.valid_from && f.valid_to && f.valid_to < f.valid_from) { setError('Päättymispäivä ei voi olla ennen alkamispäivää.'); return; } if (await run(() => orgCall('exp_org_agreement_save', { p: { ...f, organization_id: org.id } }))) setF(null); }}>
      <Field id="ag-title" label="Sopimuksen nimi *" wide><Input id="ag-title" maxLength={200} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field>
      <Field id="ag-kind" label="Sopimuksen laji"><select id="ag-kind" className={field} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>{AGREEMENT_KINDS.map(k => <option key={k} value={k}>{AGREEMENT_LABEL[k]}</option>)}</select></Field>
      <Field id="ag-ref" label="Sopimusviite"><Input id="ag-ref" maxLength={200} value={f.contract_ref} onChange={e => setF({ ...f, contract_ref: e.target.value })} /></Field>
      <Field id="ag-own" label="KeudaPROn sopijaosapuoli" wide><select id="ag-own" className={field} value={f.own_entity_id} onChange={e => setF({ ...f, own_entity_id: e.target.value })}><option value="">Ei kirjattu</option>{own.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
      <Field id="ag-from" label="Voimassa alkaen"><Input id="ag-from" type="date" value={f.valid_from} onChange={e => setF({ ...f, valid_from: e.target.value })} /></Field><Field id="ag-to" label="Voimassa asti"><Input id="ag-to" type="date" value={f.valid_to} onChange={e => setF({ ...f, valid_to: e.target.value })} /></Field>
      <Field id="ag-note" label="Lisätieto" wide><Textarea id="ag-note" rows={2} maxLength={2000} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field><Problem text={error} />
      <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" size="sm" disabled={busy}>{busy ? 'Tallennetaan…' : 'Tallenna sopimus'}</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setF(null)}>Peruuta</Button></div></form>}</>;
}

function References({ org, data }: { org: Organization; data: OrgData }) {
  const { busy, error, setError, run } = useRun(); const staff = useStaffProfiles(); const empty = { id: '', title: '', customer_name: '', started_on: '', ended_on: '', description: '', proof: '' }; const [f, setF] = useState<typeof empty | null>(null); const [verify, setVerify] = useState<{ id: string; state: 'varmennettu' | 'hylätty'; note: string } | null>(null);
  const rows = data.references.filter(r => r.organization_id === org.id);
  const edit = (r: OrgReference) => setF({ id: r.id, title: r.title, customer_name: r.customer_name ?? '', started_on: r.started_on ?? '', ended_on: r.ended_on ?? '', description: r.description ?? '', proof: r.proof ?? '' });
  return <>{!rows.length ? <p className="text-sm text-muted-foreground">Ei kirjattuja referenssejä.</p> : <ul className="mb-3 divide-y rounded-md border">{rows.map(r => <li key={r.id} className="space-y-1.5 px-3 py-2 text-sm"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 break-words"><p className="font-medium">{r.title}</p><p>{[r.customer_name && `Tilaaja: ${r.customer_name}`, (r.started_on || r.ended_on) && period(r.started_on, r.ended_on)].filter(Boolean).join(' · ') || 'Tilaajaa ja ajankohtaa ei kirjattu'}</p>{r.description && <p className="text-muted-foreground">{r.description}</p>}{r.proof && <p className="text-muted-foreground">Näyttö: {r.proof}</p>}{r.state !== 'ilmoitettu' && <p className="text-muted-foreground">{r.state === 'varmennettu' ? 'Varmensi' : 'Tarkisti'} {(r.verified_by && staff[r.verified_by]?.display_name) || 'työtilan käyttäjä'} {fiDate(r.verified_at)}: {r.verify_note}</p>}</div><Badge variant={r.state === 'varmennettu' ? 'default' : 'outline'}>{REFERENCE_STATE_LABEL[r.state]}</Badge></div>
    {verify?.id === r.id ? <form className="space-y-2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); if (!verify.note.trim()) { setError('Kirjaa peruste.'); return; } if (await run(() => orgCall('exp_org_reference_verify', { p_id: r.id, p_state: verify.state, p_note: verify.note }))) setVerify(null); }}><Label htmlFor={`rv-${r.id}`}>{verify.state === 'varmennettu' ? 'Mistä referenssi varmennettiin? *' : 'Miksi referenssiä ei voitu varmentaa? *'}</Label><Textarea id={`rv-${r.id}`} rows={2} maxLength={1000} value={verify.note} onChange={e => setVerify({ ...verify, note: e.target.value })} /><div className="flex flex-wrap gap-2"><Button type="submit" size="sm" disabled={busy}>{busy ? 'Tallennetaan…' : 'Tallenna'}</Button><Button type="button" size="sm" variant="ghost" onClick={() => setVerify(null)}>Peruuta</Button></div></form>
      : <div className="flex flex-wrap gap-2">{r.state !== 'varmennettu' && <Button type="button" size="sm" variant="outline" onClick={() => setVerify({ id: r.id, state: 'varmennettu', note: '' })}><Check className="mr-2 h-4 w-4" />Merkitse varmennetuksi</Button>}{r.state === 'ilmoitettu' && <Button type="button" size="sm" variant="ghost" onClick={() => setVerify({ id: r.id, state: 'hylätty', note: '' })}>Ei voitu varmentaa</Button>}{r.state !== 'ilmoitettu' && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => run(() => orgCall('exp_org_reference_verify', { p_id: r.id, p_state: 'ilmoitettu', p_note: null }))}>Palauta varmentamattomaksi</Button>}<Button type="button" size="sm" variant="ghost" onClick={() => edit(r)}><Pencil className="mr-2 h-4 w-4" />Muokkaa</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { if (window.confirm(`Poistetaanko referenssi: ${r.title}?`)) run(() => orgCall('exp_org_reference_remove', { p_id: r.id })); }}><Trash2 className="mr-2 h-4 w-4" />Poista</Button></div>}</li>)}</ul>}
    {!f ? <><Problem text={error} /><Button size="sm" variant="outline" onClick={() => setF(empty)}><Plus className="mr-2 h-4 w-4" />Lisää referenssi</Button></> : <form className="grid gap-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); if (!f.title.trim()) { setError('Anna referenssin nimi.'); return; } if (f.started_on && f.ended_on && f.ended_on < f.started_on) { setError('Päättymispäivä ei voi olla ennen alkamispäivää.'); return; } if (await run(() => orgCall('exp_org_reference_save', { p: { ...f, organization_id: org.id } }))) setF(null); }}>
      <Field id="rf-title" label="Referenssin nimi *" wide><Input id="rf-title" maxLength={200} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field>
      <Field id="rf-customer" label="Tilaaja" wide><Input id="rf-customer" maxLength={200} value={f.customer_name} onChange={e => setF({ ...f, customer_name: e.target.value })} /></Field>
      <Field id="rf-from" label="Alkoi"><Input id="rf-from" type="date" value={f.started_on} onChange={e => setF({ ...f, started_on: e.target.value })} /></Field><Field id="rf-to" label="Päättyi"><Input id="rf-to" type="date" value={f.ended_on} onChange={e => setF({ ...f, ended_on: e.target.value })} /></Field>
      <Field id="rf-desc" label="Kuvaus" wide><Textarea id="rf-desc" rows={2} maxLength={2000} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></Field>
      <Field id="rf-proof" label="Mistä referenssin voi todentaa (asiakirja, yhteyshenkilö)" wide><Textarea id="rf-proof" rows={2} maxLength={1000} value={f.proof} onChange={e => setF({ ...f, proof: e.target.value })} /></Field>{f.id && <p className="text-xs text-muted-foreground sm:col-span-2">Muokkaus palauttaa referenssin varmentamattomaksi.</p>}<Problem text={error} />
      <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" size="sm" disabled={busy}>{busy ? 'Tallennetaan…' : 'Tallenna referenssi'}</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setF(null)}>Peruuta</Button></div></form>}</>;
}

/** Commercial terms of an organisation: only site admins can read or write them. */
function OrgCommercial({ orgId }: { orgId: string }) {
  type Terms = { id: string; day_rate: number | null; hour_rate: number | null; contract_ref: string | null; valid_from: string | null; valid_to: string | null; note: string | null };
  const qc = useQueryClient(); const key = ['exp_org_commercial', orgId]; const empty = { day_rate: '', hour_rate: '', contract_ref: '', valid_from: '', valid_to: '', note: '' }; const [f, setF] = useState(empty); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const query = useQuery({ queryKey: key, queryFn: async () => { const { data, error: failure } = await db.from('exp_org_commercial_terms').select('id,day_rate,hour_rate,contract_ref,valid_from,valid_to,note').eq('organization_id', orgId).order('created_at', { ascending: false }).limit(50); if (failure) throw failure; return data as Terms[]; } });
  const num = (v: string) => v.trim() === '' ? null : Number(v.replace(',', '.')); const euro = (v: number) => new Intl.NumberFormat('fi-FI', { style: 'currency', currency: 'EUR' }).format(v);
  return <section><h3>Kaupalliset tiedot (vain pääkäyttäjät)</h3>
    {query.isError ? <p role="alert" className="text-sm text-destructive">Kaupallisia tietoja ei voitu lukea.</p> : !query.data?.length ? <p className="text-sm text-muted-foreground">Ei kaupallisia tietoja.</p> : <ul className="mb-3 divide-y rounded-md border">{query.data.map(t => <li key={t.id} className="flex items-start justify-between gap-3 px-3 py-2 text-sm"><div className="min-w-0 break-words"><p>{[t.day_rate != null && `${euro(t.day_rate)} / päivä`, t.hour_rate != null && `${euro(t.hour_rate)} / tunti`, t.contract_ref && `Sopimus ${t.contract_ref}`].filter(Boolean).join(' · ') || 'Ei hintatietoja'}</p><p className="text-muted-foreground">{[period(t.valid_from, t.valid_to), t.note].filter(Boolean).join(' · ')}</p></div><Button type="button" size="icon" variant="ghost" aria-label="Poista kaupallinen tieto" disabled={busy} onClick={async () => { if (!window.confirm('Poistetaanko kaupallinen tieto?')) return; setBusy(true); const { error: failure } = await db.from('exp_org_commercial_terms').delete().eq('id', t.id); setBusy(false); setError(failure ? organizationError(failure) : ''); await qc.invalidateQueries({ queryKey: key }); }}><X className="h-4 w-4" /></Button></li>)}</ul>}
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); const day = num(f.day_rate), hour = num(f.hour_rate); if ([day, hour].some(v => v != null && (!Number.isFinite(v) || v < 0)) || (day == null && hour == null && !f.contract_ref.trim() && !f.note.trim())) { setError('Anna päivä- tai tuntihinta, sopimusviite tai lisätieto. Hinnan pitää olla luku.'); return; } setBusy(true); const { error: failure } = await db.from('exp_org_commercial_terms').insert({ organization_id: orgId, day_rate: day, hour_rate: hour, contract_ref: f.contract_ref.trim() || null, valid_from: f.valid_from || null, valid_to: f.valid_to || null, note: f.note.trim() || null }); setBusy(false); if (failure) { setError(organizationError(failure)); return; } setError(''); setF(empty); await qc.invalidateQueries({ queryKey: key }); }}>
      <Field id="oc-day" label="Päivähinta (€, alv 0 %)"><Input id="oc-day" inputMode="decimal" value={f.day_rate} onChange={e => setF({ ...f, day_rate: e.target.value })} /></Field><Field id="oc-hour" label="Tuntihinta (€, alv 0 %)"><Input id="oc-hour" inputMode="decimal" value={f.hour_rate} onChange={e => setF({ ...f, hour_rate: e.target.value })} /></Field>
      <Field id="oc-ref" label="Sopimusviite" wide><Input id="oc-ref" maxLength={200} value={f.contract_ref} onChange={e => setF({ ...f, contract_ref: e.target.value })} /></Field>
      <Field id="oc-from" label="Voimassa alkaen"><Input id="oc-from" type="date" value={f.valid_from} onChange={e => setF({ ...f, valid_from: e.target.value })} /></Field><Field id="oc-to" label="Voimassa asti"><Input id="oc-to" type="date" value={f.valid_to} onChange={e => setF({ ...f, valid_to: e.target.value })} /></Field>
      <Field id="oc-note" label="Lisätieto" wide><Textarea id="oc-note" rows={2} maxLength={2000} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field><Problem text={error} />
      <div className="sm:col-span-2"><Button type="submit" size="sm" variant="outline" disabled={busy}>{busy ? 'Tallennetaan…' : 'Lisää kaupallinen tieto'}</Button></div></form></section>;
}

/** Relationships between people and organisations, listed for one person (expert card) or one organisation (organisation card). Staff enter and confirm them; nothing is inferred from an email address. */
export function AffiliationList({ expert, organization, data, experts }: { expert?: Expert; organization?: Organization; data: OrgData; experts?: Expert[] }) {
  const { isAdmin } = useAuth(); const staff = useStaffProfiles(); const { busy, error, setError, run } = useRun(); const today = todayIso();
  const empty = { id: '', expert_id: expert?.id ?? '', organization_id: organization?.id ?? '', kind: 'työsuhde', title: '', valid_from: '', valid_to: '', invoices: false, note: '' }; const [f, setF] = useState<typeof empty | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; note: string; authority: string } | null>(null);
  const rows = data.affiliations.filter(a => expert ? a.expert_id === expert.id : a.organization_id === organization!.id).sort((a, b) => (b.valid_from ?? '').localeCompare(a.valid_from ?? ''));
  const orgName = (id: string) => data.organizations.find(o => o.id === id)?.name ?? 'Organisaatio'; const person = (id: string) => experts?.find(e => e.id === id)?.name ?? 'Asiantuntija';
  const edit = (a: Affiliation) => setF({ id: a.id, expert_id: a.expert_id, organization_id: a.organization_id, kind: a.kind, title: a.title ?? '', valid_from: a.valid_from ?? '', valid_to: a.valid_to ?? '', invoices: a.invoices, note: a.note ?? '' });
  return <>{!rows.length ? <p className="mb-3 text-sm text-muted-foreground">{expert ? 'Organisaatiosuhteita ei ole kirjattu. Profiilin vapaa tekstikenttä ”Yritys tai yhteistyöorganisaatio” ei ole vahvistettu suhde.' : 'Organisaatioon ei ole liitetty asiantuntijoita.'}</p> : <ul className="mb-3 divide-y rounded-md border">{rows.map(a => { const state = periodState(a, today); const block = affiliationRemoveBlock(a);
    return <li key={a.id} className="space-y-1.5 px-3 py-2 text-sm"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 break-words">
      <p className="font-medium">{expert ? <Link className="text-primary underline-offset-4 hover:underline" to={partnerLink(a.organization_id)}>{orgName(a.organization_id)}</Link> : <Link className="text-primary underline-offset-4 hover:underline" to={`/admin/asiantuntijat?asiantuntija=${a.expert_id}`}>{person(a.expert_id)}</Link>} · {AFFILIATION_LABEL[a.kind]}{a.title ? ` · ${a.title}` : ''}</p>
      <p>{period(a.valid_from, a.valid_to)}{a.invoices ? ' · laskuttaa tämän organisaation kautta' : ''}</p>
      <p className="text-muted-foreground">{a.confirmed_at ? `Vahvisti ${(a.confirmed_by && staff[a.confirmed_by]?.display_name) || 'työtilan käyttäjä'} ${fiDate(a.confirmed_at)}: ${a.confirm_note}` : 'Suhdetta ei ole vahvistettu, joten sitä ei käytetä toimeksiannoissa.'}</p>
      {a.authority !== 'ei' && <p className="text-muted-foreground">Valtuutus: {AUTHORITY_LABEL[a.authority].toLocaleLowerCase('fi')}</p>}{a.note && <p className="text-muted-foreground">{a.note}</p>}</div>
      <div className="flex flex-wrap gap-1.5"><Badge variant={state === 'voimassa' ? 'default' : 'outline'}>{PERIOD_LABEL[state]}</Badge><Badge variant="outline">{a.confirmed_at ? 'Vahvistettu' : 'Vahvistamaton'}</Badge></div></div>
      {confirm?.id === a.id ? <form className="space-y-2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); if (!confirm.note.trim()) { setError('Kirjaa peruste.'); return; } if (await run(() => orgCall('exp_affiliation_confirm', { p_id: a.id, p_confirmed: true, p_authority: confirm.authority, p_note: confirm.note }))) setConfirm(null); }}>
        <Label htmlFor={`ac-${a.id}`}>Mistä suhde vahvistettiin (esimerkiksi sopimus tai organisaation ilmoitus)? *</Label><Textarea id={`ac-${a.id}`} rows={2} maxLength={1000} value={confirm.note} onChange={e => setConfirm({ ...confirm, note: e.target.value })} />
        <Label htmlFor={`aa-${a.id}`}>Valtuutus toimia organisaation puolesta</Label><select id={`aa-${a.id}`} className={field} disabled={!isAdmin} value={confirm.authority} onChange={e => setConfirm({ ...confirm, authority: e.target.value })}>{AUTHORITIES.map(k => <option key={k} value={k}>{AUTHORITY_LABEL[k]}</option>)}</select>
        <p className="text-xs text-muted-foreground">{isAdmin ? 'Valtuutus on kirjaus vahvistetusta asiasta. Se ei vielä avaa organisaation tietoja portaalissa.' : 'Valtuutuksen voi kirjata vain pääkäyttäjä.'}</p>
        <div className="flex flex-wrap gap-2"><Button type="submit" size="sm" disabled={busy}>{busy ? 'Tallennetaan…' : 'Vahvista suhde'}</Button><Button type="button" size="sm" variant="ghost" onClick={() => setConfirm(null)}>Peruuta</Button></div></form>
        : <div className="flex flex-wrap gap-2">{!a.confirmed_at ? <Button type="button" size="sm" variant="outline" onClick={() => setConfirm({ id: a.id, note: '', authority: 'ei' })}><Check className="mr-2 h-4 w-4" />Vahvista suhde</Button> : <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => run(() => orgCall('exp_affiliation_confirm', { p_id: a.id, p_confirmed: false, p_authority: 'ei', p_note: null }))}>Pura vahvistus</Button>}
          <Button type="button" size="sm" variant="ghost" onClick={() => edit(a)}><Pencil className="mr-2 h-4 w-4" />{a.confirmed_at ? 'Muokkaa tai päätä' : 'Muokkaa'}</Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy || !!block} title={block ?? undefined} onClick={() => { if (window.confirm('Poistetaanko organisaatiosuhde?')) run(() => orgCall('exp_affiliation_remove', { p_id: a.id })); }}><Trash2 className="mr-2 h-4 w-4" />Poista</Button></div>}
      </li>; })}</ul>}
    {!f ? <><Problem text={error} /><Button size="sm" variant="outline" onClick={() => setF(empty)}><Plus className="mr-2 h-4 w-4" />{expert ? 'Lisää organisaatiosuhde' : 'Liitä asiantuntija'}</Button></> : <form className="grid gap-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); if (!f.expert_id) { setError('Valitse asiantuntija.'); return; } const gap = affiliationGap(f); if (gap) { setError(gap); return; } if (await run(() => orgCall('exp_affiliation_save', { p: f }))) setF(null); }}>
      {expert ? <Field id="af-org" label="Organisaatio *" wide><select id="af-org" className={field} disabled={!!f.id} value={f.organization_id} onChange={e => setF({ ...f, organization_id: e.target.value })}><option value="">Valitse organisaatio</option>{data.organizations.map(o => <option key={o.id} value={o.id}>{o.name} ({organizationIdText(o)})</option>)}</select></Field>
        : <Field id="af-expert" label="Asiantuntija *" wide><select id="af-expert" className={field} disabled={!!f.id} value={f.expert_id} onChange={e => setF({ ...f, expert_id: e.target.value })}><option value="">Valitse asiantuntija</option>{(experts ?? []).filter(e => e.review_state === 'hyväksytty').map(e => <option key={e.id} value={e.id}>{e.name}</option>)}</select></Field>}
      {expert && !f.id && <p className="text-xs text-muted-foreground sm:col-span-2">Jos organisaatiota ei ole listassa, lisää se ensin näkymässä Kumppaniorganisaatiot.</p>}
      <Field id="af-kind" label="Suhteen laji *"><select id="af-kind" className={field} value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>{AFFILIATION_KINDS.map(k => <option key={k} value={k}>{AFFILIATION_LABEL[k]}</option>)}</select></Field>
      <Field id="af-title" label="Tehtävä tai nimike"><Input id="af-title" maxLength={160} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field>
      <Field id="af-from" label="Alkaa"><Input id="af-from" type="date" value={f.valid_from} onChange={e => setF({ ...f, valid_from: e.target.value })} /></Field><Field id="af-to" label="Päättyy"><Input id="af-to" type="date" value={f.valid_to} onChange={e => setF({ ...f, valid_to: e.target.value })} /></Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.invoices} onChange={e => setF({ ...f, invoices: e.target.checked })} />Henkilö laskuttaa työnsä tämän organisaation kautta</label>
      <Field id="af-note" label="Lisätieto" wide><Textarea id="af-note" rows={2} maxLength={1000} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field>
      {f.id && <p className="text-xs text-muted-foreground sm:col-span-2">Lajin, alkamispäivän tai laskutuksen muutos purkaa vahvistuksen. Päättymispäivän voi lisätä vahvistusta purkamatta.</p>}<Problem text={error} />
      <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" size="sm" disabled={busy}>{busy ? 'Tallennetaan…' : 'Tallenna suhde'}</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setF(null)}>Peruuta</Button></div></form>}</>;
}

/** Expert card section: the person's organisation relationships. */
export function ExpertAffiliations({ expert }: { expert: Expert }) {
  const { data, loading, failed } = useOrgData();
  if (failed) return <p role="alert" className="text-sm text-destructive">Organisaatiosuhteita ei voitu lukea.</p>;
  if (loading) return <p className="text-sm text-muted-foreground">Ladataan…</p>;
  return <AffiliationList expert={expert} data={data} />;
}

/** One line: through which organisations a person is available today. Shown beside suitability, approval and availability, never combined with them. */
export function ThroughLine({ expertId }: { expertId: string }) {
  const { data, loading, failed } = useOrgData(); if (loading || failed) return null;
  const rows = availableThrough(data.affiliations, expertId, todayIso()); const name = (id: string) => data.organizations.find(o => o.id === id)?.name ?? 'organisaatio';
  return <p className="break-words text-sm text-muted-foreground">Käytettävissä organisaation kautta: {rows.length ? rows.map(r => `${name(r.affiliation.organization_id)} (${AFFILIATION_LABEL[r.affiliation.kind].toLocaleLowerCase('fi')}${r.confirmed ? '' : ', vahvistamaton'})`).join(', ') : 'organisaatiosuhdetta ei ole kirjattu'}</p>;
}
