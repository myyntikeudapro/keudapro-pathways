import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Plus, Save, X } from 'lucide-react';
import { expertIndustriesQuery } from '@/lib/trainerRegistry';
import { groupIndustries, industryGroupMap } from '@/lib/expertNetwork';

export function QuickAddTrainer({ onAdded, disabled, label = 'Lisää kouluttaja', saveText = 'Tallenna ja valitse', title = 'Uusi kouluttaja' }: { onAdded: (id: string) => void; disabled?: boolean; label?: string; saveText?: string; title?: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const industries = useQuery({ ...expertIndustriesQuery, enabled: open });
  const free = (industries.data ?? []).map(i => i.name).filter(n => !tags.includes(n));
  const grouped = groupIndustries(free, industryGroupMap(industries.data ?? []));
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
            const { data, error: failure } = await supabase.from('exp_experts').insert({ name: name.trim(), email: email.trim() || null, phone: phone.trim() || null, region: '', industry_tags: tags, kind, remote_ok: remote, delivery_modes: remote ? ['lähi', 'etä'] : ['lähi'], user_id: null }).select('id,user_id,name,status').single();
            if (failure || !data) throw failure;
            await qc.invalidateQueries({ queryKey: ['registered_trainers'] });
            onAdded(data.id); setOpen(false); setName(''); setEmail(''); setPhone(''); setTags([]);
          } catch { setError('Kouluttajaa ei voitu tallentaa. Tarkista yhteys ja käyttöoikeutesi ja yritä uudelleen.'); }
          finally { setBusy(false); }
        }}>
          <div><label htmlFor="new-trainer-name" className="text-sm font-medium">Nimi *</label><Input id="new-trainer-name" autoFocus required maxLength={200} value={name} onChange={e => setName(e.target.value)} /></div>
          <div><label htmlFor="new-trainer-email" className="text-sm font-medium">Sähköposti</label><Input id="new-trainer-email" type="email" maxLength={254} value={email} onChange={e => setEmail(e.target.value)} /></div>
          <div><label htmlFor="new-trainer-phone" className="text-sm font-medium">Puhelin</label><Input id="new-trainer-phone" type="tel" maxLength={50} value={phone} onChange={e => setPhone(e.target.value)} /></div>
          <div><label htmlFor="new-trainer-industry" className="text-sm font-medium">Toimiala</label>
            <select id="new-trainer-industry" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value="" disabled={!free.length} onChange={e => { if (e.target.value) setTags([...tags, e.target.value]); }}>
              <option value="">{industries.isPending ? 'Toimialoja haetaan…' : industries.isError ? 'Toimialoja ei saatu haettua' : free.length ? (tags.length ? 'Lisää toinen toimiala…' : 'Valitse toimiala…') : 'Kaikki toimialat valittu'}</option>
              {grouped.map(g => <optgroup key={g.group} label={g.group}>{g.names.map(n => <option key={n} value={n}>{n}</option>)}</optgroup>)}
            </select>
            {tags.length > 0 && <ul className="mt-2 flex flex-wrap gap-2">{tags.map(n => <li key={n} className="flex items-center gap-1 rounded-full border bg-muted px-3 py-1 text-sm">{n}<button type="button" aria-label={`Poista toimiala ${n}`} className="rounded-full p-0.5 hover:bg-background" onClick={() => setTags(tags.filter(t => t !== n))}><X className="h-3.5 w-3.5" /></button></li>)}</ul>}
            <p className="mt-1 text-xs text-muted-foreground">Ei pakollinen. Voit valita useita.</p></div>
          <div><label htmlFor="new-trainer-kind" className="text-sm font-medium">Asiantuntijatyyppi</label><select id="new-trainer-kind" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={kind} onChange={e => setKind(e.target.value as 'sisäinen' | 'ulkoinen')}><option value="ulkoinen">Ulkoinen</option><option value="sisäinen">Sisäinen</option></select></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={remote} onChange={e => setRemote(e.target.checked)} />Etäkoulutus mahdollinen</label>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}><Save className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : saveText}</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Peruuta</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}