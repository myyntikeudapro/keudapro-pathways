import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Check, ClipboardList, Pencil, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { RowActions } from './RowActions';
import { ListExport } from './ListExport';
import { dateTime } from '@/lib/crm';
import { helsinkiIso, helsinkiLocal } from '@/lib/helsinkiTime';
import { customerProjectLabel, leadHref, type CustomerRecord } from '@/lib/customerRegister';
import { DIRECT_TARGET, cleanTaskTitle, customerTaskError, customerTaskErrors, customerTaskGate, taskState, type CustomerTask, type TaskDraft, type TaskRow } from '@/lib/customerTasks';

type Person = (id: string | null) => string;
export const CUSTOMER_TASK_EXPORT_HEADERS = ['Tehtävä', 'Kohde', 'Määräaika', 'Vastuuhenkilö', 'Tila'];
/** Rows of the customer's task list for "Vie listaus": sales-case tasks with their project, customer tasks marked as direct. */
export const customerTaskExportRows = (r: Pick<CustomerRecord, 'allTasks' | 'leads' | 'offers'>, person: Person) =>
  r.allTasks.map(t => [t.title, t.leadId ? `Myyntityö · ${customerProjectLabel(r, t.leadId)}` : DIRECT_TARGET, dateTime(t.dueAt), person(t.ownerId), taskState(t)]);

/**
 * Tehtävät section of the customer card: every task of the customer, whichever target it has. A sales-case task is edited
 * on its sales card; a task directly on the customer is added, edited, completed and deleted here through crm_customer_task_*.
 * `proposal` (an accepted Asiakkuusjohtaja proposal) only opens the add form prefilled; saving is always the person's own click.
 */
