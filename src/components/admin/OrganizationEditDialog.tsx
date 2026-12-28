import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RegistryResults, useAutoLookup } from './RegistryLookup';
import { REGISTRY_MANUAL_NOTE, registryByBusinessId, registryLookupTerm } from '@/lib/ytj';
import { findOrganizations, normalizeBusinessId } from '@/lib/customerLink';
import { Building2, Loader2, Save, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Choice } from './CrmWorkspace';
import { ContactFields } from './ContactCreateDialog';
import { DEFAULT_ACCOUNT_OWNER_ID, DEFAULT_ACCOUNT_OWNER_NAME, EMPTY_CONTACT, contactFormErrors, createOrganization, existingId, organizationFormErrors, registerErrorText, updateOrganization, type ContactForm, type OrganizationForm } from '@/lib/customerActions';
import type { Organization } from '@/lib/customerRegister';

type Team = { id: string; email: string }[];
const NONE = 'none';
const ownerOptions = (team: Team, me: string, current?: string | null): [string, string][] => [[NONE, `Oletus: ${DEFAULT_ACCOUNT_OWNER_NAME}`], ...team.map(t => [t.id, t.id === DEFAULT_ACCOUNT_OWNER_ID ? DEFAULT_ACCOUNT_OWNER_NAME : t.id === me ? `${t.email} (minä)` : t.email] as [string, string]), ...(current && !team.some(t => t.id === current) ? [[current, `${current === DEFAULT_ACCOUNT_OWNER_ID ? DEFAULT_ACCOUNT_OWNER_NAME : `Tallennettu vastuuhenkilö ${current.slice(0, 8)}`}`] as [string, string]] : [])];

