import { useEffect, useState } from 'react';
import { NoEmailContacts } from './NoEmailContacts';
import { useNavigate } from 'react-router-dom';
import { Building2, ChevronDown, ClipboardList, Loader2, Paperclip, Pencil, Plus, Sparkles, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Choice } from './CrmWorkspace';
import { OfferImportDialog } from './OfferImportDialog';
import { OrganizationDialog } from './OrganizationEditDialog';
import { ContactCreateDialog } from './ContactCreateDialog';
import { CRM_SERVICES } from '@/lib/crm';
import { contactHref } from '@/lib/contactRegister';
import { customerProjectLabel, leadHref, unlinkedLeads, type CustomerData, type CustomerRecord } from '@/lib/customerRegister';
import { createCustomerSalesWork, organizationHistoryLocked, registerErrorText } from '@/lib/customerActions';

type Team = { id: string; email: string }[];
const orgHref = (id: string) => `/admin/asiakkaat/${encodeURIComponent(id)}`;
const isOpen = (status: string) => !['koulutukseen', 'ei jatkoon'].includes(status);

/** Severan tapaan asiakasrekisterin päätoiminnot: "Lisää asiakas" ja "Lisää uusi" -valikko. */
export function CustomerActionBar({ data, team, me, onSaved }: { data: CustomerData; team: Team; me: string; onSaved: () => void }) {
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<null | 'org' | 'contact' | 'work' | 'import'>(null);
  const close = () => setDialog(null);
  return <div className="flex flex-wrap items-center gap-2">
    <Button variant="secondary" className="h-10 font-semibold" onClick={() => setDialog('org')}><Plus className="mr-2 h-4 w-4" />Lisää asiakas</Button>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline" className="h-10 text-foreground">Lisää uusi<ChevronDown className="ml-2 h-4 w-4" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Lisää uusi</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => setDialog('org')}><Building2 className="mr-2 h-4 w-4" />Asiakas (organisaatio)</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setDialog('contact')}><UserPlus className="mr-2 h-4 w-4" />Yhteyshenkilö</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setDialog('work')}><Plus className="mr-2 h-4 w-4" />Myyntityö asiakkaalle</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setDialog('import')}><Sparkles className="mr-2 h-4 w-4" />Tuo tarjous tai keskustelu</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <OrganizationDialog open={dialog === 'org'} onOpenChange={o => !o && close()} team={team} me={me} onSaved={id => { close(); onSaved(); navigate(orgHref(id)); }} onOpenExisting={id => { close(); navigate(orgHref(id)); }} />
    <ContactCreateDialog open={dialog === 'contact'} onOpenChange={o => !o && close()} organizations={data.organizations} onCreated={id => { close(); onSaved(); navigate(contactHref(id)); }} onOpenExisting={id => { close(); navigate(contactHref(id)); }} />
    <CustomerSalesWorkDialog open={dialog === 'work'} onOpenChange={o => !o && close()} data={data} team={team} me={me} onCreated={id => { close(); onSaved(); navigate(leadHref(id)); }} />
    <OfferImportDialog open={dialog === 'import'} onOpenChange={o => setDialog(o ? 'import' : null)} leads={unlinkedLeads(data.leads)} onImported={onSaved} />
  </div>;
}

