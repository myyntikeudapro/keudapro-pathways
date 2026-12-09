import { useState } from 'react';
import { Ban, Pencil, Plus, Trash2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { RowActions } from './RowActions';
import type { Task } from '@/lib/productionCenter';
import { cleanTitle, dueDay, dueIso, skipReasonError, taskErrorText, taskFormErrors, taskTools, type TaskForm } from '@/lib/taskTools';

type Member = { id: string; email: string };
type DeliveryOption = { id: string; title: string };
const db = supabase as any;
const KEYS = ['production_data', 'prod_detail', 'company_handoffs', 'flow_board', 'trainer_view'];
const selectClass = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';

function useRefresh() { const qc = useQueryClient(); return () => KEYS.forEach(k => qc.invalidateQueries({ queryKey: [k] })); }

/** Add a task to a training, or edit one. Saving goes through the role-checked task functions. */
export function TaskDialog({ open, onOpenChange, task, deliveries, deliveryId, team, defaultOwner }: {
  open: boolean; onOpenChange: (o: boolean) => void; task?: Task; deliveries: DeliveryOption[]; deliveryId?: string; team: Member[]; defaultOwner?: string;
}) {
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="ws-dialog max-h-[90dvh] overflow-y-auto sm:max-w-lg">
      {open && <TaskFormBody task={task} deliveries={deliveries} deliveryId={deliveryId} team={team} defaultOwner={defaultOwner} close={() => onOpenChange(false)} />}
    </DialogContent>
  </Dialog>;
}

function TaskFormBody({ task, deliveries, deliveryId, team, defaultOwner, close }: { task?: Task; deliveries: DeliveryOption[]; deliveryId?: string; team: Member[]; defaultOwner?: string; close: () => void }) {
  const refresh = useRefresh();
  const locked = !!task && !task.manual;
  const [f, setF] = useState<TaskForm>({ deliveryId: task?.delivery_id ?? deliveryId ?? (deliveries.length === 1 ? deliveries[0].id : ''), title: task?.title ?? '', ownerId: task ? (task.owner_manual ? task.owner_id ?? '' : '') : defaultOwner ?? '', due: task && (task.manual || task.due_manual) ? dueDay(task.due_at) : '', blocksStart: task?.blocks_start ?? false });
  const [op] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false); const [errors, setErrors] = useState<string[]>([]);
  const set = <K extends keyof TaskForm>(k: K, v: TaskForm[K]) => setF(x => ({ ...x, [k]: v }));
  const save = async () => {
    const e = taskFormErrors(f); setErrors(e); if (e.length) return;
    let due: string | null;
    try { due = dueIso(f.due); } catch { return setErrors(['Tarkista määräaika']); }
    setBusy(true);
    const { error } = task
      ? await db.rpc('prod_task_update', { p_task: task.id, p_title: cleanTitle(f.title), p_owner: f.ownerId || null, p_due: due, p_blocks: f.blocksStart })
      : await db.rpc('prod_task_add', { p_op: op, p_delivery: f.deliveryId, p_title: cleanTitle(f.title), p_owner: f.ownerId || null, p_due: due, p_blocks: f.blocksStart });
    setBusy(false);
    if (error) return setErrors([taskErrorText(error.message)]);
    toast.success(task ? 'Tehtävä päivitetty' : 'Tehtävä lisätty'); refresh(); close();
  };
  return <>
    <DialogHeader><DialogTitle>{task ? 'Muokkaa tehtävää' : 'Lisää tehtävä'}</DialogTitle>
      <DialogDescription>{locked ? 'Tämä tehtävä tulee koulutuspohjasta. Voit vaihtaa vastuuhenkilön ja määräajan.' : 'Tehtävä liitetään koulutukseen ja näkyy vastuuhenkilön Päivän työ -listalla.'}</DialogDescription></DialogHeader>
    <div className="space-y-3">
      {!task && !deliveryId && <div className="space-y-1"><Label htmlFor="task-delivery">Koulutus</Label>
        <select id="task-delivery" className={selectClass} value={f.deliveryId} onChange={e => set('deliveryId', e.target.value)}><option value="">Valitse koulutus</option>{deliveries.map(d => <option key={d.id} value={d.id}>{d.title}</option>)}</select>
        {deliveries.length === 0 && <p className="text-xs text-muted-foreground">Tehtävä liitetään aina koulutukseen. Avoimia koulutuksia ei ole vielä.</p>}</div>}
      <div className="space-y-1"><Label htmlFor="task-name">Tehtävä</Label><Input id="task-name" maxLength={200} disabled={locked} value={f.title} onChange={e => set('title', e.target.value)} placeholder="Esim. Tilaa tarjoilut" /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="task-owner">Vastuuhenkilö</Label>
          <select id="task-owner" className={selectClass} value={f.ownerId} onChange={e => set('ownerId', e.target.value)}><option value="">{locked ? 'Automaattinen (roolin mukaan)' : 'Tuotannon vastuuhenkilö'}</option>{team.map(m => <option key={m.id} value={m.id}>{m.email}</option>)}</select></div>
        <div className="space-y-1"><Label htmlFor="task-due">Määräaika</Label><Input id="task-due" type="date" value={f.due} onChange={e => set('due', e.target.value)} />
          <p className="text-xs text-muted-foreground">{locked ? 'Tyhjä = lasketaan koulutuskerroista.' : 'Voit jättää tyhjäksi.'}</p></div>
      </div>
      {!locked && <label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={f.blocksStart} onCheckedChange={v => set('blocksStart', v === true)} /><span>Tehtävä on tehtävä ennen koulutuksen aloitusta<span className="block text-xs text-muted-foreground">Koulutus ei ole aloitusvalmis ennen kuin tämä on tehty.</span></span></label>}
      {errors.length > 0 && <ul role="alert" className="rounded-md border border-destructive/40 bg-ws-risk-light p-3 text-sm text-destructive">{errors.map(e => <li key={e}>{e}</li>)}</ul>}
    </div>
    <DialogFooter><Button variant="outline" onClick={close}>Peruuta</Button><Button onClick={save} disabled={busy}>{task ? 'Tallenna' : 'Lisää tehtävä'}</Button></DialogFooter>
  </>;
}

