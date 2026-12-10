import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Copy, Plus, Sparkles, Trash2 } from 'lucide-react';
import { addSession, MAX_SESSIONS, repeatSession, sessionLabel, sessionScheduled, sessionSummary, type SessionRow } from '@/lib/programmeSessions';

export const sessionFieldId = (prefix: string) => (index: number, field: 'date' | 'start' | 'end') => `${prefix}-${index}-${field}`;
type Proposal = SessionRow & { quote: string | null };

/**
 * The session list of a company training: one row per session with day, times, group and place. Rows may stay open
 * ("Ajankohta sovitaan"). AI only proposes rows from the offer's stored sources; a person takes them into use and saves.
 */
export function SessionsPanel({ rows, onChange, idPrefix, disabled = false, proposed = false, orderId, defaultLocation = '', defaultDate = null }: {
  rows: SessionRow[]; onChange: (rows: SessionRow[]) => void; idPrefix: string; disabled?: boolean;
  /** The rows are an unsaved proposal read from the offer. */
  proposed?: boolean; orderId?: string | null; defaultLocation?: string;
  /** The only day of a one-day training: a new row starts on it instead of asking the day again. */
  defaultDate?: string | null;
}) {
  const fid = sessionFieldId(idPrefix);
  const [ai, setAi] = useState<{ busy: boolean; error: string; rows: Proposal[] | null; sources: number }>({ busy: false, error: '', rows: null, sources: 0 });
  const set = (i: number, patch: Partial<SessionRow>) => onChange(rows.map((r, j) => j === i ? { ...r, ...patch } : r));
  const propose = async () => {
    setAi({ busy: true, error: '', rows: null, sources: 0 });
    try {
      const { data, error } = await supabase.functions.invoke('offer-import-extract', { body: { mode: 'sessions', order_id: orderId } });
      if (error || !Array.isArray(data?.sessions)) throw new Error((data as any)?.error || 'failed');
      setAi({ busy: false, error: '', sources: Number(data.sources) || 0, rows: (data.sessions as any[]).map((s, i) => ({ id: `ai${i + 1}`, date: s.date ?? null, start: s.start ?? null, end: s.end ?? null, title: s.title ?? '', location: s.location ?? '', note: s.note ?? '', quote: s.quote ?? null })) });
    } catch (e) {
      let message = 'Tekoälyehdotusta ei saatu. Voit lisätä koulutuskerrat käsin.';
      try { const body = await (e as any)?.context?.json?.(); if (body?.error) message = body.error; } catch { /* keep the default message */ }
      setAi({ busy: false, error: message, rows: null, sources: 0 });
    }
  };
  const take = () => { if (!ai.rows) return; let next: SessionRow[] = []; for (const { quote: _q, id: _id, ...p } of ai.rows) next = addSession(next, p); onChange(next); setAi(a => ({ ...a, rows: null })); };
  return <section aria-label="Koulutuskerrat" className="space-y-3">
    <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-medium">{sessionSummary(rows)}</span>{proposed && rows.length > 0 && <Badge variant="outline" className="border-keuda-blue/40 text-keuda-blue">Ehdotus tarjouksen tiedoista – ei vielä tallennettu</Badge>}</div>
    {rows.length > 0 && <div className="hidden gap-2 text-xs text-muted-foreground sm:grid sm:grid-cols-[9.5rem_6.5rem_6.5rem_1fr_1fr_5rem]"><span>Päivä</span><span>Alkaa</span><span>Päättyy</span><span>Ryhmä tai otsikko</span><span>Paikka</span><span /></div>}
    <ol className="space-y-2">{rows.map((r, i) => <li key={r.id} className={`rounded-md border p-2 ${sessionScheduled(r) ? 'bg-background' : 'border-dashed bg-muted/40'}`}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[9.5rem_6.5rem_6.5rem_1fr_1fr_5rem]">
        <label className="col-span-2 text-xs text-muted-foreground sm:col-span-1"><span className="sm:sr-only">Koulutuskerta {i + 1} päivä</span><Input id={fid(i, 'date')} type="date" disabled={disabled} value={r.date ?? ''} onChange={e => set(i, { date: e.target.value || null })} /></label>
        <label className="text-xs text-muted-foreground"><span className="sm:sr-only">Koulutuskerta {i + 1} alkaa</span><Input id={fid(i, 'start')} type="time" disabled={disabled} value={r.start ?? ''} onChange={e => set(i, { start: e.target.value || null })} /></label>
        <label className="text-xs text-muted-foreground"><span className="sm:sr-only">Koulutuskerta {i + 1} päättyy</span><Input id={fid(i, 'end')} type="time" disabled={disabled} value={r.end ?? ''} onChange={e => set(i, { end: e.target.value || null })} /></label>
        <label className="col-span-2 text-xs text-muted-foreground sm:col-span-1"><span className="sm:sr-only">Koulutuskerta {i + 1} ryhmä tai otsikko</span><Input disabled={disabled} maxLength={200} placeholder="esim. Ryhmä 1" value={r.title} onChange={e => set(i, { title: e.target.value })} /></label>
        <label className="col-span-2 text-xs text-muted-foreground sm:col-span-1"><span className="sm:sr-only">Koulutuskerta {i + 1} paikka</span><Input disabled={disabled} maxLength={200} placeholder="Paikka tai Teams" value={r.location} onChange={e => set(i, { location: e.target.value })} /></label>
        {!disabled && <div className="col-span-2 flex items-center justify-end gap-1 sm:col-span-1">
          <Button type="button" size="icon" variant="ghost" title="Kopioi viikon päähän" aria-label={`Kopioi koulutuskerta ${i + 1} viikon päähän`} disabled={rows.length >= MAX_SESSIONS} onClick={() => onChange(repeatSession(rows, i))}><Copy className="h-4 w-4" /></Button>
          <Button type="button" size="icon" variant="ghost" aria-label={`Poista koulutuskerta ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
        </div>}
      </div>
      {(!sessionScheduled(r) || r.note) && <p className="mt-1 text-xs text-muted-foreground">{!sessionScheduled(r) && <strong className="font-medium text-foreground">{sessionLabel(r)}. </strong>}{r.note && <>Toive: {r.note}</>}</p>}
    </li>)}</ol>
    {!disabled && <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" variant="outline" disabled={rows.length >= MAX_SESSIONS} onClick={() => onChange(addSession(rows, { location: defaultLocation, date: defaultDate || null }))}><Plus className="mr-1 h-4 w-4" />Lisää koulutuskerta</Button>
      {orderId && <Button type="button" size="sm" variant="outline" disabled={ai.busy} onClick={propose}><Sparkles className="mr-1 h-4 w-4" />{ai.busy ? 'Luetaan tarjousaineistoa…' : 'Ehdota tekoälyllä tarjousaineistosta'}</Button>}
    </div>}
    {ai.error && <p role="alert" className="text-sm text-destructive">{ai.error}</p>}
    {ai.rows && <div role="status" className="space-y-2 rounded-md border border-keuda-blue/40 bg-keuda-blue/5 p-3 text-sm">
      <p className="font-medium">Tekoälyn ehdotus ({ai.rows.length} koulutuskertaa, {ai.sources} lähdettä)</p>
      {ai.rows.length === 0 ? <p className="text-muted-foreground">Aineistosta ei löytynyt koulutuskertoja.</p> : <ul className="space-y-1">{ai.rows.map(p => <li key={p.id}><span className="font-medium">{sessionLabel(p)}</span>{p.title && ` · ${p.title}`}{p.location && ` · ${p.location}`}{p.quote && <span className="block text-xs text-muted-foreground">Lähde: ”{p.quote}”</span>}</li>)}</ul>}
      <p className="text-xs text-muted-foreground">Ehdotus ei tallennu itsestään. Tarkista rivit ja tallenna.</p>
      <div className="flex flex-wrap gap-2">{ai.rows.length > 0 && <Button type="button" size="sm" onClick={take}>{rows.length ? 'Korvaa lista ehdotuksella' : 'Ota ehdotus listaan'}</Button>}<Button type="button" size="sm" variant="ghost" onClick={() => setAi(a => ({ ...a, rows: null }))}>Hylkää ehdotus</Button></div>
    </div>}
  </section>;
}
