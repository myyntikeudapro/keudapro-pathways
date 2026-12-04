import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, Pencil } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Choice } from './CrmWorkspace';
import { salesTaskHref } from '@/lib/workspaceNextStep';
import { validName } from '@/lib/copyTools';
import type { Offer } from '@/lib/salesOperations';
import type { Lead } from '@/lib/crm';

const leadLabel = (l: Lead) => [l.organization, l.name].filter(Boolean).join(' · ');

/** Rename an offer or copy it into a new draft offer. A copy never carries approval, dates or an order. */
export function OfferRowActions({ offer, offers, leads, onSaved }: { offer: Offer; offers: Offer[]; leads: Lead[]; onSaved: () => void }) {
  const [mode, setMode] = useState<'rename' | 'copy' | null>(null);
  const [title, setTitle] = useState(offer.title); const [target, setTarget] = useState(offer.lead_id);
  const [busy, setBusy] = useState(false); const [created, setCreated] = useState<{ id: string; lead: string } | null>(null);
  const source = offer.copied_from_offer_id ? offers.find(o => o.id === offer.copied_from_offer_id) : null;
  const rename = async () => {
    const name = validName(title); if (!name) return toast.error('Anna nimi, jossa on 2–200 merkkiä');
    setBusy(true); const { error } = await supabase.from('crm_offers').update({ title: name }).eq('id', offer.id); setBusy(false);
    if (error) return toast.error('Nimen tallennus epäonnistui');
    toast.success('Tarjouksen nimi päivitetty'); setMode(null); onSaved();
  };
  const copy = async () => {
    if (!target) return toast.error('Valitse myyntityö, jolle kopio tehdään');
    setBusy(true); const { data, error } = await supabase.rpc('crm_copy_offer', { p_offer: offer.id, p_lead: target }); setBusy(false);
    if (error || !data) return toast.error('Tarjouksen kopiointi epäonnistui');
    toast.success('Kopio tallennettu luonnoksena – tarkista sisältö, päivät ja hinta'); setCreated({ id: data as string, lead: target }); setMode(null); onSaved();
  };
  return <div className="space-y-2">
    {offer.copied_from_offer_id && <p className="text-xs text-muted-foreground">Kopioitu tarjouksesta{source ? `: ${source.title}` : ''}. Hyväksyntää tai päiviä ei kopioitu.</p>}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="ghost" aria-expanded={mode === 'rename'} onClick={() => { setTitle(offer.title); setMode(mode === 'rename' ? null : 'rename'); }}><Pencil className="mr-1.5 h-4 w-4" />Muokkaa nimeä</Button>
      <Button size="sm" variant="ghost" aria-expanded={mode === 'copy'} onClick={() => setMode(mode === 'copy' ? null : 'copy')}><Copy className="mr-1.5 h-4 w-4" />Kopioi uudeksi tarjoukseksi</Button>
    </div>
    {mode === 'rename' && <div className="flex flex-wrap items-end gap-2 rounded-md border bg-muted/40 p-3">
      <div className="min-w-[14rem] flex-1"><label htmlFor={`offer-name-${offer.id}`} className="text-xs text-muted-foreground">Tarjotun koulutuksen nimi</label><Input id={`offer-name-${offer.id}`} maxLength={200} value={title} onChange={e => setTitle(e.target.value)} /></div>
      <Button size="sm" disabled={busy} onClick={rename}>Tallenna nimi</Button><Button size="sm" variant="ghost" onClick={() => setMode(null)}>Peruuta</Button>
    </div>}
    {mode === 'copy' && <div className="space-y-2 rounded-md border bg-muted/40 p-3">
      <p className="text-sm">Kopioon tulevat nimi, summa, sisältö, rivit, ALV ja ehdot. Asiakkaan hyväksyntää, päivämääriä, laskutuseriä tai tilausta ei kopioida.</p>
      <div className="flex flex-wrap items-end gap-2"><div className="min-w-[14rem] flex-1"><Choice label="Myyntityö, jolle kopio tehdään" value={target} onChange={setTarget} options={leads.map(l => [l.id, `${leadLabel(l)}${l.id === offer.lead_id ? ' (sama asiakas)' : ''}`])} /></div>
        <Button size="sm" disabled={busy} onClick={copy}><Copy className="mr-1.5 h-4 w-4" />Luo kopio luonnoksena</Button><Button size="sm" variant="ghost" onClick={() => setMode(null)}>Peruuta</Button></div>
      <p className="text-xs text-muted-foreground">Uudelle asiakkaalle: lisää ensin myyntityö ”Lisää uusi” -valikosta ja valitse se tästä.</p>
    </div>}
    {created && <Button asChild size="sm" variant="outline"><Link to={salesTaskHref(created.lead, 'offers', created.id)}>Avaa kopioitu tarjous</Link></Button>}
  </div>;
}
