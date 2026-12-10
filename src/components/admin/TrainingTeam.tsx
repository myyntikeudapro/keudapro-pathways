import { trainerRegistryQuery } from '@/lib/trainerRegistry';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RowActions } from './RowActions';
import { WorkspacePerson } from './WorkspacePerson';
import { QuickAddTrainer } from './QuickAddTrainer';
import { registeredTrainerOptions } from '@/lib/registeredTrainers';
import { companyErrorText } from '@/lib/companyTrainingWorkflow';
import { useAuth } from '@/hooks/useAuth';
import { useTrainerQualification } from '@/lib/trainerQualificationData';
import { QualificationScope, QualificationSummary, qualificationOption } from './TrainerQualification';
import { RESOURCE_KINDS, RESPONSIBLE_ROLE, TEAM_ROLES, TRAINER_ROLES, roleChangeCall, kindLabel, resourceGap, resourceScope, splitTeam, trainerAddChoices, type ResourceForm, type TeamRow } from '@/lib/trainingTeam';

const db = supabase as any;
type Member = { id: string; email: string };
const field = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';

/** Reads the trainers and extra resources of one case; every write goes through the role-checked company_trainer_* and company_resource_* functions. */
function useTeam(caseId: string | null | undefined, onChanged?: () => unknown) {
  const qc = useQueryClient();
  const rows = useQuery({ queryKey: ['training_resources', caseId], enabled: !!caseId, queryFn: async () => {
    const { data, error } = await db.from('prod_training_resources').select('id,case_lead_id,kind,trainer_ref,label,all_sessions,session_note,note').eq('case_lead_id', caseId).order('created_at');
    if (error) throw error; return data as TeamRow[];
  } });
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const run = async (name: string, args: Record<string, unknown>) => {
    setBusy(true); setError('');
    try {
      const { error: failure } = await db.rpc(name, args); if (failure) throw new Error(failure.message);
      await Promise.all(['training_resources', 'production_data', 'flow_board', 'company_handoffs'].map(k => qc.invalidateQueries({ queryKey: [k] })));
      await onChanged?.(); return true;
    } catch (e) { setError(companyErrorText(e)); return false; } finally { setBusy(false); }
  };
  return { rows, busy, error, setError, run };
}

