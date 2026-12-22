import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArchiveRestore, CheckCircle2, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { Choice } from './CrmWorkspace';
import { ListExport } from './ListExport';
import { RowActions } from './RowActions';
import { WorkspacePerson } from './WorkspacePerson';
import { blockerRemoveBlock, cleanText, participantRemoval, participantRestoreBlock } from '@/lib/correctionRules';

const db = supabase as any;
type Result = PromiseLike<{ error: { message: string } | null }>;
type Act = { mutate: (fn: () => Result) => void; isPending: boolean };
type Member = { id: string; email: string };
type Blocker = { id: string; delivery_id: string; description: string; owner_id: string | null; resolved_at: string | null };
type Participant = { id: string; name: string; email: string | null; completion_status: string; certificate_status: string; seat_id: string | null; registration_id: string | null; removed_at: string | null };

function Confirm({ open, title, text, action, onConfirm, onClose }: { open: boolean; title: string; text: string; action: string; onConfirm: () => void; onClose: () => void }) {
  return <AlertDialog open={open} onOpenChange={o => { if (!o) onClose(); }}><AlertDialogContent>
    <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{text}</AlertDialogDescription></AlertDialogHeader>
    <AlertDialogFooter><AlertDialogCancel>Peruuta</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={onConfirm}>{action}</AlertDialogAction></AlertDialogFooter>
  </AlertDialogContent></AlertDialog>;
}

/** A recorded actual with its undo; `block` is the reason it cannot be undone here, and the server re-checks. */
export function ActualUndo({ sessionId, title, block = null, badge = true, act }: { sessionId: string; title: string; block?: string | null; badge?: boolean; act: Act }) {
  const [ask, setAsk] = useState(false);
  return <span className="flex flex-wrap items-center justify-end gap-2">{badge && <Badge>Toteuma kirjattu</Badge>}
    <Button size="sm" variant="ghost" disabled={!!block || act.isPending} title={block ?? undefined} aria-label={`Peru toteuma: ${title}`} onClick={() => setAsk(true)}><RotateCcw className="mr-1 h-4 w-4" aria-hidden />Peru toteuma</Button>
    <Confirm open={ask} title="Perutaanko toteuma?" text={`”${title}”: toteumakirjaus poistetaan ja koulutuskerta palaa tilaan ”toteuma kirjaamatta”. Voit sen jälkeen korjata tai poistaa koulutuskerran tai kirjata toteuman uudelleen.`} action="Peru toteuma" onClose={() => setAsk(false)} onConfirm={() => { setAsk(false); act.mutate(() => db.rpc('prod_actual_undo', { p_session: sessionId })); }} />
  </span>;
}

