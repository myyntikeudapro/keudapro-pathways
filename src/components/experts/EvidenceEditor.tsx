import { useState, type ReactNode } from 'react';
import { Download, Paperclip, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { fiDate } from '@/lib/expertNetwork';
import { CATEGORY_LABEL, EVIDENCE_KINDS, EVIDENCE_STATE_HELP, EVIDENCE_STATE_LABEL, evidenceGaps, fileGap, LEVELS, levelLabel, type Category, type Evidence, type EvidenceState } from '@/lib/expertRequirements';

export type EvidenceRow = Omit<Evidence, 'expert_id' | 'verified_at'> & { reason?: string | null };
export type EvidencePayload = { id?: string; kind: string; title: string; issuer: string; detail: string; level: number | null; started_on: string; ended_on: string; issued_on: string; valid_until: string; template_ids: string[]; file_path: string | null; file_name: string | null };
type Props = {
  rows: EvidenceRow[]; templates: { id: string; name: string; category: string }[]; idPrefix: string;
  /** Saves the entry; `file` is a newly chosen proof to upload first, `null` keeps the current one. */
  onSave?: (payload: EvidencePayload, file: File | null) => Promise<void>; onRemove?: (row: EvidenceRow) => Promise<void>; onOpen: (row: EvidenceRow) => Promise<void>;
  /** Why this row cannot be edited here, if it cannot. */
  locked?: (row: EvidenceRow) => string | null; extra?: (row: EvidenceRow) => ReactNode;
};
const select = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';
const blank = (): EvidencePayload => ({ kind: 'tutkinto', title: '', issuer: '', detail: '', level: null, started_on: '', ended_on: '', issued_on: '', valid_until: '', template_ids: [], file_path: null, file_name: null });
const toPayload = (r: EvidenceRow): EvidencePayload => ({ id: r.id, kind: r.kind, title: r.title, issuer: r.issuer ?? '', detail: r.detail ?? '', level: r.level, started_on: r.started_on ?? '', ended_on: r.ended_on ?? '', issued_on: r.issued_on ?? '', valid_until: r.valid_until ?? '', template_ids: r.template_ids, file_path: r.file_path, file_name: r.file_name });
const period = (kind: string) => kind === 'työkokemus' || kind === 'kohderyhmäkokemus' || kind === 'menetelmäosaaminen';
const tone: Record<EvidenceState, string> = { ilmoitettu: '', tarkistamaton: 'border-ws-bronze/60 bg-ws-bronze-light', varmennettu: 'border-primary/50 bg-primary/10', hylätty: 'border-destructive/50 text-destructive' };

export function EvidenceStateBadge({ state }: { state: EvidenceState }) { return <Badge variant="outline" className={tone[state]} title={EVIDENCE_STATE_HELP[state]}>{EVIDENCE_STATE_LABEL[state]}</Badge>; }
export function evidenceFacts(r: Pick<EvidenceRow, 'kind' | 'issuer' | 'level' | 'started_on' | 'ended_on' | 'issued_on' | 'valid_until'>) {
  return [CATEGORY_LABEL[r.kind as Category] ?? r.kind, r.issuer, levelLabel(r.kind, r.level), r.started_on && `${fiDate(r.started_on)}–${r.ended_on ? fiDate(r.ended_on) : 'jatkuu'}`, r.issued_on && `myönnetty ${fiDate(r.issued_on)}`, r.valid_until && `voimassa ${fiDate(r.valid_until)} asti`].filter(Boolean).join(' · ');
}

/** A person's structured evidence: degrees, experience, certificates and other proof, each with its verification state. Shared by the portal and the workspace. */
export function EvidenceEditor({ rows, templates, idPrefix, onSave, onRemove, onOpen, locked, extra }: Props) {
  const [form, setForm] = useState<EvidencePayload | null>(null); const [file, setFile] = useState<File | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const names = Object.fromEntries(templates.map(t => [t.id, t.name]));
  const set = <K extends keyof EvidencePayload>(key: K, v: EvidencePayload[K]) => setForm(f => f && ({ ...f, [key]: v }));
  const run = async (work: () => Promise<void>) => { setBusy(true); setError(''); try { await work(); return true; } catch (e) { setError(e instanceof Error ? e.message : 'Tallennus ei onnistunut.'); return false; } finally { setBusy(false); } };
  const id = (name: string) => `${idPrefix}-evidence-${name}`;
  return <div className="space-y-3">
    {!rows.length ? <p className="text-sm text-muted-foreground">Näyttöä ei ole vielä lisätty.</p> : <ul className="divide-y rounded-md border">{rows.map(r => { const why = locked?.(r) ?? null; return <li key={r.id} className="space-y-2 px-3 py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 flex-1"><p className="break-words font-medium">{r.title}</p><p className="break-words text-muted-foreground">{evidenceFacts(r)}</p></div><EvidenceStateBadge state={r.state} /></div>
      {r.detail && <p className="whitespace-pre-line break-words">{r.detail}</p>}
      <p className="break-words text-xs text-muted-foreground">{r.template_ids.length ? `Tarjottu näytöksi vaatimuksiin: ${r.template_ids.map(t => names[t] ?? 'poistettu vaatimus').join(', ')}` : 'Ei kohdistettu mihinkään vaatimukseen: näkyy muuna tukevana osaamisena.'}</p>
      {r.state === 'hylätty' && r.reason && <p className="rounded-md border border-destructive/40 p-2">KeudaPRO ei voinut varmentaa tietoa: {r.reason}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {r.file_path && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => run(() => onOpen(r))}><Download className="mr-2 h-4 w-4" />Avaa liite{r.file_name ? `: ${r.file_name}` : ''}</Button>}
        {onSave && !why && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setForm(toPayload(r)); setFile(null); setError(''); }}><Pencil className="mr-2 h-4 w-4" />Muokkaa</Button>}
        {onRemove && !why && <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => { if (window.confirm(`Poistetaanko näyttö: ${r.title}?`)) run(() => onRemove(r)); }}><Trash2 className="mr-2 h-4 w-4" />Poista</Button>}
        {why && <span className="text-xs text-muted-foreground">{why}</span>}
      </div>
      {extra?.(r)}
    </li>; })}</ul>}
    {error && !form && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {onSave && !form && <Button type="button" variant="outline" onClick={() => { setForm(blank()); setFile(null); setError(''); }}><Plus className="mr-2 h-4 w-4" />Lisää näyttö</Button>}
    {onSave && form && <form className="grid gap-3 rounded-md border p-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); e.stopPropagation(); const gaps = evidenceGaps({ ...form, level: form.level }); const bad = file ? fileGap(file) : null; if (gaps.length || bad) { setError(bad ?? `Täydennä: ${gaps.join(', ')}.`); return; } run(async () => { await onSave(form, file); setForm(null); setFile(null); }); }}>
      <p className="text-sm font-medium sm:col-span-2">{form.id ? 'Muokkaa näyttöä' : 'Uusi näyttö'}</p>
      <div className="space-y-1.5"><Label htmlFor={id('kind')}>Näytön laji</Label><select id={id('kind')} className={select} value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value, level: null })}>{EVIDENCE_KINDS.map(k => <option key={k} value={k}>{CATEGORY_LABEL[k]}</option>)}</select></div>
      <div className="space-y-1.5"><Label htmlFor={id('title')}>Nimi *</Label><Input id={id('title')} maxLength={300} value={form.title} onChange={e => set('title', e.target.value)} placeholder={form.kind === 'työkokemus' ? 'Esimerkiksi tehtävänimike' : 'Esimerkiksi tutkinnon tai todistuksen nimi'} /></div>
      <div className="space-y-1.5"><Label htmlFor={id('issuer')}>{period(form.kind) ? 'Työnantaja tai toimeksiantaja' : 'Myöntäjä tai oppilaitos'}</Label><Input id={id('issuer')} maxLength={300} value={form.issuer} onChange={e => set('issuer', e.target.value)} /></div>
      {LEVELS[form.kind] && <div className="space-y-1.5"><Label htmlFor={id('level')}>Taso *</Label><select id={id('level')} className={select} value={form.level ?? ''} onChange={e => set('level', e.target.value ? Number(e.target.value) : null)}><option value="">Valitse taso</option>{LEVELS[form.kind].map((l, i) => <option key={l} value={i + 1}>{l}</option>)}</select></div>}
      {period(form.kind) ? <>
        <div className="space-y-1.5"><Label htmlFor={id('from')}>Alkoi{form.kind !== 'menetelmäosaaminen' ? ' *' : ''}</Label><Input id={id('from')} type="date" value={form.started_on} onChange={e => set('started_on', e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor={id('to')}>Päättyi</Label><Input id={id('to')} type="date" value={form.ended_on} onChange={e => set('ended_on', e.target.value)} aria-describedby={id('to-hint')} /><p id={id('to-hint')} className="text-xs text-muted-foreground">Jätä tyhjäksi, jos jatkuu edelleen.</p></div>
      </> : <>
        <div className="space-y-1.5"><Label htmlFor={id('issued')}>Myönnetty</Label><Input id={id('issued')} type="date" value={form.issued_on} onChange={e => set('issued_on', e.target.value)} /></div>
        {form.kind !== 'tutkinto' && <div className="space-y-1.5"><Label htmlFor={id('valid')}>Voimassa asti</Label><Input id={id('valid')} type="date" value={form.valid_until} onChange={e => set('valid_until', e.target.value)} aria-describedby={id('valid-hint')} /><p id={id('valid-hint')} className="text-xs text-muted-foreground">Jätä tyhjäksi, jos ei vanhene.</p></div>}
      </>}
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={id('detail')}>Lisätieto</Label><Textarea id={id('detail')} rows={2} maxLength={2000} value={form.detail} onChange={e => set('detail', e.target.value)} /></div>
      <fieldset className="space-y-2 sm:col-span-2"><legend className="text-sm font-medium">Mihin vaatimuksiin tämä on näyttöä</legend>
        {!templates.length ? <p className="text-sm text-muted-foreground">Vaatimuksia ei ole vielä määritelty. Näyttö tallentuu profiiliin, ja sen voi kohdistaa myöhemmin.</p> : <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2">{templates.map(t => <label key={t.id} className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={form.template_ids.includes(t.id)} onChange={e => set('template_ids', e.target.checked ? [...form.template_ids, t.id] : form.template_ids.filter(x => x !== t.id))} /><span className="min-w-0 break-words">{t.name} <span className="text-muted-foreground">({(CATEGORY_LABEL[t.category as Category] ?? t.category).toLocaleLowerCase('fi')})</span></span></label>)}</div>}
        <p className="text-xs text-muted-foreground">Vaatimuksen täyttyminen katsotaan vain tähän valitusta näytöstä, ei nimen tai kuvauksen sanoista.</p></fieldset>
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={id('file')}>Todiste liitteenä</Label>
        {form.file_path && !file && <p className="flex flex-wrap items-center gap-2 text-sm"><Paperclip className="h-4 w-4" aria-hidden />{form.file_name ?? 'liite'}<Button type="button" size="sm" variant="ghost" onClick={() => setForm({ ...form, file_path: null, file_name: null })}>Poista liite</Button></p>}
        <Input id={id('file')} type="file" accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,.heic,.heif" onChange={e => setFile(e.target.files?.[0] ?? null)} aria-describedby={id('file-hint')} />
        <p id={id('file-hint')} className="text-xs text-muted-foreground">PDF, Word tai kuva, enintään 25 Mt. Ilman liitettä tieto näkyy merkinnällä ”{EVIDENCE_STATE_LABEL.ilmoitettu}”. Liitteen kanssa se on ”{EVIDENCE_STATE_LABEL.tarkistamaton}”, kunnes KeudaPRO on tarkistanut sen.</p></div>
      {form.id && <p className="text-xs text-muted-foreground sm:col-span-2">Muutoksen jälkeen KeudaPRO tarkistaa näytön uudelleen.</p>}
      {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
      <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" disabled={busy}><Save className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : 'Tallenna näyttö'}</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => { setForm(null); setFile(null); setError(''); }}>Peruuta</Button></div>
    </form>}
  </div>;
}