/** The trainers of one training: one responsible trainer plus any number of others, added with "Lisää kouluttaja". */
export function TrainingTrainers({ caseId, responsibleId, responsibleName, team, canPromote = false, onChanged, templateKey, showScope = true }: { caseId: string | null | undefined; responsibleId: string | null | undefined; responsibleName?: string | null; team: Member[]; canPromote?: boolean; onChanged?: () => unknown; /** Exact delivery-template identifier of the training, when it has one. */ templateKey?: string | null; /** False when the view already shows the scope choice for this training. */ showScope?: boolean }) {
  const { rows, busy, error, setError, run } = useTeam(caseId, onChanged);
  const registry = useQuery(trainerRegistryQuery);
  const [open, setOpen] = useState(false); const [picked, setPicked] = useState(''); const [role, setRole] = useState('kouluttaja');
  const [roleRow, setRoleRow] = useState<TeamRow | null>(null); const [nextRole, setNextRole] = useState('kouluttaja');
  const { isEditor } = useAuth();
  const q = useTrainerQualification({ trainingKey: caseId, templateKey, named: [responsibleId, ...(rows.data ?? []).map(r => r.trainer_ref)], enabled: isEditor });
  if (!caseId) return null;
  const { trainers } = splitTeam(rows.data ?? []);
  const options = registeredTrainerOptions(registry.data ?? [], team);
  const choices = trainerAddChoices(options, responsibleId, rows.data ?? []);
  const add = async (e: FormEvent) => { e.preventDefault(); e.stopPropagation(); if (!picked) return setError('Valitse kouluttaja'); if (await run('company_trainer_add', { p_case: caseId, p_trainer: picked, p_role: role })) { setOpen(false); setPicked(''); setRole('kouluttaja'); } };
  const changeRole = async (e: FormEvent) => { e.preventDefault(); e.stopPropagation(); if (!roleRow) return;
    const call = roleChangeCall(roleRow, nextRole); if (!call) return setRoleRow(null);
    if (await run(call.name, call.args)) setRoleRow(null); };
  return <div data-team="trainers" className="space-y-2 rounded-md border p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-sm font-semibold">Kouluttajat</h4><Button asChild variant="link" size="sm" className="h-auto p-0"><a href="/admin/asiantuntijat" target="_blank" rel="noopener noreferrer">Avaa asiantuntijaverkosto</a></Button></div>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setError(''); setOpen(true); }}><Plus className="mr-1.5 h-4 w-4" />Lisää kouluttaja</Button></div>
    {showScope && <QualificationScope q={q} id={`qual-${caseId}`} />}
    <ul className="divide-y text-sm">
      <li className="flex flex-wrap items-center justify-between gap-2 py-2">{responsibleId ? <WorkspacePerson person={team.find(t => t.id === responsibleId) ?? { id: responsibleId }} name={options.find(o => o.id === responsibleId)?.label ?? responsibleName ?? 'Vastuukouluttaja'} role="Vastuukouluttaja" /> : <Badge variant="outline">Vastuukouluttaja nimeämättä</Badge>}<QualificationSummary q={q} person={responsibleId} /></li>
      {trainers.map(r => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><WorkspacePerson person={team.find(t => t.id === r.trainer_ref) ?? { id: r.trainer_ref! }} name={r.label} role={kindLabel(r.kind)} />
        <RowActions label={r.label} actions={[
          { key: 'role', label: 'Muuta roolia', icon: Pencil, onSelect: () => { setError(''); setNextRole(r.kind); setRoleRow(r); } },
          { key: 'remove', label: 'Poista koulutukselta', icon: Trash2, destructive: true, onSelect: () => { if (window.confirm(`Poistetaanko ${r.label} tältä koulutukselta? Vahvistamattomat varaukset koulutuskerroilta perutaan. Henkilö säilyy kouluttajarekisterissä.`)) run('company_trainer_remove', { p_resource: r.id }); } },
        ]} /><QualificationSummary q={q} person={r.trainer_ref} /></li>)}
    </ul>
    {rows.isError && <p role="alert" className="text-sm text-destructive">Kouluttajalistaa ei voitu lukea. Avaa näkymä uudelleen.</p>}
    {error && !open && !roleRow && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Dialog open={!!roleRow} onOpenChange={o => { if (!busy && !o) setRoleRow(null); }}><DialogContent className="ws-dialog max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>Muuta roolia: {roleRow?.label}</DialogTitle><DialogDescription>Koulutuksella on yksi vastuukouluttaja. Kun teet henkilöstä vastuukouluttajan, nykyinen vastuukouluttaja jää koulutukselle kouluttajaksi ja kapasiteetti hyväksytään uudelleen.</DialogDescription></DialogHeader>
      <form className="space-y-3" onSubmit={changeRole}>
        <div><label htmlFor="team-role-edit" className="text-sm font-medium">Rooli koulutuksessa</label><select id="team-role-edit" className={field} value={nextRole} onChange={e => setNextRole(e.target.value)}>{TEAM_ROLES.map(([v, l]) => <option key={v} value={v} disabled={v === RESPONSIBLE_ROLE && !canPromote}>{l}</option>)}</select>
          {!canPromote && <p className="mt-1 text-xs text-muted-foreground">Vastuukouluttajan vaihtaa tuotannon vastuuhenkilö luovutuksen jälkeen.</p>}</div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{busy ? 'Tallennetaan…' : 'Tallenna rooli'}</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => setRoleRow(null)}>Peruuta</Button></div>
      </form>
    </DialogContent></Dialog>
    <Dialog open={open} onOpenChange={o => { if (!busy) setOpen(o); }}><DialogContent className="ws-dialog max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>Lisää kouluttaja koulutukselle</DialogTitle><DialogDescription>Vastuukouluttajan lisäksi koulutuksella voi olla muita kouluttajia ja apukouluttajia. Kirjautumistunnusta ei luoda.</DialogDescription></DialogHeader>
      <form className="space-y-3" onSubmit={add}>
        <div><label htmlFor="team-trainer" className="text-sm font-medium">Kouluttaja</label><select id="team-trainer" className={field} value={picked} onChange={e => setPicked(e.target.value)}><option value="">Valitse kouluttajarekisteristä</option>{choices.map(c => <option key={c.id} value={c.id}>{qualificationOption(q, c.id, c.label)}</option>)}</select><div className="mt-1.5"><QualificationSummary q={q} person={picked} /></div></div>
        <QuickAddTrainer label="Uusi henkilö rekisteriin" disabled={busy} onAdded={id => setPicked(id)} />
        <div><label htmlFor="team-role" className="text-sm font-medium">Rooli koulutuksessa</label><select id="team-role" className={field} value={role} onChange={e => setRole(e.target.value)}>{TRAINER_ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{busy ? 'Tallennetaan…' : 'Lisää koulutukselle'}</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Peruuta</Button></div>
      </form>
    </DialogContent></Dialog>
  </div>;
}

