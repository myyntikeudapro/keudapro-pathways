import { ListExport } from './ListExport';
import { useState } from 'react';
import { Archive, ArchiveRestore, Loader2, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Choice } from './CrmWorkspace';
import { RowActions } from './RowActions';
import { archiveUnit, deleteUnit, importErrorText, saveUnit, sortUnits, unitDeleteBlock, unitSource, type OrgUnit, type UnitForm } from '@/lib/customerImport';

type Team = { id: string; email: string }[];
const NONE = 'none';

/** Units of one customer: Severa cards, departments and sites. One business ID stays one customer; units keep their own number and owner. */
export function CustomerUnits({ organizationId, units, team, me, person, onSaved }: { organizationId: string; units: OrgUnit[]; team: Team; me: string; person: (id: string | null) => string; onSaved: () => void }) {
  const [form, setForm] = useState<null | { unit: OrgUnit | null }>(null);
  const [remove, setRemove] = useState<OrgUnit | null>(null);
  const [busy, setBusy] = useState(false);
  const list = sortUnits(units);
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await fn(); toast.success(done); onSaved(); } catch (e) { toast.error(importErrorText(e)); } finally { setBusy(false); setRemove(null); }
  };
  return <section className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0"><h3 className="text-lg">Yksiköt</h3><p className="mt-1 text-sm text-muted-foreground">Asiakkaan toimialat ja toimipisteet. Jokaisella yksiköllä voi olla oma Severa-numero ja oma vastaava.</p></div>
      <div className="flex flex-wrap gap-2">{units.length > 0 && <ListExport title="Yksiköt" headers={['Yksikkö', 'Severa-asiakasnumero', 'Vastaava', 'Tila']} criteria={`Asiakkaan yksiköt: ${units.length} riviä, myös arkistoidut.`} rows={() => units.map(u => [u.name, u.source_customer_no ?? '', u.owner_id ? person(u.owner_id) : '', u.archived_at ? 'Arkistoitu' : 'Käytössä'])} />}<Button variant="secondary" size="sm" className="font-semibold" onClick={() => setForm({ unit: null })}><Plus className="mr-2 h-4 w-4" />Lisää yksikkö</Button></div>
    </div>
    {list.length ? <ul className="divide-y border-y">{list.map(u => <li key={u.id} className={`flex items-start justify-between gap-3 py-4 ${u.archived_at ? 'opacity-70' : ''}`}>
      <div className="min-w-0 space-y-1">
        <p className="break-words font-medium">{u.name}{u.archived_at && <Badge variant="outline" className="ml-2">Arkistoitu</Badge>}</p>
        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
          <div><dt className="inline">Severa-numero: </dt><dd className="inline font-medium text-foreground">{u.source_customer_no ?? '–'}</dd></div>
          <div><dt className="inline">Vastaava: </dt><dd className="inline break-all text-foreground">{u.owner_id ? person(u.owner_id) : 'Ei määritelty'}</dd></div>
          <div><dt className="inline">Lähde: </dt><dd className="inline text-foreground">{unitSource(u)}</dd></div>
          {(u.street || u.postal_code || u.city) && <div><dt className="inline">Osoite: </dt><dd className="inline text-foreground">{[u.street, [u.postal_code, u.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')}</dd></div>}
        </dl>
      </div>
      <RowActions label={u.name} actions={[
        { key: 'edit', label: 'Muokkaa yksikköä', icon: Pencil, onSelect: () => setForm({ unit: u }) },
        u.archived_at ? { key: 'restore', label: 'Palauta arkistosta', icon: ArchiveRestore, onSelect: () => void run(() => archiveUnit(u.id, false), 'Yksikkö palautettu.') } : { key: 'archive', label: 'Arkistoi yksikkö', icon: Archive, onSelect: () => void run(() => archiveUnit(u.id, true), 'Yksikkö arkistoitu.') },
        { key: 'delete', label: 'Poista yksikkö', icon: Trash2, destructive: true, blocked: unitDeleteBlock(u), onSelect: () => setRemove(u) },
      ]} />
    </li>)}</ul> : <p className="py-8 text-sm text-muted-foreground">Ei yksiköitä. Lisää yksikkö, jos asiakkaalla on useita toimialoja tai toimipisteitä.</p>}
    <Dialog open={!!form} onOpenChange={o => !o && setForm(null)}>
      <DialogContent className="ws-dialog ws-area-sales max-h-[90dvh] overflow-y-auto sm:max-w-xl">{form && <UnitFormBody organizationId={organizationId} unit={form.unit} team={team} me={me} onDone={() => { setForm(null); onSaved(); }} />}</DialogContent>
    </Dialog>
    <AlertDialog open={!!remove} onOpenChange={o => !o && setRemove(null)}>
      <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Poistetaanko yksikkö?</AlertDialogTitle><AlertDialogDescription>”{remove?.name}” poistetaan kokonaan. Asiakkaan muut tiedot eivät muutu.</AlertDialogDescription></AlertDialogHeader>
        <AlertDialogFooter><AlertDialogCancel>Peruuta</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); if (remove) void run(() => deleteUnit(remove.id), 'Yksikkö poistettu.'); }}>Poista yksikkö</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
    </AlertDialog>
  </section>;
}