export function CustomerTasks({ record: r, team, me, person, onSaved, proposal, focusId }: { record: CustomerRecord; team: { id: string; email: string }[]; me: string; person: Person; onSaved: () => void; proposal: { draft: TaskDraft; n: number } | null; focusId: string | null }) {
  const qc = useQueryClient();
  const orgId = r.organization.id;
  // The directory may omit the signed-in person; the server decides whether the chosen person may be responsible.
  const people = [...new Set([...team.map(t => t.id), me])];
  const [form, setForm] = useState<null | { task: CustomerTask | null; draft: TaskDraft; proposed: boolean; opKey: string }>(null);
  const [errors, setErrors] = useState<string[]>([]); const [busy, setBusy] = useState(false); const [removing, setRemoving] = useState<CustomerTask | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const openAdd = (draft?: TaskDraft) => { setErrors([]); setForm({ task: null, draft: draft ?? { title: '', due: '', ownerId: r.organization.owner_id ?? '' }, proposed: Boolean(draft?.title), opKey: crypto.randomUUID() }); };
  const openEdit = (t: CustomerTask) => { setErrors([]); setForm({ task: t, draft: { title: t.title, due: helsinkiLocal(t.due_at), ownerId: t.owner_id }, proposed: false, opKey: '' }); };
  useEffect(() => { if (proposal) openAdd(proposal.draft); }, [proposal?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!focusId) return; const el = document.getElementById(`customer-task-${focusId}`); el?.scrollIntoView({ block: 'center' }); }, [focusId, r.customerTasks.length]);
  const done = () => { onSaved(); void qc.invalidateQueries({ queryKey: ['customer_tasks'] }); };
  const set = (patch: Partial<TaskDraft>) => setForm(f => f && { ...f, draft: { ...f.draft, ...patch } });

  const save = async () => {
    if (!form || busy) return;
    const gaps = customerTaskErrors(form.draft);
    if (gaps.length) { setErrors(gaps); titleRef.current?.focus(); return; }
    setBusy(true); setErrors([]);
    const base = { p_title: cleanTaskTitle(form.draft.title), p_due_at: helsinkiIso(form.draft.due), p_owner_id: form.draft.ownerId };
    const { error } = form.task
      ? await supabase.rpc('crm_customer_task_update', { ...base, p_id: form.task.id, p_updated_at: form.task.updated_at })
      : await supabase.rpc('crm_customer_task_create', { ...base, p_organization_id: orgId, p_op_key: form.opKey });
    setBusy(false);
    if (error) { setErrors([customerTaskError(error.message)]); return; }
    toast.success(form.task ? 'Tehtävä päivitetty' : 'Tehtävä lisätty asiakkaalle'); setForm(null); done();
  };
  const toggle = async (t: CustomerTask) => {
    if (busy) return; setBusy(true);
    const { error } = await supabase.rpc('crm_customer_task_set_done', { p_id: t.id, p_done: !t.completed_at });
    setBusy(false);
    if (error) { toast.error(customerTaskError(error.message, 'Tehtävän päivitys epäonnistui.')); return; }
    toast.success(t.completed_at ? 'Tehtävä avattu uudelleen' : 'Tehtävä merkitty valmiiksi'); done();
  };
  const remove = async () => {
    if (!removing || busy) return; setBusy(true);
    const { error } = await supabase.rpc('crm_customer_task_delete', { p_id: removing.id });
    setBusy(false);
    if (error) { toast.error(customerTaskError(error.message, 'Tehtävän poisto epäonnistui.')); return; }
    toast.success('Tehtävä poistettu'); setRemoving(null); done();
  };

  const open = r.allTasks.filter(t => !t.completedAt); const closed = r.allTasks.filter(t => t.completedAt);
  const addButton = <Button size="sm" onClick={() => openAdd()}><Plus className="mr-2 h-4 w-4" aria-hidden />Lisää tehtävä asiakkaalle</Button>;
  const row = (t: TaskRow) => {
    const own = t.kind === 'customer' ? r.customerTasks.find(c => c.id === t.id) : undefined; const state = taskState(t);
    return <li key={`${t.kind}-${t.id}`} id={t.kind === 'customer' ? `customer-task-${t.id}` : undefined} className={`flex items-start gap-3 py-3 ${focusId === t.id ? 'rounded-md bg-ws-tint px-2 ring-2 ring-keuda-blue' : ''}`}>
      {own ? <Button variant="outline" size="icon" className="shrink-0" disabled={busy} aria-label={`${own.completed_at ? 'Avaa tehtävä uudelleen' : 'Merkitse tehtävä valmiiksi'}: ${t.title}`} onClick={() => void toggle(own)}>{own.completed_at ? <Check className="h-4 w-4" /> : <ClipboardList className="h-4 w-4" />}</Button>
        : <span className="flex h-10 w-10 shrink-0 items-center justify-center text-muted-foreground" aria-hidden>{t.completedAt ? <Check className="h-4 w-4" /> : <ClipboardList className="h-4 w-4" />}</span>}
      <div className="min-w-0 flex-1">
        <p className={`break-words text-sm ${t.completedAt ? 'text-muted-foreground line-through' : 'font-medium'}`}>{t.title}</p>
        <div className="mt-1 break-words text-xs">{t.leadId ? <>Myyntityö · <Link to={leadHref(t.leadId)} className="font-medium text-primary underline-offset-4 hover:underline">{customerProjectLabel(r, t.leadId)}</Link></> : <Badge variant="outline" className="font-normal">{DIRECT_TARGET}</Badge>}</div>
        <p className={`mt-1 break-words text-xs ${state === 'Myöhässä' ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}>{dateTime(t.dueAt)} · {person(t.ownerId)} · {state}</p>
      </div>
      {own ? <RowActions label={t.title} actions={[
        { key: 'edit', label: 'Muokkaa', icon: Pencil, onSelect: () => openEdit(own), blocked: customerTaskGate(own) },
        { key: 'remove', label: 'Poista tehtävä', icon: Trash2, onSelect: () => setRemoving(own), blocked: customerTaskGate(own), destructive: true },
      ]} /> : t.leadId && <Button asChild variant="outline" size="sm" className="shrink-0"><Link to={leadHref(t.leadId)}>Avaa myyntikortti<ArrowUpRight className="ml-2 h-4 w-4 shrink-0" aria-hidden /></Link></Button>}
    </li>;
  };
  return <section aria-labelledby="customer-tasks" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 id="customer-tasks" className="text-lg">Tehtävät <span className="text-xs font-normal text-muted-foreground">{open.length} avointa</span></h3>
      <div className="flex flex-wrap gap-2">{r.allTasks.length > 0 && <ListExport title={`Tehtävät ${r.organization.name}`} headers={CUSTOMER_TASK_EXPORT_HEADERS} criteria={`Asiakas ${r.organization.name}: ${r.allTasks.length} riviä.`} rows={() => customerTaskExportRows(r, person)} />}{addButton}</div></div>
    <p className="text-sm text-muted-foreground">Tehtävä kuuluu joko myyntityölle tai suoraan asiakkaalle. Myyntityön tehtävää muokataan myyntikortilla.</p>
    {open.length ? <ul className="divide-y border-y">{open.map(row)}</ul> : <div className="flex flex-wrap items-center justify-between gap-3 border-y py-4"><p className="text-sm text-muted-foreground">Ei avoimia tehtäviä.</p>{addButton}</div>}
    {closed.length > 0 && <details className="rounded-md border p-3"><summary className="cursor-pointer text-sm font-medium">Valmiit tehtävät ({closed.length})</summary><ul className="mt-2 divide-y">{closed.map(row)}</ul></details>}

    <Dialog open={form !== null} onOpenChange={o => { if (!o && !busy) setForm(null); }}>
      <DialogContent className="ws-dialog ws-area-sales sm:max-w-lg" onOpenAutoFocus={e => { e.preventDefault(); titleRef.current?.focus(); }}>
        <DialogHeader><DialogTitle>{form?.task ? 'Muokkaa tehtävää' : 'Lisää tehtävä asiakkaalle'}</DialogTitle><DialogDescription>{r.organization.name}. Tehtävä kirjataan suoraan asiakkaalle, ei myyntityölle. Vastuuhenkilö näkee sen Päivän töissä; sähköpostia ei lähetetä.</DialogDescription></DialogHeader>
        {form && <div className="space-y-3">
          {form.proposed && <p role="status" className="rounded-md border border-l-4 border-l-keuda-blue bg-ws-tint p-2 text-sm">Asiakkuusjohtajan ehdotus: tarkista tehtävä, vastuuhenkilö ja määräaika. Mitään ei tallenneta ennen kuin painat Tallenna tehtävä.</p>}
          <div className="space-y-1"><Label htmlFor="ct-title">Tehtävä</Label><Input id="ct-title" ref={titleRef} maxLength={200} value={form.draft.title} onChange={e => set({ title: e.target.value })} placeholder="Esim. soita asiakkaalle" /></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-1"><Label htmlFor="ct-owner">Vastuuhenkilö</Label><select id="ct-owner" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={form.draft.ownerId} onChange={e => set({ ownerId: e.target.value })}><option value="">Valitse vastuuhenkilö</option>{form.draft.ownerId && !people.includes(form.draft.ownerId) && <option value={form.draft.ownerId}>{person(form.draft.ownerId)}</option>}{people.map(id => <option key={id} value={id}>{person(id)}{id === me ? ' (minä)' : ''}</option>)}</select></div>
            <div className="min-w-0 space-y-1"><Label htmlFor="ct-due">Määräaika</Label><Input id="ct-due" type="datetime-local" className="min-w-0 max-w-full" value={form.draft.due} onChange={e => set({ due: e.target.value })} /></div>
          </div>
          {errors.length > 0 && <ul role="alert" className="list-disc space-y-1 pl-5 text-sm text-destructive">{errors.map(e => <li key={e}>{e}</li>)}</ul>}
        </div>}
        <DialogFooter><Button variant="outline" disabled={busy} onClick={() => setForm(null)}>Peruuta</Button><Button disabled={busy} onClick={() => void save()}>{busy ? 'Tallennetaan…' : 'Tallenna tehtävä'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <AlertDialog open={removing !== null} onOpenChange={o => { if (!o && !busy) setRemoving(null); }}>
      <AlertDialogContent className="ws-dialog"><AlertDialogHeader><AlertDialogTitle>Poistetaanko tehtävä?</AlertDialogTitle><AlertDialogDescription>”{removing?.title}” poistetaan pysyvästi. Asiakkaan muu historia säilyy.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel disabled={busy}>Peruuta</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); void remove(); }}>Poista</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
  </section>;
}
