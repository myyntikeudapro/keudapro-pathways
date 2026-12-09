import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, Save } from 'lucide-react';

export function QuickAddTrainer({ onAdded, disabled, label = 'Lisää kouluttaja', saveText = 'Tallenna ja valitse', title = 'Uusi kouluttaja' }: { onAdded: (id: string) => void; disabled?: boolean; label?: string; saveText?: string; title?: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [region, setRegion] = useState('');
  const [kind, setKind] = useState<'sisäinen' | 'ulkoinen'>('ulkoinen');
  const [remote, setRemote] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <>
    <Button type="button" variant="outline" disabled={disabled} onClick={() => { setError(''); setOpen(true); }}><Plus className="mr-2 h-4 w-4" />{label}</Button>
    <Dialog open={open} onOpenChange={next => { if (!busy) setOpen(next); }}>
      <DialogContent className="ws-dialog max-h-[90dvh] overflow-y-auto">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <form className="space-y-3" onSubmit={async e => {
          e.preventDefault(); e.stopPropagation(); if (busy || !name.trim()) return;
          setBusy(true); setError('');
          try {
            const { data, error: failure } = await supabase.from('exp_experts').insert({ name: name.trim(), email: email.trim() || null, phone: phone.trim() || null, region: region.trim(), kind, remote_ok: remote, delivery_modes: remote ? ['lähi', 'etä'] : ['lähi'], user_id: null }).select('id,user_id,name,status').single();
            if (failure || !data) throw failure;
            await qc.invalidateQueries({ queryKey: ['registered_trainers'] });
            onAdded(data.id); setOpen(false); setName(''); setEmail(''); setPhone(''); setRegion('');
          } catch { setError('Kouluttajaa ei voitu tallentaa. Tarkista yhteys ja käyttöoikeutesi ja yritä uudelleen.'); }
          finally { setBusy(false); }
        }}>
          <div><label htmlFor="new-trainer-name" className="text-sm font-medium">Nimi *</label><Input id="new-trainer-name" autoFocus required maxLength={200} value={name} onChange={e => setName(e.target.value)} /></div>
          <div><label htmlFor="new-trainer-email" className="text-sm font-medium">Sähköposti</label><Input id="new-trainer-email" type="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} /></div>
          <div><label htmlFor="new-trainer-phone" className="text-sm font-medium">Puhelin</label><Input id="new-trainer-phone" type="tel" maxLength={50} value={phone} onChange={e => setPhone(e.target.value)} /></div>
          <div><label htmlFor="new-trainer-region" className="text-sm font-medium">Toiminta-alue</label><Input id="new-trainer-region" maxLength={200} value={region} onChange={e => setRegion(e.target.value)} /></div>
          <div><label htmlFor="new-trainer-kind" className="text-sm font-medium">Asiantuntijatyyppi</label><select id="new-trainer-kind" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={kind} onChange={e => setKind(e.target.value as 'sisäinen' | 'ulkoinen')}><option value="ulkoinen">Ulkoinen</option><option value="sisäinen">Sisäinen</option></select></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={remote} onChange={e => setRemote(e.target.checked)} />Etäkoulutus mahdollinen</label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}><Save className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : saveText}</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Peruuta</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}