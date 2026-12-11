import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RowActions } from './RowActions';
import { correctionError, salesWorkDeleteBlock } from '@/lib/correctionRules';
import type { Lead } from '@/lib/crm';

/** Three-dot menu of the sales card: correct the typed-in customer details or delete a sales work added by mistake. */
export function SalesWorkActions({ lead, offerCount, onChanged, onDeleted }: { lead: Lead; offerCount: number; onChanged: () => void; onDeleted: () => void }) {
  const l = lead as Lead & { source?: string | null; company_programme_id?: string | null; phone?: string | null };
  const contactIsOrg = !!l.organization && l.name === l.organization;
  const initial = { organization: l.organization ?? '', name: contactIsOrg ? '' : l.name ?? '', email: l.email ?? '', phone: l.phone ?? '' };
  const [mode, setMode] = useState<'edit' | 'remove' | null>(null);
  const [f, setF] = useState(initial); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const orgLinked = !!l.organization_id; const contactLinked = !!l.contact_id;
  const fail = (message: string) => correctionError(message) ?? 'Toiminto epäonnistui. Päivitä näkymä ja yritä uudelleen.';
  const save = async () => {
    setBusy(true); setError('');
    const { error: e } = await (supabase as any).rpc('crm_sales_work_update_basics', { p_lead: l.id, p_organization: f.organization, p_contact_name: f.name, p_email: f.email, p_phone: f.phone });
    setBusy(false);
    if (e) return setError(fail(e.message));
    toast.success('Myyntityön tiedot korjattu'); setMode(null); onChanged();
  };
  const remove = async () => {
    setBusy(true);
    const { error: e } = await (supabase as any).rpc('crm_sales_work_delete', { p_lead: l.id });
    setBusy(false); setMode(null);
    if (e) return toast.error(fail(e.message));
    toast.success('Myyntityö poistettu'); onDeleted();
  };
  return <>
    <RowActions label="myyntityö" actions={[
      { key: 'edit', label: 'Muokkaa asiakkaan tietoja', icon: Pencil, blocked: l.mt_personal ? 'Henkilökohtaista muutosturvatapausta ei muokata tästä.' : orgLinked && contactLinked ? 'Asiakas ja yhteyshenkilö on valittu asiakasrekisteristä. Muuta tietoja asiakaskortilla.' : null, onSelect: () => { setF(initial); setError(''); setMode('edit'); } },
      { key: 'remove', label: 'Poista myyntityö', icon: Trash2, destructive: true, blocked: salesWorkDeleteBlock(l, offerCount), onSelect: () => setMode('remove') },
    ]} />
    <Dialog open={mode === 'edit'} onOpenChange={o => { if (!o) setMode(null); }}>
      <DialogContent className="ws-dialog ws-area-sales sm:max-w-lg">
        <DialogHeader><DialogTitle>Muokkaa asiakkaan tietoja</DialogTitle><DialogDescription>Korjaa myyntityölle kirjoitetut tiedot. Asiakasrekisteristä valitut tiedot muutetaan asiakaskortilla.</DialogDescription></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="swe-org">Asiakas tai yritys</Label><Input id="swe-org" maxLength={200} disabled={orgLinked} value={f.organization} onChange={e => setF({ ...f, organization: e.target.value })} /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="swe-name">Yhteyshenkilö</Label><Input id="swe-name" maxLength={200} disabled={contactLinked} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="swe-email">Sähköposti</Label><Input id="swe-email" type="email" maxLength={254} disabled={contactLinked} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></div>
          <div className="space-y-1"><Label htmlFor="swe-phone">Puhelin</Label><Input id="swe-phone" maxLength={50} value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setMode(null)}>Peruuta</Button><Button disabled={busy} onClick={save}>{busy ? 'Tallennetaan…' : 'Tallenna tiedot'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <AlertDialog open={mode === 'remove'} onOpenChange={o => { if (!o) setMode(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader><AlertDialogTitle>Poistetaanko myyntityö?</AlertDialogTitle><AlertDialogDescription>{l.organization || l.name} poistetaan pysyvästi tehtävineen. Poistoa ei voi perua. Asiakasrekisterin asiakas ei poistu.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={busy}>Peruuta</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); remove(); }}>Poista myyntityö</AlertDialogAction></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>;
}