/** Visible "add task" button of a list header or an empty list. */
export function AddTaskButton({ deliveries, deliveryId, team, defaultOwner, variant = 'outline', label = 'Lisää tehtävä', className }: { deliveries: DeliveryOption[]; deliveryId?: string; team: Member[]; defaultOwner?: string; variant?: 'outline' | 'default' | 'link'; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return <><Button size="sm" variant={variant} className={className} onClick={() => setOpen(true)}><Plus className="mr-1.5 h-4 w-4" />{label}</Button>
    <TaskDialog open={open} onOpenChange={setOpen} deliveries={deliveries} deliveryId={deliveryId} team={team} defaultOwner={defaultOwner} /></>;
}

/** Three-dot menu of one task: edit, remove a self-added task, or mark a template task as not needed. */
export function TaskMenu({ task, team, archived = false }: { task: Task; team: Member[]; archived?: boolean }) {
  const refresh = useRefresh();
  const tools = taskTools(task, archived);
  const [mode, setMode] = useState<'edit' | 'remove' | 'skip' | null>(null);
  const [reason, setReason] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const run = async (fn: string, args: Record<string, unknown>, done: string) => {
    setBusy(true); const { error: e } = await db.rpc(fn, args); setBusy(false);
    if (e) { setError(taskErrorText(e.message)); toast.error(taskErrorText(e.message)); return; }
    toast.success(done); setMode(null); setReason(''); setError(null); refresh();
  };
  const skip = () => { const e = skipReasonError(reason); setError(e); if (!e) run('prod_task_skip', { p_task: task.id, p_reason: reason.trim() }, 'Tehtävä merkitty tarpeettomaksi'); };
  return <>
    <RowActions label={task.title} actions={[
      { key: 'edit', label: 'Muokkaa', icon: Pencil, onSelect: () => setMode('edit'), blocked: tools.edit },
      task.manual
        ? { key: 'remove', label: 'Poista tehtävä', icon: Trash2, onSelect: () => setMode('remove'), blocked: tools.remove, destructive: true }
        : { key: 'skip', label: 'Merkitse: ei tarvita', icon: Ban, onSelect: () => { setError(null); setMode('skip'); }, blocked: tools.skip },
    ]} />
    <TaskDialog open={mode === 'edit'} onOpenChange={o => { if (!o) setMode(null); }} task={task} deliveries={[]} team={team} />
    <AlertDialog open={mode === 'remove'} onOpenChange={o => { if (!o) setMode(null); }}>
      <AlertDialogContent className="ws-dialog"><AlertDialogHeader><AlertDialogTitle>Poistetaanko tehtävä?</AlertDialogTitle>
        <AlertDialogDescription>”{task.title}” poistetaan tältä koulutukselta. Poisto jää muutoshistoriaan, mutta tehtävää ei voi palauttaa.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Peruuta</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); run('prod_task_remove', { p_task: task.id }, 'Tehtävä poistettu'); }}>Poista</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
    <Dialog open={mode === 'skip'} onOpenChange={o => { if (!o) setMode(null); }}>
      <DialogContent className="ws-dialog sm:max-w-lg"><DialogHeader><DialogTitle>Merkitse tarpeettomaksi</DialogTitle>
        <DialogDescription>”{task.title}” siirtyy tehtyihin merkinnällä Ei tarvita{task.blocks_start ? ', eikä se enää estä aloitusta' : ''}. Voit palauttaa sen tekemättömäksi.</DialogDescription></DialogHeader>
        <div className="space-y-1"><Label htmlFor={`skip-${task.id}`}>Perustelu</Label><Textarea id={`skip-${task.id}`} rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} placeholder="Esim. Asiakas järjestää tilan itse." />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}</div>
        <DialogFooter><Button variant="outline" onClick={() => setMode(null)}>Peruuta</Button><Button disabled={busy} onClick={skip}>Merkitse tarpeettomaksi</Button></DialogFooter></DialogContent>
    </Dialog>
  </>;
}