/** New customer (with optional first contact) or edit of an existing one; saves only through the register commands. */
export function OrganizationDialog({ open, onOpenChange, organization, locked = false, focus, team, me, onSaved, onOpenExisting }: { open: boolean; onOpenChange: (o: boolean) => void; organization?: Organization; locked?: boolean; focus?: 'owner' | 'businessId' | null; team: Team; me: string; onSaved: (organizationId: string) => void; onOpenExisting: (organizationId: string) => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="ws-dialog ws-area-sales max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
      {open && <OrganizationForm organization={organization} locked={locked} focus={focus} team={team} me={me} onSaved={onSaved} onOpenExisting={onOpenExisting} onCancel={() => onOpenChange(false)} />}
    </DialogContent>
  </Dialog>;
}

function OrganizationForm({ organization: o, locked, focus, team, me, onSaved, onOpenExisting, onCancel }: { organization?: Organization; locked: boolean; focus?: 'owner' | 'businessId' | null; team: Team; me: string; onSaved: (id: string) => void; onOpenExisting: (id: string) => void; onCancel: () => void }) {
  const [key] = useState(() => crypto.randomUUID());
  const [f, setF] = useState<OrganizationForm>({ name: o?.name ?? '', businessId: o?.business_id ?? '', ownerId: o?.owner_id ?? DEFAULT_ACCOUNT_OWNER_ID, einvoiceAddress: o?.einvoice_address ?? '', einvoiceOperator: o?.einvoice_operator ?? '' });
  const [c, setC] = useState<ContactForm>(EMPTY_CONTACT);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [existing, setExisting] = useState<string | null>(null);
  useEffect(() => { if (focus) window.setTimeout(() => document.getElementById(focus === 'owner' ? 'org-owner' : 'org-bid')?.focus(), 50); }, [focus]);
  const [manual, setLookup] = useState(''); const auto = useAutoLookup(f.name, f.businessId, !o);
  // A new customer is recognised while typing; an existing one is re-checked only on request.
  const lookup = o ? manual : auto;
  const known = useQuery({ queryKey: ['org_candidates', lookup], enabled: lookup.length >= 3, queryFn: () => findOrganizations(lookup) });
  const startLookup = () => setLookup(registryLookupTerm(f.name, f.businessId));
  const missing = [...organizationFormErrors(f), ...(o ? [] : contactFormErrors(c, true))];
  const save = async () => {
    setBusy(true); setError(''); setExisting(null);
    try {
      if (o) { await updateOrganization(o.id, o.updated_at, f); if (normalizeBusinessId(f.businessId) && normalizeBusinessId(f.businessId) !== o.business_id) await registryByBusinessId(f.businessId, o.id).catch(() => undefined); toast.success('Asiakkaan tiedot tallennettu.'); onSaved(o.id); }
      else { const r = await createOrganization(f, c, key); await registryByBusinessId(f.businessId, r.organization_id).catch(e => (e as Error).message === 'NOT_FOUND' ? toast.info(`Asiakasta ei ole kaupparekisterissä. ${REGISTRY_MANUAL_NOTE}`) : toast.warning('Virallisia osoitetietoja ei saatu tallennettua. Päivitä ne asiakaskortilta.')); toast.success(r.contact_id ? 'Asiakas ja yhteyshenkilö lisätty.' : 'Asiakas lisätty.'); onSaved(r.organization_id); }
    } catch (e) { setError(registerErrorText(e)); setExisting(existingId(e)); }
    finally { setBusy(false); }
  };
  return <>
    <DialogHeader><DialogTitle>{o ? 'Muokkaa asiakasta' : 'Lisää asiakas'}</DialogTitle><DialogDescription>{o ? 'Asiakkuuden tilanne lasketaan tilauksista, eikä sitä muuteta käsin.' : 'Asiakas perustetaan Y-tunnuksella. Samaa Y-tunnusta ei voi perustaa kahdesti. Asiakkaalle ei lähetetä viestiä.'}</DialogDescription></DialogHeader>
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="org-name">Asiakkaan nimi</Label><Input id="org-name" maxLength={200} disabled={locked} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
        <div className="space-y-1"><Label htmlFor="org-bid">Y-tunnus</Label><Input id="org-bid" placeholder="1234567-8" disabled={locked} value={f.businessId} onChange={e => setF({ ...f, businessId: e.target.value })} /></div>
        <div className="sm:col-span-2"><Choice id="org-owner" label="Asiakkuusvastaava" value={f.ownerId || NONE} onChange={v => setF({ ...f, ownerId: v === NONE ? '' : v })} options={ownerOptions(team, me, f.ownerId || DEFAULT_ACCOUNT_OWNER_ID)} /></div>
      </div>
      <section className="space-y-3 border-t pt-4"><h3 className="text-base font-semibold">Verkkolaskutus</h3><p className="text-sm text-muted-foreground">Anna verkkolaskuosoite ja välittäjätunnus yhdessä. Tiedot siirtyvät, kun asiakas perustetaan Netvisoriin ensimmäisen laskun yhteydessä. Olemassa olevan Netvisor-asiakkaan tietoja ei muuteta automaattisesti.</p><div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="org-einvoice">Verkkolaskuosoite (OVT / IBAN)</Label><Input id="org-einvoice" maxLength={50} value={f.einvoiceAddress} onChange={e => setF({ ...f, einvoiceAddress: e.target.value })} /></div>
        <div className="space-y-1"><Label htmlFor="org-operator">Välittäjätunnus (operaattorin tunnus)</Label><Input id="org-operator" maxLength={50} value={f.einvoiceOperator} onChange={e => setF({ ...f, einvoiceOperator: e.target.value })} /></div>
      </div></section>
      {!locked && <div className="space-y-2">{o ? <Button type="button" variant="outline" size="sm" onClick={startLookup} disabled={!registryLookupTerm(f.name, f.businessId)}><Search className="mr-2 h-4 w-4" />Hae viralliset tiedot (PRH / YTJ)</Button> : !lookup && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Search className="h-3 w-3" />Kirjoita nimi tai Y-tunnus, niin yritys tunnistetaan automaattisesti virallisesta yritysrekisteristä (PRH / YTJ).</p>}
        {lookup && known.isSuccess && <RegistryResults query={lookup} known={known.data.filter(k => k.id !== o?.id)} selected={normalizeBusinessId(f.businessId)} onPick={co => setF({ ...f, name: co.name, businessId: co.businessId })} onPickExisting={k => onOpenExisting(k.id)} />}</div>}
      {locked && <p className="text-sm text-muted-foreground">Asiakkaalla on vahvistettu tilaus tai hyväksytty tarjous, joten nimi ja Y-tunnus on lukittu sopimushistorian säilyttämiseksi. Asiakkuusvastaavan voi vaihtaa.</p>}
      {!o && <section className="space-y-3 border-t pt-4"><h3 className="text-base font-semibold"><Building2 className="mr-2 inline h-4 w-4" />Ensimmäinen yhteyshenkilö (valinnainen)</h3><ContactFields value={c} onChange={setC} prefix="oc" /></section>}
      {missing.length > 0 && <p className="text-xs text-muted-foreground">Puuttuu: {missing.join(', ')}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error} {existing && existing !== o?.id && <Button variant="link" className="h-auto p-0" onClick={() => onOpenExisting(existing)}>Avaa olemassa oleva asiakas</Button>}</p>}
    </div>
    <DialogFooter><Button variant="outline" onClick={onCancel} disabled={busy}>Peruuta</Button><Button onClick={save} disabled={busy || missing.length > 0}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}{o ? 'Tallenna muutokset' : 'Tallenna asiakas'}</Button></DialogFooter>
  </>;
}
