import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { RowActions } from './RowActions';
import { helsinkiIso, helsinkiLocal } from '@/lib/helsinkiTime';
import { cleanTitle, salesTaskGate } from '@/lib/taskTools';
import type { Task } from '@/lib/crm';

/** Three-dot menu of a sales task: edit name, owner and due time, or delete an open task. */
export function SalesTaskMenu({ task, team, onSaved }: { task: Task; team: { id: string; email: string }[]; onSaved: () => void }) {
  const [mode, setMode] = useState<'edit' | 'remove' | null>(null);
  const [title, setTitle] = useState(task.title); const [owner, setOwner] = useState(task.owner_id); const [due, setDue] = useState(helsinkiLocal(task.due_at));
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const gate = salesTaskGate(task);
  const openEdit = () => { setTitle(task.title); setOwner(task.owner_id); setDue(helsinkiLocal(task.due_at)); setError(null); setMode('edit'); };
  const save = async () => {
    const name = cleanTitle(title);
    if (name.length < 2 || name.length > 200) return setError('Kirjoita tehtävän nimi (2–200 merkkiä)');
    if (!owner) return setError('Valitse vastuuhenkilö');
    let iso: string;
    try { iso = helsinkiIso(due); } catch { return setError('Tarkista määräaika'); }
    setBusy(true); const { data, error: e } = await supabase.from('crm_tasks').update({ title: name, owner_id: owner, due_at: iso }).eq('id', task.id).select('id'); setBusy(false);
    if (e || !data?.length) return setError('Tehtävän tallennus epäonnistui.');
    toast.success('Tehtävä päivitetty'); setMode(null); onSaved();
  };
  const remove = async () => {
    setBusy(true); const { data, error: e } = await supabase.from('crm_tasks').delete().eq('id', task.id).is('completed_at', null).select('id'); setBusy(false);
    if (e || !data?.length) return toast.error('Tehtävän poisto epäonnistui.');
    toast.success('Tehtävä poistettu'); setMode(null); onSaved();
  };
  return <>
    <RowActions label={task.title} className="ml-auto" actions={[
      { key: 'edit', label: 'Muokkaa', icon: Pencil, onSelect: openEdit, blocked: gate },
      { key: 'remove', label: 'Poista tehtävä', icon: Trash2, onSelect: () => setMode('remove'), blocked: gate, destructive: true },
    ]} />
    <Dialog open={mode === 'edit'} onOpenChange={o => { if (!o) setMode(null); }}>
      <DialogContent className="ws-dialog ws-area-sales sm:max-w-lg"><DialogHeader><DialogTitle>Muokkaa tehtävää</DialogTitle><DialogDescription>Muutos näkyy vastuuhenkilön tehtävälistalla. Ilmoitusta ei lähetetä uudelleen.</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><Label htmlFor={`st-title-${task.id}`}>Tehtävä</Label><Input id={`st-title-${task.id}`} maxLength={200} value={title} onChange={e => setTitle(e.target.value)} /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label htmlFor={`st-owner-${task.id}`}>Vastuuhenkilö</Label><select id={`st-owner-${task.id}`} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={owner} onChange={e => setOwner(e.target.value)}>{!team.some(m => m.id === owner) && <option value={owner}>Tuntematon vastuuhenkilö</option>}{team.map(m => <option key={m.id} value={m.id}>{m.email}</option>)}</select></div>
            <div className="min-w-0 space-y-1"><Label htmlFor={`st-due-${task.id}`}>Määräaika</Label><Input id={`st-due-${task.id}`} type="datetime-local" className="min-w-0 max-w-full" value={due} onChange={e => setDue(e.target.value)} /></div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <DialogFooter><Button variant="outline" onClick={() => setMode(null)}>Peruuta</Button><Button disabled={busy} onClick={save}>Tallenna</Button></DialogFooter></DialogContent>
    </Dialog>
    <AlertDialog open={mode === 'remove'} onOpenChange={o => { if (!o) setMode(null); }}>
      <AlertDialogContent className="ws-dialog"><AlertDialogHeader><AlertDialogTitle>Poistetaanko tehtävä?</AlertDialogTitle><AlertDialogDescription>”{task.title}” poistetaan pysyvästi. Asiakkaan muu historia säilyy.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Peruuta</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); remove(); }}>Poista</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
  </>;
}
