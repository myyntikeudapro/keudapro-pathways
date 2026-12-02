import { useMemo, useState } from 'react';
import { ChevronDown, ClipboardList, FileText, Loader2, Plus, Search, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Choice } from './CrmWorkspace';
import { OfferImportDialog } from './OfferImportDialog';
import { CRM_SERVICES, type Lead, type TeamMember } from '@/lib/crm';
import { unlinkedLeads } from '@/lib/customerRegister';

const ERRORS: Record<string, string> = {
  TITLE_REQUIRED: 'Anna myyntityölle nimi.', CUSTOMER_REQUIRED: 'Anna asiakas tai yhteyshenkilö.', EMAIL_INVALID: 'Tarkista sähköpostiosoite.',
  VALUE_INVALID: 'Tarkista arvioitu arvo.', FIELD_TOO_LONG: 'Jokin kenttä on liian pitkä.', SERVICE_INVALID: 'Valitse palvelu listalta.',
};
const errorText = (m: string) => Object.entries(ERRORS).find(([k]) => m.includes(k))?.[1] ?? (/myynnin käyttöoikeus/.test(m) ? 'Vastuuhenkilöllä on oltava myynnin käyttöoikeus.' : 'Myyntityön tallennus epäonnistui.');
const opKey = () => crypto.randomUUID();
const isOpen = (l: Lead) => !['koulutukseen', 'ei jatkoon'].includes(l.status);

/** Severan "Lisää myyntityö" + "Lisää uusi" -valikko: päätoiminnot näkyvät myynnin kaikilla välilehdillä. */
export function SalesActionBar({ leads, team, me, service, onSaved, onOpenLead }: { leads: Lead[]; team: TeamMember[]; me: string; service: string; onSaved: () => void; onOpenLead: (id: string, extra?: Record<string, string>) => void }) {
  const [dialog, setDialog] = useState<null | 'work' | 'offer' | 'task' | 'import'>(null);
  return <div className="flex flex-wrap items-center gap-2">
    <Button variant="secondary" onClick={() => setDialog('work')} className="h-10 font-semibold"><Plus className="mr-2 h-4 w-4" />Lisää myyntityö</Button>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline" className="h-10 text-foreground">Lisää uusi<ChevronDown className="ml-2 h-4 w-4" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Lisää uusi</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => setDialog('work')}><Plus className="mr-2 h-4 w-4" />Myyntityö</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setDialog('offer')}><FileText className="mr-2 h-4 w-4" />Tarjous</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setDialog('task')}><ClipboardList className="mr-2 h-4 w-4" />Tehtävä</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setDialog('import')}><Sparkles className="mr-2 h-4 w-4" />Tuo tarjous tai keskustelu</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <Dialog open={dialog === 'work'} onOpenChange={o => !o && setDialog(null)}>
      <DialogContent className="ws-dialog ws-area-sales max-w-xl max-h-[90dvh] overflow-y-auto">
        {dialog === 'work' && <NewSalesWorkForm team={team} me={me} service={service} onCreated={id => { setDialog(null); onSaved(); onOpenLead(id); }} />}
      </DialogContent>
    </Dialog>
    <Dialog open={dialog === 'offer' || dialog === 'task'} onOpenChange={o => !o && setDialog(null)}>
      <DialogContent className="ws-dialog ws-area-sales max-w-lg max-h-[90dvh] overflow-y-auto">
        {(dialog === 'offer' || dialog === 'task') && <PickSalesWork mode={dialog} leads={leads.filter(isOpen)} onPick={id => { const mode = dialog; setDialog(null); onOpenLead(id, mode === 'offer' ? { tehtava: 'offers' } : { kortti: 'yhteenveto' }); }} />}
      </DialogContent>
    </Dialog>
    <OfferImportDialog open={dialog === 'import'} onOpenChange={o => setDialog(o ? 'import' : null)} leads={unlinkedLeads(leads)} onImported={onSaved} />
  </div>;
}

