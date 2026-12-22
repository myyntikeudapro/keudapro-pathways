import { NoEmailContacts } from './NoEmailContacts';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, Loader2, Plus, Search, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Choice } from './CrmWorkspace';
import { RegistryFacts, RegistryResults } from './RegistryLookup';
import { CRM_SERVICES, type TeamMember } from '@/lib/crm';
import { findOrganizations, linkErrorText, normalizeBusinessId, type OrganizationCandidate } from '@/lib/customerLink';
import { EMPTY_CONTACT, contactFormErrors, createContact, createCustomerSalesWork, createOrganization, registerErrorText, type ContactForm } from '@/lib/customerActions';
import { registryByBusinessId, type RegistryCompany } from '@/lib/ytj';

const db = supabase as any;
type Customer = { kind: 'existing'; org: OrganizationCandidate } | { kind: 'new'; company: RegistryCompany | null; name: string; businessId: string } | null;
type ContactMode = 'existing' | 'new' | 'later';
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const LEGACY_ERRORS: Record<string, string> = { TITLE_REQUIRED: 'Anna myyntityölle nimi.', CUSTOMER_REQUIRED: 'Anna asiakas tai yhteyshenkilö.', EMAIL_INVALID: 'Tarkista sähköpostiosoite.', VALUE_INVALID: 'Tarkista arvioitu arvo.', FIELD_TOO_LONG: 'Jokin kenttä on liian pitkä.', SERVICE_INVALID: 'Valitse palvelu listalta.' };
const legacyError = (m: string) => Object.entries(LEGACY_ERRORS).find(([k]) => m.includes(k))?.[1] ?? (/myynnin käyttöoikeus/.test(m) ? 'Vastuuhenkilöllä on oltava myynnin käyttöoikeus.' : 'Myyntityön tallennus epäonnistui.');

/**
 * New sales work in three steps: customer (register or official YTJ register by business ID / name),
 * contact person, sales work. Company customers are created and linked by business ID in the same flow,
 * so the card does not open with "organisation not linked". Without a business ID the work goes to the
 * linking queue and the order step stays blocked until a customer with a business ID is chosen.
 */
