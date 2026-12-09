import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Plus, Trash2 } from 'lucide-react';
import { fiDate, type Availability } from '@/lib/expertNetwork';
import { helsinkiIso } from '@/lib/helsinkiTime';

/** Availability periods as whole Helsinki days; a note only says when the person can or cannot work, it books nothing. */
export function AvailabilityEditor({ rows, idPrefix, onAdd, onRemove }: { rows: Pick<Availability, 'id' | 'kind' | 'starts_at' | 'ends_at' | 'note'>[]; idPrefix: string; onAdd?: (row: { kind: string; starts_at: string; ends_at: string; note: string }) => Promise<void>; onRemove?: (id: string) => Promise<void> }) {
  const [kind, setKind] = useState('käytettävissä'); const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const run = async (work: () => Promise<void>) => { setBusy(true); setError(''); try { await work(); } catch (e) { setError(e instanceof Error ? e.message : 'Tallennus ei onnistunut.'); } finally { setBusy(false); } };
  return <div className="space-y-3">
    {!rows.length ? <p className="text-sm text-muted-foreground">Ei saatavuusmerkintöjä.</p> : <ul className="divide-y rounded-md border">{rows.map(r => <li key={r.id} className="flex items-start justify-between gap-3 px-3 py-2 text-sm"><div className="min-w-0"><p className="font-medium">{r.kind === 'estynyt' ? 'Ei käytettävissä' : 'Käytettävissä'} {fiDate(r.starts_at)}–{fiDate(r.ends_at)}</p>{r.note && <p className="break-words text-muted-foreground">{r.note}</p>}</div>{onRemove && <Button type="button" size="icon" variant="ghost" className="h-8 w-8 shrink-0" disabled={busy} aria-label={`Poista merkintä ${fiDate(r.starts_at)}–${fiDate(r.ends_at)}`} onClick={() => run(() => onRemove(r.id))}><Trash2 className="h-4 w-4" /></Button>}</li>)}</ul>}
    {onAdd && <form className="grid gap-3 rounded-md border p-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); e.stopPropagation(); if (to < from) { setError('Päättymispäivä ei voi olla ennen alkamispäivää.'); return; } run(async () => { await onAdd({ kind, starts_at: helsinkiIso(`${from}T00:00`), ends_at: helsinkiIso(`${to}T23:59`), note }); setFrom(''); setTo(''); setNote(''); }); }}>
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={`${idPrefix}-kind`}>Merkintä</Label><select id={`${idPrefix}-kind`} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={kind} onChange={e => setKind(e.target.value)}><option value="käytettävissä">Käytettävissä</option><option value="estynyt">Ei käytettävissä</option></select></div>
      <div className="space-y-1.5"><Label htmlFor={`${idPrefix}-from`}>Alkaa</Label><Input id={`${idPrefix}-from`} type="date" required value={from} onChange={e => setFrom(e.target.value)} /></div>
      <div className="space-y-1.5"><Label htmlFor={`${idPrefix}-to`}>Päättyy</Label><Input id={`${idPrefix}-to`} type="date" required value={to} onChange={e => setTo(e.target.value)} /></div>
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={`${idPrefix}-note`}>Lisätieto</Label><Input id={`${idPrefix}-note`} maxLength={300} value={note} onChange={e => setNote(e.target.value)} /></div>
      {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2"><Button type="submit" variant="outline" disabled={busy}><Plus className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : 'Lisää saatavuusmerkintä'}</Button></div>
    </form>}
    {!onAdd && error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}
