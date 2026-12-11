import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Ban, Copy, FileSignature, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { RowActions } from './RowActions';
import { correctionError, offerDeleteBlock, offerWithdrawBlock } from '@/lib/correctionRules';
import { Choice } from './CrmWorkspace';
import { salesTaskHref } from '@/lib/workspaceNextStep';
import { validName } from '@/lib/copyTools';
import type { Offer } from '@/lib/salesOperations';
import { frameworkError, frameworkHref } from '@/lib/frameworks';
import type { Lead } from '@/lib/crm';

const leadLabel = (l: Lead) => [l.organization, l.name].filter(Boolean).join(' · ');

/** Offer title with its three-dot menu: rename, copy into a new draft, withdraw (kept as history) or delete a draft. A copy never carries approval, dates or an order. */
export function OfferRowActions({ offer, offers, leads, onSaved }: { offer: Offer; offers: Offer[]; leads: Lead[]; onSaved: () => void }) {
  const [mode, setMode] = useState<'rename' | 'copy' | 'withdraw' | 'remove' | null>(null);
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
  const run = async (fn: string, args: Record<string, unknown>, done: string) => {
    setBusy(true); const { error } = await (supabase as any).rpc(fn, args); setBusy(false); setMode(null);
    if (error) return toast.error(correctionError(error.message) ?? 'Toiminto epäonnistui. Päivitä näkymä ja yritä uudelleen.');
    toast.success(done); onSaved();
  };
  const [framework, setFramework] = useState<string | null>(null);
  // An approved offer becomes the starting point of a framework agreement: a draft with its prices and terms, nothing approved or ordered.
  const toFramework = async () => {
    setBusy(true);
    const { data: version } = await (supabase as any).from('crm_offer_versions').select('id').eq('offer_id', offer.id).not('approved_at', 'is', null).order('version_no', { ascending: false }).limit(1).maybeSingle();
    if (!version) { setBusy(false); return toast.error(frameworkError('FRAMEWORK_OFFER_NOT_APPROVED')); }
    const { data, error } = await (supabase as any).rpc('crm_framework_from_offer', { p_version: version.id }); setBusy(false);
    if (error || !data) return toast.error(frameworkError(error?.message));
    toast.success('Puitesopimuksen luonnos on valmis – tarkista voimassaolo, hinnasto ja ehdot'); setFramework(data as string); onSaved();
  };
  const withdrawn = offer.status === 'withdrawn';
  return <div className="space-y-2">
    <div className="flex items-start justify-between gap-2">
      <h3 className="min-w-0 break-words font-semibold">{offer.title}{withdrawn && <Badge variant="outline" className="ml-2 align-middle">Peruttu</Badge>}</h3>
      <RowActions label={offer.title} actions={[
        { key: 'rename', label: 'Muokkaa nimeä', icon: Pencil, onSelect: () => { setTitle(offer.title); setMode('rename'); } },
        { key: 'copy', label: 'Kopioi uudeksi tarjoukseksi', icon: Copy, onSelect: () => setMode('copy') },
        { key: 'framework', label: 'Tee tästä puitesopimus', icon: FileSignature, blocked: offer.status === 'accepted' ? null : 'Vain asiakkaan hyväksymästä tarjouksesta', onSelect: () => void toFramework() },
        withdrawn
          ? { key: 'restore', label: 'Palauta luonnokseksi', icon: RotateCcw, onSelect: () => run('crm_offer_withdraw', { p_offer: offer.id, p_restore: true }, 'Tarjous palautettu luonnokseksi') }
          : { key: 'withdraw', label: 'Peru tarjous', icon: Ban, blocked: offerWithdrawBlock(offer), onSelect: () => setMode('withdraw') },
        { key: 'remove', label: 'Poista luonnos', icon: Trash2, destructive: true, blocked: offerDeleteBlock(offer), onSelect: () => setMode('remove') },
      ]} />
    </div>
    {offer.copied_from_offer_id && <p className="text-xs text-muted-foreground">Kopioitu tarjouksesta{source ? `: ${source.title}` : ''}. Hyväksyntää tai päiviä ei kopioitu.</p>}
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
    <AlertDialog open={mode === 'withdraw' || mode === 'remove'} onOpenChange={o => { if (!o) setMode(null); }}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{mode === 'remove' ? 'Poistetaanko tarjousluonnos?' : 'Perutaanko tarjous?'}</AlertDialogTitle>
        <AlertDialogDescription>{mode === 'remove' ? `”${offer.title}” ja sen luonnosversiot poistetaan kokonaan. Tuodut lähdeaineistot jäävät myyntityölle.` : `”${offer.title}” merkitään perutuksi. Se jää näkyviin historiaan, poistuu ennusteesta ja sen voi palauttaa luonnokseksi.`}</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>Peruuta</AlertDialogCancel><AlertDialogAction disabled={busy} className={mode === 'remove' ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90' : ''}
        onClick={() => mode === 'remove' ? run('crm_offer_delete_draft', { p_offer: offer.id }, 'Tarjousluonnos poistettu') : run('crm_offer_withdraw', { p_offer: offer.id }, 'Tarjous peruttu')}>{mode === 'remove' ? 'Poista luonnos' : 'Peru tarjous'}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
    {framework && <Button asChild size="sm" variant="outline"><Link to={frameworkHref(framework)}>Avaa puitesopimus</Link></Button>}
    {created && <Button asChild size="sm" variant="outline"><Link to={salesTaskHref(created.lead, 'offers', created.id)}>Avaa kopioitu tarjous</Link></Button>}
  </div>;
}