export function NewSalesWorkForm({ team, me, service, onCreated }: { team: TeamMember[]; me: string; service: string; onCreated: (id: string) => void }) {
  const [keys] = useState(() => ({ org: crypto.randomUUID(), contact: crypto.randomUUID(), work: crypto.randomUUID() }));
  const [noBid, setNoBid] = useState(false);
  const [term, setTerm] = useState(''); const [searched, setSearched] = useState('');
  const [customer, setCustomer] = useState<Customer>(null);
  const [contactMode, setContactMode] = useState<ContactMode>('new');
  const [contactId, setContactId] = useState('');
  const [c, setC] = useState<ContactForm>(EMPTY_CONTACT);
  const [free, setFree] = useState({ organization: '', contact: '', email: '', phone: '' });
  const [title, setTitle] = useState('');
  const [svc, setSvc] = useState(CRM_SERVICES[service] && service !== 'all' ? service : 'muu');
  const [value, setValue] = useState('');
  const [owner, setOwner] = useState(me);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  // Steps already saved in this form; a retry continues from here instead of creating twice.
  const [saved, setSaved] = useState<{ orgId?: string; contactId?: string | null }>({});
  const owners: [string, string][] = team.length ? team.map(t => [t.id, t.id === me ? `${t.email} (minä)` : t.email]) : [[me, 'Minä']];

  const candidates = useQuery({ queryKey: ['org_candidates', searched], enabled: searched.length >= 2, queryFn: () => findOrganizations(searched) });
  const orgId = customer?.kind === 'existing' ? customer.org.id : null;
  const contacts = useQuery({ queryKey: ['org_contacts', orgId], enabled: !!orgId, queryFn: async () => {
    const { data, error } = await db.from('crm_contacts').select('id,name,email').eq('organization_id', orgId).order('name');
    if (error) throw error; return data as { id: string; name: string; email: string }[];
  } });

  const chooseExisting = (org: OrganizationCandidate) => { setCustomer({ kind: 'existing', org }); setContactMode('existing'); setContactId(''); setSaved({}); };
  const chooseNew = (company: RegistryCompany | null, manual?: { name: string; businessId: string }) => {
    setCustomer({ kind: 'new', company, name: company?.name ?? manual?.name ?? '', businessId: company?.businessId ?? manual?.businessId ?? '' });
    setContactMode('new'); setSaved({});
  };
  const newBid = customer?.kind === 'new' ? normalizeBusinessId(customer.businessId) : null;

  const missing: string[] = [];
  if (!title.trim()) missing.push('myyntityön nimi');
  if (noBid) { if (!free.organization.trim() && !free.contact.trim()) missing.push('asiakas tai yhteyshenkilö'); if (free.email.trim() && !EMAIL.test(free.email.trim())) missing.push('kelvollinen sähköposti'); }
  else {
    if (!customer) missing.push('asiakas (hae Y-tunnuksella tai nimellä)');
    else if (customer.kind === 'new' && (!customer.name.trim() || !newBid)) missing.push('uuden asiakkaan nimi ja kelvollinen Y-tunnus');
    if (customer && contactMode === 'existing' && !contactId) missing.push('yhteyshenkilö');
    if (customer && contactMode === 'new') missing.push(...contactFormErrors(c, false, true));
  }
  const amount = value.trim() ? Number(value.replace(/\s/g, '').replace(',', '.')) : null;
  if (amount !== null && (!Number.isFinite(amount) || amount < 0)) missing.push('kelvollinen arvo');

  const save = async () => {
    if (missing.length || busy) return;
    setBusy(true); setError('');
    try {
      if (noBid) {
        const { data, error } = await supabase.rpc('crm_create_sales_work', { p_title: title, p_organization: free.organization, p_contact_name: free.contact, p_email: free.email, p_phone: free.phone, p_service_key: svc, p_deal_value: amount, p_owner_id: owner, p_op_key: keys.work });
        if (error || !data) { setError(legacyError(error?.message ?? '')); return; }
        toast.success('Myyntityö lisätty. Asiakas liitetään myöhemmin Y-tunnuksella ennen tilausta. Asiakkaalle ei lähetetty viestiä.');
        return onCreated(data as string);
      }
      let organizationId = saved.orgId ?? orgId!;
      let contact: string | null = saved.contactId !== undefined ? saved.contactId : contactMode === 'existing' ? contactId : null;
      if (customer!.kind === 'new' && !saved.orgId) {
        const r = await createOrganization({ name: customer!.name, businessId: newBid!, ownerId: owner }, contactMode === 'new' ? c : null, keys.org);
        organizationId = r.organization_id; contact = r.contact_id;
        setSaved({ orgId: organizationId, contactId: contact });
        if (customer!.company) await registryByBusinessId(newBid!, organizationId).catch(() => toast.warning('Asiakas perustettiin, mutta virallisten osoitetietojen tallennus epäonnistui. Päivitä ne asiakaskortilta.'));
      } else if (customer!.kind === 'existing' && contactMode === 'new' && saved.contactId === undefined) {
        contact = (await createContact(organizationId, c, keys.contact)).contact_id;
        setSaved({ orgId: organizationId, contactId: contact });
      }
      const id = await createCustomerSalesWork({ organizationId, contactId: contact ?? '', title, service: svc, value: amount, ownerId: owner, opKey: keys.work });
      toast.success(contact ? 'Myyntityö lisätty asiakkaalle. Asiakkaalle ei lähetetty viestiä.' : 'Myyntityö lisätty asiakkaalle. Valitse yhteyshenkilö ennen tilausta. Asiakkaalle ei lähetetty viestiä.');
      onCreated(id);
    } catch (e) {
      setError(registerErrorText(e));
    } finally { setBusy(false); }
  };

  return <>
    <DialogHeader><DialogTitle>Lisää myyntityö</DialogTitle><DialogDescription>Valitse asiakas Y-tunnuksella tai nimellä. Uuden asiakkaan viralliset tiedot haetaan yritysrekisteristä (YTJ). Asiakkaalle ei lähetetä viestiä.</DialogDescription></DialogHeader>
    <form className="space-y-5" onSubmit={e => { e.preventDefault(); save(); }}>
      <section className="space-y-2" aria-labelledby="sw-step1">
        <h3 id="sw-step1" className="text-sm font-semibold">1. Asiakas</h3>
        {!noBid ? <>
          {customer ? <div className="flex flex-wrap items-start justify-between gap-2 rounded-md border bg-muted/40 p-2">
            {customer.kind === 'existing'
              ? <div className="text-sm"><p className="font-medium">{customer.org.name}</p><p className="text-xs text-muted-foreground">Asiakasrekisterissä · {customer.org.business_id ?? 'Y-tunnus puuttuu'}</p></div>
              : customer.company ? <div><RegistryFacts c={customer.company} /><p className="text-xs text-muted-foreground">Uusi asiakas – perustetaan tallennettaessa</p></div>
              : <div className="grid w-full gap-2 sm:grid-cols-2"><div className="space-y-1"><Label htmlFor="sw-new-name">Asiakkaan nimi</Label><Input id="sw-new-name" maxLength={200} value={customer.name} onChange={e => setCustomer({ ...customer, name: e.target.value })} /></div><div className="space-y-1"><Label htmlFor="sw-new-bid">Y-tunnus</Label><Input id="sw-new-bid" placeholder="1234567-8" value={customer.businessId} onChange={e => setCustomer({ ...customer, businessId: e.target.value })} /></div></div>}
            <Button type="button" variant="ghost" size="sm" onClick={() => { setCustomer(null); setSaved({}); }} disabled={!!saved.orgId && customer.kind === 'new'}>Vaihda asiakas</Button>
          </div> : <>
            <div className="flex gap-2"><Input aria-label="Hae asiakasta Y-tunnuksella tai nimellä" value={term} onChange={e => setTerm(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setSearched(term.trim()); } }} placeholder="Y-tunnus (1234567-8) tai yrityksen nimi" /><Button type="button" variant="outline" onClick={() => setSearched(term.trim())}><Search className="mr-2 h-4 w-4" />Hae</Button></div>
            {searched.length >= 2 && <section aria-label="Asiakasrekisteri" className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Asiakasrekisteri</p>
              {candidates.isFetching && <p role="status" className="text-xs text-muted-foreground"><Loader2 className="mr-1 inline h-3 w-3 animate-spin" />Haetaan…</p>}
              {candidates.isError && <p role="alert" className="text-xs text-destructive">{linkErrorText(candidates.error)}</p>}
              {candidates.isSuccess && (candidates.data.length === 0 ? <p className="text-xs text-muted-foreground">Ei vielä asiakkaana.</p>
                : <ul className="divide-y rounded-md border">{candidates.data.map(o => <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 p-2 text-sm"><span>{o.name}<span className="block text-xs text-muted-foreground">{o.business_id ?? 'Y-tunnus puuttuu'}</span></span><Button type="button" size="sm" variant="outline" onClick={() => chooseExisting(o)}>Valitse</Button></li>)}</ul>)}
            </section>}
            {searched.length >= 3 && candidates.isSuccess && <RegistryResults query={searched} known={candidates.data} onPick={co => chooseNew(co)} onPickExisting={chooseExisting} />}
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {searched.length >= 2 && <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => chooseNew(null, { name: normalizeBusinessId(searched) ? '' : searched, businessId: normalizeBusinessId(searched) ?? '' })}>Syötä uuden asiakkaan tiedot käsin</Button>}
              <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => { setNoBid(true); setCustomer(null); }}>Ei Y-tunnusta (yksityishenkilö tai selvitetään myöhemmin)</Button>
            </div>
          </>}
        </> : <>
          <p className="rounded-md border bg-muted/40 p-2 text-xs text-muted-foreground">Myyntityö tallentuu ilman asiakasrekisterin asiakasta. Ennen tilauksen vahvistusta asiakas valitaan myyntikortilla Y-tunnuksella. <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setNoBid(false)}>Hae sittenkin Y-tunnuksella</Button></p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor="sw-org">Asiakas tai yritys</Label><Input id="sw-org" maxLength={200} value={free.organization} onChange={e => setFree({ ...free, organization: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="sw-contact">Yhteyshenkilö</Label><Input id="sw-contact" maxLength={200} value={free.contact} onChange={e => setFree({ ...free, contact: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="sw-email">Sähköposti</Label><Input id="sw-email" type="email" maxLength={254} value={free.email} onChange={e => setFree({ ...free, email: e.target.value })} /></div>
            <div className="space-y-1"><Label htmlFor="sw-phone">Puhelin</Label><Input id="sw-phone" maxLength={50} value={free.phone} onChange={e => setFree({ ...free, phone: e.target.value })} /></div>
          </div>
        </>}
      </section>

      {!noBid && customer && <section className="space-y-2" aria-labelledby="sw-step2">
        <h3 id="sw-step2" className="text-sm font-semibold">2. Yhteyshenkilö</h3>
        {customer.kind === 'existing' && (contacts.isPending ? <p role="status" className="text-xs text-muted-foreground">Ladataan yhteyshenkilöitä…</p>
          : contacts.data?.filter(p => p.email?.trim()).map(p => <label key={p.id} className="flex items-center gap-2 text-sm"><input type="radio" name="sw-contact-mode" checked={contactMode === 'existing' && contactId === p.id} onChange={() => { setContactMode('existing'); setContactId(p.id); }} />{p.name} <span className="text-xs text-muted-foreground">{p.email}</span></label>))}
        {customer.kind === 'existing' && <NoEmailContacts contacts={contacts.data ?? []} />}
        <label className="flex items-center gap-2 text-sm"><input type="radio" name="sw-contact-mode" checked={contactMode === 'new'} onChange={() => setContactMode('new')} /><UserPlus className="h-4 w-4" />Uusi yhteyshenkilö</label>
        {contactMode === 'new' && <div className="grid gap-3 pl-6 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="sw-c-name">Nimi</Label><Input id="sw-c-name" maxLength={160} value={c.name} onChange={e => setC({ ...c, name: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="sw-c-email">Sähköposti</Label><Input id="sw-c-email" type="email" maxLength={254} value={c.email} onChange={e => setC({ ...c, email: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="sw-c-phone">Puhelin</Label><Input id="sw-c-phone" maxLength={40} value={c.phone} onChange={e => setC({ ...c, phone: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="sw-c-title">Tehtävänimike</Label><Input id="sw-c-title" maxLength={160} value={c.job_title} onChange={e => setC({ ...c, job_title: e.target.value })} /></div>
        </div>}
        <label className="flex items-center gap-2 text-sm"><input type="radio" name="sw-contact-mode" checked={contactMode === 'later'} onChange={() => setContactMode('later')} />Lisätään myöhemmin <span className="text-xs text-muted-foreground">(pakollinen ennen tilauksen vahvistusta)</span></label>
      </section>}

      <section className="space-y-3" aria-labelledby="sw-step3">
        <h3 id="sw-step3" className="text-sm font-semibold">{noBid ? '2.' : '3.'} Myyntityö</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2 space-y-1"><Label htmlFor="sw-title">Myyntityön nimi</Label><Input id="sw-title" maxLength={200} placeholder="Esim. Hätäensiapukurssi 4 t, tilauskoulutus" value={title} onChange={e => setTitle(e.target.value)} /></div>
          <Choice label="Palvelu" value={svc} onChange={setSvc} options={Object.entries(CRM_SERVICES).filter(([k]) => k !== 'all')} />
          <div className="space-y-1"><Label htmlFor="sw-value">Arvioitu arvo € (alv 0 %)</Label><Input id="sw-value" inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} /></div>
          <div className="sm:col-span-2"><Choice label="Vastuuhenkilö (myös uuden asiakkaan asiakkuusvastaava)" value={owner} onChange={setOwner} options={owners} /></div>
        </div>
      </section>
      {missing.length > 0 && <p className="text-xs text-muted-foreground">Puuttuu: {missing.join(', ')}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end"><Button type="submit" disabled={busy || missing.length > 0}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : customer?.kind === 'new' ? <Building2 className="mr-2 h-4 w-4" /> : <Plus className="mr-2 h-4 w-4" />}{customer?.kind === 'new' ? 'Perusta asiakas ja tallenna myyntityö' : 'Tallenna myyntityö'}</Button></div>
    </form>
  </>;
}