function UnitFormBody({ organizationId, unit, team, me, onDone }: { organizationId: string; unit: OrgUnit | null; team: Team; me: string; onDone: () => void }) {
  const [f, setF] = useState<UnitForm>({ name: unit?.name ?? '', customerNo: unit?.source_customer_no ?? '', ownerId: unit?.owner_id ?? '', street: unit?.street ?? '', postalCode: unit?.postal_code ?? '', city: unit?.city ?? '' });
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const locked = !!unit?.import_batch_id;
  const owners: [string, string][] = [[NONE, 'Ei määritelty'], ...team.map(t => [t.id, t.id === me ? `${t.email} (minä)` : t.email] as [string, string]), ...(f.ownerId && !team.some(t => t.id === f.ownerId) ? [[f.ownerId, 'Tallennettu vastaava'] as [string, string]] : [])];
  const set = (k: keyof UnitForm) => (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value }));
  const save = async () => {
    if (!f.name.trim()) { setError('Anna yksikön nimi.'); return; }
    setBusy(true); setError('');
    try { await saveUnit(unit?.id ?? null, organizationId, unit?.updated_at ?? null, f); toast.success(unit ? 'Yksikkö tallennettu.' : 'Yksikkö lisätty.'); onDone(); }
    catch (e) { setError(importErrorText(e)); } finally { setBusy(false); }
  };
  return <>
    <DialogHeader><DialogTitle>{unit ? 'Muokkaa yksikköä' : 'Lisää yksikkö'}</DialogTitle><DialogDescription>Yksikkö kuuluu tälle asiakkaalle. Asiakkaan nimi, Y-tunnus ja viralliset tiedot eivät muutu.</DialogDescription></DialogHeader>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); void save(); }}>
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="unit-name">Yksikön nimi</Label><Input id="unit-name" maxLength={200} value={f.name} onChange={set('name')} /></div>
      <div className="space-y-1"><Label htmlFor="unit-no">Severa-asiakasnumero</Label><Input id="unit-no" maxLength={40} disabled={locked} value={f.customerNo} onChange={set('customerNo')} />{locked && <p className="text-xs text-muted-foreground">Tuodun yksikön numeroa ei voi muuttaa.</p>}</div>
      <Choice label="Yksikön vastaava" value={f.ownerId || NONE} onChange={v => setF(p => ({ ...p, ownerId: v === NONE ? '' : v }))} options={owners} />
      <div className="space-y-1 sm:col-span-2"><Label htmlFor="unit-street">Osoite (valinnainen)</Label><Input id="unit-street" maxLength={200} value={f.street} onChange={set('street')} /></div>
      <div className="space-y-1"><Label htmlFor="unit-postal">Postinumero</Label><Input id="unit-postal" maxLength={20} value={f.postalCode} onChange={set('postalCode')} /></div>
      <div className="space-y-1"><Label htmlFor="unit-city">Postitoimipaikka</Label><Input id="unit-city" maxLength={100} value={f.city} onChange={set('city')} /></div>
      {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
      <DialogFooter className="sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Tallenna yksikkö</Button></DialogFooter>
    </form>
  </>;
}
