import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Copy, Pencil } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Choice } from './CrmWorkspace';
import { copySessionPlan, programmeSources, trainingNameFromOffer, validName, type SessionCopy as Plan } from '@/lib/copyTools';
import { helsinkiLocal } from '@/lib/helsinkiTime';
import type { Delivery, Session } from '@/lib/productionCenter';

const db = supabase as any;
const when = (iso: string) => { const l = helsinkiLocal(iso); return `${Number(l.slice(8, 10))}.${Number(l.slice(5, 7))}.${l.slice(0, 4)} klo ${l.slice(11).replace(':', '.')}`; };

/** Training name on the card: editable, with the offer's name as a suggestion the user may take. */
export function TrainingNameEdit({ delivery, pending, onSave }: { delivery: Delivery; pending: boolean; onSave: (title: string) => void }) {
  const [open, setOpen] = useState(false); const [name, setName] = useState(delivery.title); const [error, setError] = useState('');
  const suggestion = useQuery({ queryKey: ['training_name_suggestion', delivery.order_id], enabled: open && !!delivery.order_id, queryFn: async () => {
    const o = await db.from('crm_orders').select('organization_id,offer_version_id').eq('id', delivery.order_id).maybeSingle(); if (o.error || !o.data) return null;
    const [org, v] = await Promise.all([db.from('crm_organizations').select('name').eq('id', o.data.organization_id).maybeSingle(), db.from('crm_offer_versions').select('offer_id').eq('id', o.data.offer_version_id).maybeSingle()]);
    if (!v.data) return null;
    const f = await db.from('crm_offers').select('title').eq('id', v.data.offer_id).maybeSingle();
    return trainingNameFromOffer(org.data?.name, f.data?.title);
  } });
  if (!open) return <Button size="sm" variant="ghost" className="shrink-0" onClick={() => { setName(delivery.title); setError(''); setOpen(true); }}><Pencil className="mr-1.5 h-4 w-4" />Muokkaa nimeä</Button>;
  const save = () => { const n = validName(name); if (!n) return setError('Anna nimi, jossa on 2–200 merkkiä.'); if (n !== delivery.title) onSave(n); setOpen(false); };
  return <form className="w-full space-y-2 rounded-md border bg-muted/40 p-3" onSubmit={e => { e.preventDefault(); save(); }}>
    <label htmlFor="training-name" className="text-xs text-muted-foreground">Koulutuksen nimi (näkyy tuotannon listoissa, suppilossa ja asiakaskortilla)</label>
    <div className="flex flex-wrap gap-2"><Input id="training-name" className="min-w-[14rem] flex-1" maxLength={200} value={name} onChange={e => { setName(e.target.value); setError(''); }} autoFocus />
      <Button size="sm" disabled={pending}>Tallenna nimi</Button><Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Peruuta</Button></div>
    {suggestion.data && suggestion.data !== name && <Button type="button" size="sm" variant="link" className="h-auto whitespace-normal p-0 text-left" onClick={() => setName(suggestion.data!)}>Käytä tarjouksen nimeä: {suggestion.data}</Button>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </form>;
}

/** Adds the session frame of an earlier training on a start date the user picks. No trainers, participants or actuals are copied. */
export function SessionCopy({ deliveryId, deliveries, sessions, pending, onAdd }: { deliveryId: string; deliveries: Delivery[]; sessions: Session[]; pending: boolean; onAdd: (plan: Plan[]) => Promise<void> | void }) {
  const [source, setSource] = useState(''); const [start, setStart] = useState(''); const [error, setError] = useState('');
  const sources = deliveries.filter(d => d.id !== deliveryId && sessions.some(s => s.delivery_id === d.id));
  const picked = sessions.filter(s => s.delivery_id === source);
  let plan: Plan[] = []; let planError = '';
  if (source && start) { try { plan = copySessionPlan(picked, start); } catch { planError = 'Aika ei kelpaa (esimerkiksi kellojen siirtymisen takia). Valitse toinen alkamisaika.'; } }
  return <details className="rounded-md border p-3 text-sm"><summary className="cursor-pointer font-medium"><Copy className="mr-1.5 inline h-4 w-4" />Kopioi koulutuskerrat aiemmasta toteutuksesta</summary>
    {sources.length === 0 ? <p className="pt-3 text-muted-foreground">Ei muita toteutuksia, joissa on koulutuskertoja. Kopiointi tulee käyttöön, kun työtilassa on aiempi toteutus.</p> : <div className="space-y-3 pt-3">
      <p className="text-muted-foreground">Kopioituvat koulutuskertojen nimet, kestot, välit ja paikka. Kouluttajavarauksia, osallistujia tai toteumia ei kopioida.</p>
      <div className="grid gap-2 sm:grid-cols-2"><Choice label="Aiempi toteutus" value={source} onChange={v => { setSource(v); setError(''); }} options={sources.map(d => [d.id, `${d.title} (${sessions.filter(s => s.delivery_id === d.id).length} koulutuskertaa)`])} />
        <div><label htmlFor="copy-first-start" className="text-xs text-muted-foreground">Ensimmäinen koulutuskerta alkaa</label><Input id="copy-first-start" type="datetime-local" value={start} onChange={e => { setStart(e.target.value); setError(''); }} /></div></div>
      {plan.length > 0 && <ul className="divide-y rounded-md border bg-background">{plan.map((p, i) => <li key={i} className="flex flex-wrap justify-between gap-2 p-2"><span className="font-medium">{p.title}</span><span className="tabular-nums text-muted-foreground">{when(p.starts_at)} – {when(p.ends_at).split(' klo ')[1]}</span></li>)}</ul>}
      {(planError || error) && <p role="alert" className="text-destructive">{planError || error}</p>}
      <Button size="sm" disabled={pending} onClick={async () => { if (!source) return setError('Valitse aiempi toteutus.'); if (!start) return setError('Anna ensimmäisen session alkamisaika.'); if (!plan.length) return; await onAdd(plan); setSource(''); setStart(''); }}>{plan.length ? `Lisää ${plan.length} koulutuskertaa` : 'Lisää koulutuskerrat'}</Button>
    </div>}
  </details>;
}

/** Fills the programme form from an earlier training's programme. Only text moves; the user saves and approves as usual. */
export function ProgrammeCopy({ caseId, hasText, onCopy }: { caseId: string; hasText: boolean; onCopy: (text: string, promises: string | null) => void }) {
  const [open, setOpen] = useState(false); const [source, setSource] = useState(''); const [withPromises, setWithPromises] = useState(false);
  const q = useQuery({ queryKey: ['programme_copy_sources'], enabled: open, queryFn: async () => {
    const { data, error } = await db.from('prod_programme_versions').select('id,case_lead_id,revision,programme,promises').order('revision', { ascending: false }).limit(500);
    if (error) throw error; return data as { id: string; case_lead_id: string; revision: number; programme: { text?: string; customer?: string; startsAt?: string } | null; promises: string | null }[];
  } });
  const sources = programmeSources(q.data ?? [], caseId); const picked = sources.find(s => s.id === source);
  return <details className="rounded-md border p-3 text-sm" onToggle={e => setOpen((e.target as HTMLDetailsElement).open)}><summary className="cursor-pointer font-medium"><Copy className="mr-1.5 inline h-4 w-4" />Kopioi ohjelma aiemmasta koulutuksesta</summary>
    <div className="space-y-3 pt-3">
      {q.isLoading ? <p className="text-muted-foreground">Haetaan aiempia ohjelmia…</p> : q.isError ? <p role="alert" className="text-destructive">Aiempia ohjelmia ei voitu hakea.</p> : sources.length === 0 ? <p className="text-muted-foreground">Muilla asiakkailla ei ole vielä tallennettuja ohjelmia.</p> : <>
        <p className="text-muted-foreground">Ohjelmateksti kopioidaan lomakkeelle muokattavaksi. Hyväksyntää, ajankohtaa, kouluttajaa tai kapasiteettia ei kopioida, eikä mitään tallenneta ennen kuin painat Tallenna.</p>
        <Choice label="Aiempi ohjelma" value={source} onChange={setSource} options={sources.map(s => [s.id, `${s.programme?.customer ?? 'Asiakas'}${s.programme?.startsAt ? ` · ${when(s.programme.startsAt).split(' klo ')[0]}` : ''}`])} />
        {picked && <p className="max-h-32 overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-2 text-xs">{picked.programme?.text}</p>}
        {picked?.promises?.trim() && <label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={withPromises} onChange={e => setWithPromises(e.target.checked)} /><span>Kopioi myös ”Asiakkaalle luvattu” (tarkista, että lupaukset koskevat tätä asiakasta)</span></label>}
        <Button type="button" size="sm" variant="outline" disabled={!picked} onClick={() => { if (picked) onCopy(picked.programme?.text ?? '', withPromises ? picked.promises ?? '' : null); }}>{hasText ? 'Korvaa ohjelmateksti kopiolla' : 'Kopioi ohjelmateksti lomakkeelle'}</Button>
      </>}
    </div>
  </details>;
}