/** Blockers of one training: add, edit text and owner, resolve, reopen, and delete a wrongly entered open blocker. */
export function BlockerList({ deliveryId, ownerId, blockers, team, email, act }: { deliveryId: string; ownerId: string | null; blockers: Blocker[]; team: Member[]; email: (id: string | null) => string; act: Act }) {
  const [text, setText] = useState('');
  const [edit, setEdit] = useState<Blocker | null>(null); const [form, setForm] = useState({ description: '', owner: '' }); const [error, setError] = useState<string | null>(null);
  const [remove, setRemove] = useState<Blocker | null>(null);
  const rows = blockers.filter(b => b.delivery_id === deliveryId);
  const add = (e: FormEvent) => { e.preventDefault(); const description = cleanText(text); if (!description) return; act.mutate(() => db.from('prod_blockers').insert({ delivery_id: deliveryId, description, owner_id: ownerId })); setText(''); };
  const save = () => {
    const description = cleanText(form.description);
    if (description.length < 2 || description.length > 500) return setError('Kirjoita esteen kuvaus (2–500 merkkiä)');
    if (!form.owner) return setError('Valitse vastuuhenkilö');
    const id = edit!.id; act.mutate(() => db.from('prod_blockers').update({ description, owner_id: form.owner }).eq('id', id)); setEdit(null);
  };
  return <div className="space-y-3">
    {rows.length === 0 && <p className="text-sm text-muted-foreground">Ei kirjattuja esteitä. Kirjaa este, jos jokin estää valmistelun tai aloituksen.</p>}
    <ul className="divide-y text-sm">{rows.map(b => <li key={b.id} className="flex items-center gap-2 py-2">
      <span className={`min-w-0 flex-1 break-words ${b.resolved_at ? 'text-muted-foreground line-through' : ''}`}>{b.description} · <WorkspacePerson person={team.find(m => m.id === b.owner_id)} name={email(b.owner_id)} size="xs" /></span>
      {!b.resolved_at && <Button size="sm" variant="ghost" disabled={act.isPending} onClick={() => act.mutate(() => db.from('prod_blockers').update({ resolved_at: new Date().toISOString() }).eq('id', b.id))}>Ratkaistu</Button>}
      <RowActions label={b.description} actions={[
        { key: 'edit', label: 'Muokkaa tekstiä ja vastuuhenkilöä', icon: Pencil, onSelect: () => { setForm({ description: b.description, owner: b.owner_id ?? '' }); setError(null); setEdit(b); } },
        b.resolved_at
          ? { key: 'reopen', label: 'Avaa uudelleen', icon: RotateCcw, onSelect: () => act.mutate(() => db.from('prod_blockers').update({ resolved_at: null }).eq('id', b.id)) }
          : { key: 'resolve', label: 'Merkitse ratkaistuksi', icon: CheckCircle2, onSelect: () => act.mutate(() => db.from('prod_blockers').update({ resolved_at: new Date().toISOString() }).eq('id', b.id)) },
        { key: 'remove', label: 'Poista virheellinen este', icon: Trash2, destructive: true, blocked: blockerRemoveBlock(b), onSelect: () => setRemove(b) },
      ]} />
    </li>)}</ul>
    <form className="flex gap-2" onSubmit={add}><Input aria-label="Estävä tekijä" placeholder="Kuvaa estävä tekijä" maxLength={500} value={text} onChange={e => setText(e.target.value)} required /><Button variant="secondary" disabled={act.isPending}><Plus className="mr-1.5 h-4 w-4" />Lisää este</Button></form>
    <Dialog open={!!edit} onOpenChange={o => { if (!o) setEdit(null); }}><DialogContent className="ws-dialog">
      <DialogHeader><DialogTitle>Muokkaa estettä</DialogTitle><DialogDescription>Korjaa kuvaus tai vaihda vastuuhenkilö. Muutos jää muutoshistoriaan.</DialogDescription></DialogHeader>
      <div className="space-y-3">
        <div className="space-y-1"><Label htmlFor="blocker-text">Esteen kuvaus</Label><Input id="blocker-text" maxLength={500} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></div>
        <Choice label="Vastuuhenkilö" value={form.owner} onChange={v => setForm({ ...form, owner: v })} options={team.map(m => [m.id, m.email])} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <DialogFooter><Button variant="ghost" onClick={() => setEdit(null)}>Peruuta</Button><Button onClick={save} disabled={act.isPending}>Tallenna</Button></DialogFooter>
    </DialogContent></Dialog>
    <Confirm open={!!remove} title="Poistetaanko este?" text={`”${remove?.description ?? ''}” poistetaan kokonaan. Käytä tätä vain virheelliseen kirjaukseen – ratkennut este merkitään ratkaistuksi.`} action="Poista este"
      onClose={() => setRemove(null)} onConfirm={() => { const id = remove!.id; act.mutate(() => db.rpc('prod_blocker_remove', { p_blocker: id })); setRemove(null); }} />
  </div>;
}