/** Asiakaskortin toiminnot; tehtävät ja yhteydenpito kirjataan aina asiakkaan myyntityölle. */
export function CustomerCardActions({ record: r, data, team, me, onSaved, edit, setEdit, open }: { record: CustomerRecord; data: CustomerData; team: Team; me: string; onSaved: () => void; edit: null | { focus: 'owner' | 'businessId' | null }; setEdit: (e: null | { focus: 'owner' | 'businessId' | null }) => void; open?: { dialog: 'contact' | 'work'; title?: string; n: number } | null }) {
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<null | 'contact' | 'work'>(open?.dialog ?? null);
  // An accepted proposal opens the existing form; the dialog's own save button stays the only write.
  useEffect(() => { if (open) setDialog(open.dialog); }, [open]);
  const openLeads = r.leads.filter(l => isOpen(l.status));
  return <div className="flex flex-wrap items-center gap-2">
    <Button variant="secondary" size="sm" className="font-semibold" onClick={() => setDialog('work')}><Plus className="mr-2 h-4 w-4" />Lisää myyntityö</Button>
    <Button variant="outline" size="sm" onClick={() => setDialog('contact')}><UserPlus className="mr-2 h-4 w-4" />Lisää yhteyshenkilö</Button>
    <Button variant="outline" size="sm" onClick={() => navigate(`${orgHref(r.organization.id)}?osio=tiedostot&lisaa=tiedosto`)}><Paperclip className="mr-2 h-4 w-4" />Lisää tiedosto</Button>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline" size="sm"><ClipboardList className="mr-2 h-4 w-4" />Kirjaa tehtävä tai yhteydenpito<ChevronDown className="ml-2 h-4 w-4" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuItem onSelect={() => navigate(`${orgHref(r.organization.id)}?osio=yhteenveto&korjaa=customer-task`)}>Tehtävä suoraan asiakkaalle</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Tehtävä tai yhteydenpito myyntityölle</DropdownMenuLabel>
        {openLeads.length ? openLeads.map(l => <DropdownMenuItem key={l.id} onSelect={() => navigate(`${leadHref(l.id)}&kortti=yhteenveto`)}>{customerProjectLabel(r, l.id)}</DropdownMenuItem>) : <DropdownMenuItem onSelect={() => setDialog('work')}>Ei avoimia myyntitöitä – lisää myyntityö</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
    <Button variant="outline" size="sm" onClick={() => setEdit({ focus: null })}><Pencil className="mr-2 h-4 w-4" />Muokkaa asiakasta</Button>
    <OrganizationDialog open={!!edit} onOpenChange={o => !o && setEdit(null)} organization={r.organization} locked={organizationHistoryLocked(data, r.organization.id)} focus={edit?.focus} team={team} me={me} onSaved={() => { setEdit(null); onSaved(); }} onOpenExisting={id => { setEdit(null); navigate(orgHref(id)); }} />
    <ContactCreateDialog open={dialog === 'contact'} onOpenChange={o => !o && setDialog(null)} organizations={data.organizations} organizationId={r.organization.id} onCreated={() => { setDialog(null); onSaved(); }} onOpenExisting={id => { setDialog(null); navigate(contactHref(id)); }} />
    <CustomerSalesWorkDialog open={dialog === 'work'} onOpenChange={o => !o && setDialog(null)} data={data} team={team} me={me} organizationId={r.organization.id} proposedTitle={open?.dialog === 'work' ? open.title : undefined} onCreated={id => { setDialog(null); onSaved(); navigate(leadHref(id)); }} />
  </div>;
}

function CustomerSalesWorkDialog({ open, onOpenChange, ...rest }: { open: boolean; onOpenChange: (o: boolean) => void; data: CustomerData; team: Team; me: string; organizationId?: string; proposedTitle?: string; onCreated: (leadId: string) => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="ws-dialog ws-area-sales max-h-[90dvh] max-w-xl overflow-y-auto">{open && <CustomerSalesWorkForm {...rest} />}</DialogContent>
  </Dialog>;
}

function CustomerSalesWorkForm({ data, team, me, organizationId, proposedTitle, onCreated }: { data: CustomerData; team: Team; me: string; organizationId?: string; proposedTitle?: string; onCreated: (leadId: string) => void }) {
  const [key] = useState(() => crypto.randomUUID());
  const [org, setOrg] = useState(organizationId ?? '');
  const contacts = data.contacts.filter(c => c.organization_id === org);
  const [contact, setContact] = useState('none');
  const [title, setTitle] = useState(proposedTitle?.slice(0, 200) ?? ''); const [svc, setSvc] = useState('muu'); const [value, setValue] = useState(''); const [owner, setOwner] = useState(me);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const amount = value.trim() ? Number(value.replace(/\s/g, '').replace(',', '.')) : null;
  const missing = [...(org ? [] : ['asiakas']), ...(title.trim() ? [] : ['myyntityön nimi']), ...(amount !== null && (!Number.isFinite(amount) || amount < 0) ? ['kelvollinen arvo'] : [])];
  const fixed = data.organizations.find(o => o.id === organizationId);
  const owners: [string, string][] = team.length ? team.map(t => [t.id, t.id === me ? `${t.email} (minä)` : t.email]) : [[me, 'Minä']];
  const save = async () => {
    setBusy(true); setError('');
    try { const id = await createCustomerSalesWork({ organizationId: org, contactId: contact === 'none' ? '' : contact, title, service: svc, value: amount, ownerId: owner, opKey: key }); toast.success('Myyntityö lisätty asiakkaalle Liidi-vaiheeseen. Asiakkaalle ei lähetetty viestiä.'); onCreated(id); }
    catch (e) { setError(registerErrorText(e)); }
    finally { setBusy(false); }
  };
  return <>
    <DialogHeader><DialogTitle>Lisää myyntityö asiakkaalle</DialogTitle><DialogDescription>Myyntityö liitetään valmiiksi asiakkaaseen ja yhteyshenkilöön, ja sen myyntikortti avautuu. Asiakkaalle ei lähetetä viestiä.</DialogDescription></DialogHeader>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); if (!missing.length) save(); }}>
      {proposedTitle && <p role="status" className="rounded-md border border-l-4 border-l-keuda-blue bg-ws-tint p-2 text-sm sm:col-span-2">Asiakkuusjohtajan ehdotus: nimi on esitäytetty. Tarkista tiedot; mitään ei tallenneta ennen kuin tallennat itse.</p>}
      <div className="sm:col-span-2">{fixed ? <p className="text-sm">Asiakas: <strong>{fixed.name}</strong></p> : <Choice label="Asiakas" value={org} onChange={v => { setOrg(v); setContact('none'); }} options={[...data.organizations].sort((a, b) => a.name.localeCompare(b.name, 'fi')).map(o => [o.id, o.name] as [string, string])} />}</div>
      <div className="sm:col-span-2 space-y-1"><Label htmlFor="csw-title">Myyntityön nimi</Label><Input id="csw-title" maxLength={200} placeholder="Esim. Aseptiikka hoitotyössä, tilauskoulutus" value={title} onChange={e => setTitle(e.target.value)} /></div>
      <Choice label="Yhteyshenkilö" value={contact} onChange={setContact} options={[['none', contacts.length ? 'Ei valittu' : 'Asiakkaalla ei yhteyshenkilöitä'], ...contacts.filter(c => c.email?.trim()).map(c => [c.id, `${c.name} (${c.email})`] as [string, string])]} />
      <div className="sm:col-span-2"><NoEmailContacts contacts={contacts} /></div>
      <Choice label="Palvelu" value={svc} onChange={setSvc} options={Object.entries(CRM_SERVICES).filter(([k]) => k !== 'all')} />
      <div className="space-y-1"><Label htmlFor="csw-value">Arvioitu arvo € (alv 0 %)</Label><Input id="csw-value" inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} /></div>
      <Choice label="Vastuuhenkilö" value={owner} onChange={setOwner} options={owners} />
      {missing.length > 0 && <p className="sm:col-span-2 text-xs text-muted-foreground">Puuttuu: {missing.join(', ')}</p>}
      {error && <p role="alert" className="sm:col-span-2 text-sm text-destructive">{error}</p>}
      <div className="sm:col-span-2 flex justify-end"><Button type="submit" disabled={busy || missing.length > 0}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}Tallenna myyntityö</Button></div>
    </form>
  </>;
}