function NewSalesWorkForm({ team, me, service, onCreated }: { team: TeamMember[]; me: string; service: string; onCreated: (id: string) => void }) {
  const [key] = useState(opKey);
  const [title, setTitle] = useState('');
  const [organization, setOrganization] = useState('');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [svc, setSvc] = useState(CRM_SERVICES[service] && service !== 'all' ? service : 'muu');
  const [value, setValue] = useState('');
  const [owner, setOwner] = useState(me);
  const [busy, setBusy] = useState(false);
  const owners: [string, string][] = team.length ? team.map(t => [t.id, t.id === me ? `${t.email} (minä)` : t.email]) : [[me, 'Minä']];
  const save = async () => {
    const amount = value.trim() ? Number(value.replace(/\s/g, '').replace(',', '.')) : null;
    if (!title.trim()) return toast.error(ERRORS.TITLE_REQUIRED);
    if (!organization.trim() && !contact.trim()) return toast.error(ERRORS.CUSTOMER_REQUIRED);
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) return toast.error(ERRORS.VALUE_INVALID);
    setBusy(true);
    const { data, error } = await supabase.rpc('crm_create_sales_work', { p_title: title, p_organization: organization, p_contact_name: contact, p_email: email, p_phone: phone, p_service_key: svc, p_deal_value: amount, p_owner_id: owner, p_op_key: key });
    setBusy(false);
    if (error || !data) return toast.error(errorText(error?.message ?? ''));
    toast.success('Myyntityö lisätty Liidi-vaiheeseen. Asiakkaalle ei lähetetty viestiä.');
    onCreated(data as string);
  };
  return <>
    <DialogHeader><DialogTitle>Lisää myyntityö</DialogTitle><DialogDescription>Uusi myyntityö syntyy Liidi-vaiheeseen ja sen myyntikortti avautuu. Asiakkaalle ei lähetetä viestiä.</DialogDescription></DialogHeader>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); save(); }}>
      <div className="sm:col-span-2 space-y-1"><Label htmlFor="sw-title">Myyntityön nimi *</Label><Input id="sw-title" maxLength={200} placeholder="Esim. Hätäensiapukurssi 4 t, tilauskoulutus" value={title} onChange={e => setTitle(e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="sw-org">Asiakas tai yritys</Label><Input id="sw-org" maxLength={200} value={organization} onChange={e => setOrganization(e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="sw-contact">Yhteyshenkilö</Label><Input id="sw-contact" maxLength={200} value={contact} onChange={e => setContact(e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="sw-email">Sähköposti</Label><Input id="sw-email" type="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor="sw-phone">Puhelin</Label><Input id="sw-phone" maxLength={50} value={phone} onChange={e => setPhone(e.target.value)} /></div>
      <Choice label="Palvelu" value={svc} onChange={setSvc} options={Object.entries(CRM_SERVICES).filter(([k]) => k !== 'all')} />
      <div className="space-y-1"><Label htmlFor="sw-value">Arvioitu arvo € (alv 0 %)</Label><Input id="sw-value" inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} /></div>
      <div className="sm:col-span-2"><Choice label="Vastuuhenkilö" value={owner} onChange={setOwner} options={owners} /></div>
      <p className="sm:col-span-2 text-xs text-muted-foreground">* pakollinen. Lisäksi asiakas tai yhteyshenkilö. Asiakasrekisteriin liittäminen tehdään myyntikortilla Y-tunnuksella.</p>
      <div className="sm:col-span-2 flex justify-end"><Button type="submit" disabled={busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}Tallenna myyntityö</Button></div>
    </form>
  </>;
}

function PickSalesWork({ mode, leads, onPick }: { mode: 'offer' | 'task'; leads: Lead[]; onPick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const rows = useMemo(() => leads.filter(l => `${l.name} ${l.organization ?? ''} ${l.email}`.toLowerCase().includes(q.toLowerCase())).slice(0, 50), [leads, q]);
  return <>
    <DialogHeader><DialogTitle>{mode === 'offer' ? 'Uusi tarjous' : 'Uusi tehtävä'}</DialogTitle><DialogDescription>Valitse ensin myyntityö. Sen myyntikortti avautuu {mode === 'offer' ? 'tarjouksen kohtaan' : 'tehtävien kohtaan'}.</DialogDescription></DialogHeader>
    <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input aria-label="Hae myyntityötä" className="pl-9" placeholder="Hae asiakas tai yritys" value={q} onChange={e => setQ(e.target.value)} /></div>
    <div className="max-h-[50vh] overflow-y-auto divide-y rounded-md border">
      {rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Ei avoimia myyntitöitä. Lisää ensin myyntityö.</p> : rows.map(l => <button key={l.id} type="button" onClick={() => onPick(l.id)} className="w-full text-left px-3 py-2 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="block text-sm font-medium">{l.organization || l.name}</span><span className="block text-xs text-muted-foreground">{l.organization ? l.name : l.email} · {l.status}</span></button>)}
    </div>
  </>;
}
