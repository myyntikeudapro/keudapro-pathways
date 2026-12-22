import { useState } from 'react';
import { Loader2, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Choice } from './CrmWorkspace';
import { CONTACT_ROLES } from '@/lib/contactRegister';
import { EMPTY_CONTACT, contactFormErrors, createContact, existingId, registerErrorText, type ContactForm } from '@/lib/customerActions';

/** Shared contact fields; roles are organisation-scoped and never a marketing consent. */
export function ContactFields({ value: c, onChange, prefix, requireEmail = false }: { value: ContactForm; onChange: (c: ContactForm) => void; prefix: string; requireEmail?: boolean }) {
  const set = (k: keyof ContactForm, v: unknown) => onChange({ ...c, [k]: v });
  return <div className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label htmlFor={`${prefix}-name`}>Nimi</Label><Input id={`${prefix}-name`} maxLength={160} value={c.name} onChange={e => set('name', e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor={`${prefix}-email`}>Sähköposti{requireEmail ? '' : ' (valinnainen)'}</Label><Input id={`${prefix}-email`} type="email" maxLength={254} value={c.email} onChange={e => set('email', e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor={`${prefix}-phone`}>Puhelin</Label><Input id={`${prefix}-phone`} maxLength={40} value={c.phone} onChange={e => set('phone', e.target.value)} /></div>
      <div className="space-y-1"><Label htmlFor={`${prefix}-title`}>Tehtävänimike</Label><Input id={`${prefix}-title`} maxLength={160} value={c.job_title} onChange={e => set('job_title', e.target.value)} /></div>
    </div>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">Asiakkuusroolit</legend><div className="grid gap-2 sm:grid-cols-2">{Object.entries(CONTACT_ROLES).map(([k, n]) => <label key={k} className="flex items-center gap-2 text-sm"><Checkbox checked={c.roles.includes(k)} onCheckedChange={v => set('roles', v === true ? [...c.roles, k] : c.roles.filter(x => x !== k))} />{n}</label>)}</div></fieldset>
    <label className="flex items-center gap-2 text-sm font-medium"><Checkbox checked={c.is_key_person} onCheckedChange={v => set('is_key_person', v === true)} />Avainhenkilö tässä organisaatiossa</label>
  </div>;
}

export function ContactCreateDialog({ open, onOpenChange, organizations, organizationId, onCreated, onOpenExisting }: { open: boolean; onOpenChange: (o: boolean) => void; organizations: { id: string; name: string }[]; organizationId?: string; onCreated: (contactId: string) => void; onOpenExisting: (contactId: string) => void }) {
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="ws-dialog ws-area-sales max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
      {open && <ContactCreateForm organizations={organizations} organizationId={organizationId} onCreated={onCreated} onOpenExisting={onOpenExisting} onCancel={() => onOpenChange(false)} />}
    </DialogContent>
  </Dialog>;
}

function ContactCreateForm({ organizations, organizationId, onCreated, onOpenExisting, onCancel }: { organizations: { id: string; name: string }[]; organizationId?: string; onCreated: (id: string) => void; onOpenExisting: (id: string) => void; onCancel: () => void }) {
  const [key] = useState(() => crypto.randomUUID());
  const [org, setOrg] = useState(organizationId ?? '');
  const [c, setC] = useState<ContactForm>(EMPTY_CONTACT);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [existing, setExisting] = useState<string | null>(null);
  const missing = [...(org ? [] : ['asiakas']), ...contactFormErrors(c)];
  const fixed = organizations.find(o => o.id === organizationId);
  const save = async () => {
    setBusy(true); setError(''); setExisting(null);
    try { const r = await createContact(org, c, key); toast.success('Yhteyshenkilö lisätty. Markkinointikäytön peruste on tarkistamatta.'); onCreated(r.contact_id); }
    catch (e) { setError(registerErrorText(e)); setExisting(existingId(e)); }
    finally { setBusy(false); }
  };
  return <>
    <DialogHeader><DialogTitle>Lisää yhteyshenkilö</DialogTitle><DialogDescription>Henkilö lisätään asiakkaan yhteyshenkilöksi. Lisäys ei tee hänestä uutiskirjeen tilaajaa eikä vahvista tietoja tarkistetuiksi.</DialogDescription></DialogHeader>
    <div className="space-y-4">
      {fixed ? <p className="text-sm">Asiakas: <strong>{fixed.name}</strong></p> : <Choice label="Asiakas" value={org} onChange={setOrg} options={[...organizations].sort((a, b) => a.name.localeCompare(b.name, 'fi')).map(o => [o.id, o.name] as [string, string])} />}
      <ContactFields value={c} onChange={setC} prefix="cc" />
      {c.name.trim() && !c.email.trim() && <p className="text-xs text-muted-foreground">Ilman sähköpostia henkilöä ei voi valita tarjouksen tai tilauksen yhteyshenkilöksi. Osoitteen voi lisätä myöhemmin henkilökortilla.</p>}
      {missing.length > 0 && <p className="text-xs text-muted-foreground">Puuttuu: {missing.join(', ')}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error} {existing && <Button variant="link" className="h-auto p-0" onClick={() => onOpenExisting(existing)}>Avaa olemassa oleva henkilö</Button>}</p>}
    </div>
    <DialogFooter><Button variant="outline" onClick={onCancel} disabled={busy}>Peruuta</Button><Button onClick={save} disabled={busy || missing.length > 0}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserPlus className="mr-2 h-4 w-4" />}Tallenna yhteyshenkilö</Button></DialogFooter>
  </>;
}