/** Participants of one training: add, correct name and email, remove from the list (deleted only when nothing was recorded) and restore. */
export function ParticipantList({ deliveryId, participants, act, completion, certificate }: { deliveryId: string; participants: Participant[]; act: Act; completion: [string, string][]; certificate: [string, string][] }) {
  const { toast } = useToast();
  const [name, setName] = useState(''); const [showRemoved, setShowRemoved] = useState(false);
  const [edit, setEdit] = useState<Participant | null>(null); const [form, setForm] = useState({ name: '', email: '' }); const [error, setError] = useState<string | null>(null);
  const [remove, setRemove] = useState<Participant | null>(null);
  const ids = participants.map(p => p.id);
  const attended = useQuery({ queryKey: ['attendance', 'participants', deliveryId, ids.join(',')], enabled: ids.length > 0, queryFn: async () => {
    const { data, error } = await db.from('prod_attendance').select('participant_id').in('participant_id', ids);
    if (error) throw error; return new Set<string>((data as { participant_id: string }[]).map(r => r.participant_id));
  } });
  // Unknown attendance is treated as recorded: the menu must never promise a full delete it cannot confirm.
  const kind = (p: Participant) => participantRemoval(p, attended.data ? attended.data.has(p.id) : true);
  const active = participants.filter(p => !p.removed_at); const removed = participants.filter(p => p.removed_at);
  const add = (e: FormEvent) => { e.preventDefault(); const n = cleanText(name); if (!n) return; act.mutate(() => db.from('prod_participants').insert({ delivery_id: deliveryId, name: n })); setName(''); };
  const save = () => {
    const n = cleanText(form.name); const mail = form.email.trim();
    if (n.length < 2 || n.length > 200) return setError('Kirjoita osallistujan nimi (2–200 merkkiä)');
    if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return setError('Tarkista sähköpostiosoite');
    const id = edit!.id; act.mutate(() => db.from('prod_participants').update({ name: n, email: mail || null }).eq('id', id)); setEdit(null);
  };
  const doRemove = () => {
    const p = remove!; setRemove(null);
    act.mutate(async () => {
      const r = await db.rpc('prod_participant_remove', { p_participant: p.id });
      if (!r.error) toast({ title: r.data === 'deleted' ? 'Osallistuja poistettu' : 'Osallistuja poistettu listalta', description: r.data === 'deleted' ? undefined : 'Kirjaukset säilyvät. Voit palauttaa hänet listan alta.' });
      return r;
    });
  };
  return <div className="space-y-3">
    {active.length > 0 && <div className="flex justify-end"><ListExport title="Osallistujat" headers={['Nimi', 'Sähköposti', 'Suoritus', 'Todistus']} criteria={`Aktiiviset osallistujat: ${active.length} henkilöä.`} rows={() => active.map(p => [p.name, p.email ?? '', completion.find(c => c[0] === p.completion_status)?.[1] ?? p.completion_status, certificate.find(c => c[0] === p.certificate_status)?.[1] ?? p.certificate_status])} /></div>}
    {active.length === 0 && <p className="text-sm text-muted-foreground">Ei osallistujia. Lisää ensimmäinen osallistuja alta.</p>}
    <ul className="divide-y text-sm">{active.map(p => <li key={p.id} className="grid items-end gap-2 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_2rem]">
      <span className="min-w-0"><WorkspacePerson name={p.name} />{p.email && <span className="block break-all text-xs text-muted-foreground">{p.email}</span>}</span>
      <Choice label="Suoritus" value={p.completion_status} onChange={v => act.mutate(() => db.from('prod_participants').update({ completion_status: v }).eq('id', p.id))} options={completion} />
      <Choice label="Todistus" value={p.certificate_status} onChange={v => act.mutate(() => db.from('prod_participants').update({ certificate_status: v }).eq('id', p.id))} options={certificate} />
      <RowActions label={p.name} actions={[
        { key: 'edit', label: 'Muokkaa nimeä ja sähköpostia', icon: Pencil, onSelect: () => { setForm({ name: p.name, email: p.email ?? '' }); setError(null); setEdit(p); } },
        { key: 'remove', label: kind(p) === 'delete' ? 'Poista väärin lisätty' : 'Poista listalta', icon: Trash2, destructive: true, onSelect: () => setRemove(p) },
      ]} />
    </li>)}</ul>
    <form className="flex gap-2" onSubmit={add}><Input aria-label="Osallistujan nimi" placeholder="Osallistujan nimi" maxLength={200} value={name} onChange={e => setName(e.target.value)} required /><Button variant="secondary" disabled={act.isPending}><Plus className="mr-1.5 h-4 w-4" />Lisää osallistuja</Button></form>
    {removed.length > 0 && <div className="space-y-2">
      <Button size="sm" variant="ghost" aria-expanded={showRemoved} onClick={() => setShowRemoved(!showRemoved)}>{showRemoved ? 'Piilota' : 'Näytä'} listalta poistetut ({removed.length})</Button>
      {showRemoved && <ul className="divide-y rounded-md border bg-muted/30 px-3 text-sm">{removed.map(p => { const blocked = participantRestoreBlock(p); return <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <span className="min-w-0 break-words text-muted-foreground">{p.name}{blocked && <span className="block text-xs">{blocked}</span>}</span>
        {!blocked && <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate(() => db.rpc('prod_participant_restore', { p_participant: p.id }))}><ArchiveRestore className="mr-1.5 h-4 w-4" />Palauta listalle</Button>}
      </li>; })}</ul>}
    </div>}
    <Dialog open={!!edit} onOpenChange={o => { if (!o) setEdit(null); }}><DialogContent className="ws-dialog">
      <DialogHeader><DialogTitle>Muokkaa osallistujaa</DialogTitle><DialogDescription>Korjaa nimi tai sähköposti. Kirjaukset pysyvät samalla osallistujalla.</DialogDescription></DialogHeader>
      <div className="space-y-3">
        <div className="space-y-1"><Label htmlFor="participant-name">Nimi</Label><Input id="participant-name" maxLength={200} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
        <div className="space-y-1"><Label htmlFor="participant-email">Sähköposti (vapaaehtoinen)</Label><Input id="participant-email" type="email" maxLength={254} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
      <DialogFooter><Button variant="ghost" onClick={() => setEdit(null)}>Peruuta</Button><Button onClick={save} disabled={act.isPending}>Tallenna</Button></DialogFooter>
    </DialogContent></Dialog>
    <Confirm open={!!remove} title={remove && kind(remove) === 'delete' ? 'Poistetaanko osallistuja?' : 'Poistetaanko osallistuja listalta?'}
      text={remove && kind(remove) === 'delete' ? `${remove.name} poistetaan kokonaan, koska hänelle ei ole kirjattu läsnäoloa, suoritusta tai todistusta.` : `${remove?.name ?? ''} poistuu listalta. Läsnäolo-, suoritus- ja todistuskirjaukset säilyvät, ja hänet voi palauttaa listan alta.`}
      action={remove && kind(remove) === 'delete' ? 'Poista osallistuja' : 'Poista listalta'} onClose={() => setRemove(null)} onConfirm={doRemove} />
  </div>;
}