const EMPTY: ResourceForm = { kind: 'tyopaikkaohjaaja', label: '', all: true, sessions: '', note: '' };
/** Optional extra resources of one training (workplace instructors, rooms, machines, other). A visible agreement, not a booking system. */
export function TrainingResources({ caseId, onChanged }: { caseId: string | null | undefined; onChanged?: () => unknown }) {
  const { rows, busy, error, setError, run } = useTeam(caseId, onChanged);
  const [edit, setEdit] = useState<string | 'new' | null>(null); const [form, setForm] = useState<ResourceForm>(EMPTY);
  if (!caseId) return null;
  const { resources } = splitTeam(rows.data ?? []);
  const save = async (e: FormEvent) => { e.preventDefault(); e.stopPropagation(); const gap = resourceGap(form); if (gap) return setError(gap);
    if (await run('company_resource_save', { p_case: caseId, p_resource: edit === 'new' ? null : edit, p_kind: form.kind, p_label: form.label, p_all: form.all, p_sessions: form.sessions, p_note: form.note })) setEdit(null); };
  return <div data-team="resources" className="space-y-2 rounded-md border p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-semibold">Lisäresurssit <span className="font-normal text-muted-foreground">(valinnainen)</span></h4>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setError(''); setForm(EMPTY); setEdit('new'); }}><Plus className="mr-1.5 h-4 w-4" />Lisää lisäresurssi</Button></div>
    {resources.length === 0 ? <p className="text-xs text-muted-foreground">Ei lisäresursseja. Lisää tarvittaessa esimerkiksi työpaikkaohjaaja, tila tai kone. Apukouluttajat lisätään kouluttajalistaan.</p>
      : <ul className="divide-y text-sm">{resources.map(r => <li key={r.id} className="flex items-start justify-between gap-2 py-2"><span className="min-w-0 break-words"><Badge variant="outline" className="mr-2">{kindLabel(r.kind)}</Badge><strong>{r.label}</strong><span className="block text-xs text-muted-foreground">{resourceScope(r)}{r.note ? ` · ${r.note}` : ''}</span></span>
        <RowActions label={r.label} actions={[
          { key: 'edit', label: 'Muokkaa', icon: Pencil, onSelect: () => { setError(''); setForm({ kind: r.kind, label: r.label, all: r.all_sessions, sessions: r.session_note ?? '', note: r.note ?? '' }); setEdit(r.id); } },
          { key: 'remove', label: 'Poista', icon: Trash2, destructive: true, onSelect: () => { if (window.confirm(`Poistetaanko lisäresurssi ”${r.label}”?`)) run('company_resource_remove', { p_resource: r.id }); } },
        ]} /></li>)}</ul>}
    {rows.isError && <p role="alert" className="text-sm text-destructive">Lisäresursseja ei voitu lukea. Avaa näkymä uudelleen.</p>}
    {error && !edit && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Dialog open={!!edit} onOpenChange={o => { if (!o && !busy) setEdit(null); }}><DialogContent className="ws-dialog max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>{edit === 'new' ? 'Lisää lisäresurssi' : 'Muokkaa lisäresurssia'}</DialogTitle><DialogDescription>Lisäresurssi on näkyvä muistiinpano koulutuksen tarpeista. Se ei varaa tilaa tai laitetta eikä estä koulutuksen käynnistystä.</DialogDescription></DialogHeader>
      <form className="space-y-3" onSubmit={save}>
        <div><label htmlFor="res-kind" className="text-sm font-medium">Tyyppi</label><select id="res-kind" className={field} value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value })}>{RESOURCE_KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div><label htmlFor="res-label" className="text-sm font-medium">Kuka tai mikä *</label><Input id="res-label" maxLength={200} placeholder="esim. Anna Asiakas tai luokka B12" value={form.label} onChange={e => setForm({ ...form, label: e.target.value })} /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={form.all} onChange={e => setForm({ ...form, all: e.target.checked })} />Tarvitaan kaikilla koulutuskerroilla</label>
        {!form.all && <div><label htmlFor="res-sessions" className="text-sm font-medium">Mille koulutuskerroille *</label><Input id="res-sessions" maxLength={300} placeholder="esim. 19.5. ja 10.6." value={form.sessions} onChange={e => setForm({ ...form, sessions: e.target.value })} /></div>}
        <div><label htmlFor="res-note" className="text-sm font-medium">Lisätieto</label><Input id="res-note" maxLength={500} placeholder="esim. taustatuki ryhmätöissä" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} /></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{busy ? 'Tallennetaan…' : 'Tallenna'}</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => setEdit(null)}>Peruuta</Button></div>
      </form>
    </DialogContent></Dialog>
  </div>;
}

/** The case and responsible trainer behind a programme version; shared by the trainer list and the session rows of the production card. */
export const useProgrammeCase = (programmeId: string | null | undefined) => useQuery({ queryKey: ['training_resources', 'programme', programmeId], enabled: !!programmeId, queryFn: async () => {
    const { data, error } = await db.from('prod_programme_versions').select('case_lead_id,responsible_trainer_id,programme').eq('id', programmeId).maybeSingle();
    if (error) throw error; return data as { case_lead_id: string; responsible_trainer_id: string | null; programme: { trainers?: string[] } | null } | null;
  } });
/** Both lists for a training that is known only by its programme version, as on the production card. */
export function TrainingTeamByProgramme({ programmeId, team, templateKey }: { programmeId: string | null | undefined; team: Member[]; templateKey?: string | null }) {
  const v = useProgrammeCase(programmeId);
  if (!programmeId || !v.data) return null;
  return <div className="grid gap-3 lg:grid-cols-2"><TrainingTrainers caseId={v.data.case_lead_id} responsibleId={v.data.responsible_trainer_id} responsibleName={v.data.programme?.trainers?.[0]} team={team} canPromote templateKey={templateKey} /><TrainingResources caseId={v.data.case_lead_id} /></div>;
}
