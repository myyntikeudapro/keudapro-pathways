import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus, ShieldCheck, Users } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { RowActions } from './RowActions';
import { ListExport } from './ListExport';
import { AUDIENCE_EXPORT_HEADERS, AUDIENCE_PAGE_SIZE, STATUS_LABELS, STATUS_OPTIONS, audienceError, audienceExportRow, cleanAudienceSearch, contactGroups, contactName, isStatus, validAudienceEmail, type AudienceContact, type AudienceSummary, type MarketingStatus } from '@/lib/marketingAudiences';

const nf = new Intl.NumberFormat('fi-FI');
const FIELDS = 'id,email,first_name,last_name,phone,organization,marketing_status,status_note,groups:mkt_audience_members(audience_id,source_lists)';
type Filters = { audienceId: string | null; search: string; status: MarketingStatus | null };

async function readContacts(f: Filters, from: number, to: number) {
  let q = supabase.from('mkt_audience_contacts').select(f.audienceId ? `${FIELDS},filt:mkt_audience_members!inner(audience_id)` : FIELDS, { count: 'exact' });
  if (f.audienceId) q = q.eq('filt.audience_id', f.audienceId);
  if (f.status) q = q.eq('marketing_status', f.status);
  if (f.search) q = q.or(['email', 'first_name', 'last_name', 'organization'].map(c => `${c}.ilike.%${f.search}%`).join(','));
  const { data, error, count } = await q.order('email').range(from, to);
  if (error) throw error;
  return { rows: (data ?? []) as unknown as AudienceContact[], count: count ?? 0 };
}

const statusTone: Record<MarketingStatus, string> = { unverified: 'border-keuda-amber/50 bg-keuda-amber/10 text-foreground', confirmed: 'border-primary/40 bg-primary/10 text-foreground', opted_out: 'border-destructive/40 bg-destructive/10 text-destructive' };

/** Markkinoinnin kohderyhmät: erillinen kontaktivaranto, ei asiakasrekisteri. Näkymä ei lähetä viestejä. */
export function MarketingAudiences() {
  const [params, setParams] = useSearchParams();
  const qc = useQueryClient();
  const summary = useQuery({ queryKey: ['mkt-audiences'], queryFn: async () => { const { data, error } = await supabase.rpc('mkt_audience_summary'); if (error) throw error; return (data ?? []).map(r => ({ ...r, total: Number(r.total), unverified: Number(r.unverified), confirmed: Number(r.confirmed), opted_out: Number(r.opted_out) })) as AudienceSummary[]; } });
  const audiences = summary.data ?? [];
  const audience = audiences.find(a => a.key === params.get('ryhma')) ?? null;
  const search = cleanAudienceSearch(params.get('haku') ?? '');
  const statusParam = params.get('lupa'); const status = isStatus(statusParam) ? statusParam : null;
  const page = Math.max(1, Number.parseInt(params.get('sivu') ?? '1', 10) || 1);
  const filters: Filters = { audienceId: audience?.audience_id ?? null, search, status };
  const set = (changes: Record<string, string | null>) => setParams(prev => { const n = new URLSearchParams(prev); if (!('sivu' in changes)) n.delete('sivu'); Object.entries(changes).forEach(([k, v]) => v ? n.set(k, v) : n.delete(k)); return n; }, { replace: true });
  const [text, setText] = useState(search);
  useEffect(() => { const t = setTimeout(() => { if (cleanAudienceSearch(text) !== search) set({ haku: cleanAudienceSearch(text) || null }); }, 350); return () => clearTimeout(t); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [text]);

  const ready = summary.isSuccess && (!params.get('ryhma') || !!audience);
  const list = useQuery({ queryKey: ['mkt-audience-contacts', filters, page], enabled: ready, placeholderData: keepPreviousData, queryFn: () => readContacts(filters, (page - 1) * AUDIENCE_PAGE_SIZE, page * AUDIENCE_PAGE_SIZE - 1) });
  const total = list.data?.count ?? 0; const pages = Math.max(1, Math.ceil(total / AUDIENCE_PAGE_SIZE));
  const [edit, setEdit] = useState<AudienceContact | 'new' | null>(null);
  const [consent, setConsent] = useState<AudienceContact | null>(null);
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['mkt-audiences'] }); void qc.invalidateQueries({ queryKey: ['mkt-audience-contacts'] }); };

  const exportRows = async () => {
    const all: AudienceContact[] = [];
    for (;;) { const { rows } = await readContacts(filters, all.length, all.length + 999); all.push(...rows); if (rows.length === 0 || all.length >= total) break; }
    return all.map(c => audienceExportRow(c, audiences));
  };
  const criteria = [`Kohderyhmä: ${audience?.name ?? 'Kaikki'}`, search && `Haku: ${search}`, status && `Markkinointilupa: ${STATUS_LABELS[status]}`].filter(Boolean).join(' · ');
  const allTotal = audiences.reduce((n, a) => n + a.total, 0);

  return <div className="space-y-4">
    <section className="rounded-lg border border-l-4 border-l-keuda-blue bg-ws-tint p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="flex items-center gap-2 text-base font-semibold text-keuda-blue"><Users className="h-4 w-4" />Kohderyhmät</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Markkinoinnin oma yhteystietovaranto, erillään asiakasrekisteristä. Listalla olo ei ole markkinointilupa: jokainen osoite on tilassa "Ei varmennettu", kunnes luvan peruste kirjataan. Tästä näkymästä ei lähde viestejä.</p></div>
        <Button onClick={() => setEdit('new')}><Plus className="mr-2 h-4 w-4" />Lisää yhteystieto</Button>
      </div>
    </section>

    {summary.isLoading ? <Loader2 className="mx-auto my-8 h-6 w-6 animate-spin text-muted-foreground" /> : summary.isError ? <p role="alert" className="text-sm text-destructive">Kohderyhmiä ei voitu hakea. Päivitä sivu.</p> :
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {audiences.map(a => { const active = audience?.audience_id === a.audience_id; return <button key={a.audience_id} type="button" aria-pressed={active} onClick={() => set({ ryhma: active ? null : a.key })}
          className={`rounded-lg border border-l-4 p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active ? 'border-keuda-blue border-l-keuda-blue bg-keuda-blue/5' : 'border-l-primary bg-card hover:bg-muted/40'}`}>
          <p className="break-words text-sm font-semibold text-keuda-blue">{a.name}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{nf.format(a.total)}</p>
          <p className="mt-1 text-xs text-muted-foreground">{nf.format(a.confirmed)} lupa vahvistettu · {nf.format(a.unverified)} ei varmennettu · {nf.format(a.opted_out)} kielto</p>
          {a.description && <p className="mt-2 break-words text-xs text-muted-foreground">{a.description}</p>}
        </button>; })}
      </div>}
    {summary.isSuccess && <p className="text-xs text-muted-foreground">Sama osoite voi kuulua useaan ryhmään, joten ryhmien summa ({nf.format(allTotal)}) on suurempi kuin eri osoitteiden määrä.</p>}

    <section aria-labelledby="audience-list" className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-end gap-3 border-b bg-muted/30 p-4">
        <div className="min-w-0 flex-1"><h3 id="audience-list" className="text-sm font-semibold uppercase tracking-wide text-keuda-blue">{audience?.name ?? 'Kaikki yhteystiedot'}</h3>
          <p className="text-xs text-muted-foreground" role="status">{list.isSuccess ? `${nf.format(total)} yhteystietoa tällä rajauksella` : 'Haetaan…'}</p></div>
        <div className="w-full sm:w-64"><Label htmlFor="audience-search" className="text-xs">Haku</Label><Input id="audience-search" value={text} onChange={e => setText(e.target.value)} placeholder="Sähköposti, nimi tai organisaatio" /></div>
        <div className="w-full sm:w-52"><Label className="text-xs" htmlFor="audience-status">Markkinointilupa</Label>
          <Select value={status ?? 'all'} onValueChange={v => set({ lupa: v === 'all' ? null : v })}><SelectTrigger id="audience-status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Kaikki</SelectItem>{STATUS_OPTIONS.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div>
        <ListExport title={`Kohderyhmä ${audience?.name ?? 'Kaikki yhteystiedot'}`} headers={AUDIENCE_EXPORT_HEADERS} rows={exportRows} criteria={criteria} size="default" />
      </div>
      {list.isError ? <p role="alert" className="p-4 text-sm text-destructive">Yhteystietoja ei voitu hakea. Päivitä sivu.</p> : !list.data ? <Loader2 className="mx-auto my-8 h-6 w-6 animate-spin text-muted-foreground" /> : !list.data.rows.length ? <p className="p-4 text-sm text-muted-foreground">Ei yhteystietoja tällä rajauksella.</p> :
        <ul className="divide-y">{list.data.rows.map(c => { const g = contactGroups(c, audiences); const name = contactName(c); return <li key={c.id} className="flex items-start gap-3 p-3 sm:px-4">
          <div className="min-w-0 flex-1">
            <p className="break-all text-sm font-medium">{c.email}</p>
            {(name || c.organization || c.phone) && <p className="break-words text-sm text-muted-foreground">{[name, c.organization, c.phone].filter(Boolean).join(' · ')}</p>}
            <p className="mt-1 break-words text-xs text-muted-foreground">{g.names.join(' · ')}{g.sources.length > 0 && <> — lähde: {g.sources.join(', ')}</>}</p>
            {c.status_note && <p className="mt-1 break-words text-xs text-muted-foreground">Huomio: {c.status_note}</p>}
          </div>
          <Badge variant="outline" className={`shrink-0 ${statusTone[c.marketing_status]}`}>{STATUS_LABELS[c.marketing_status]}</Badge>
          <RowActions label={c.email} actions={[{ key: 'edit', label: 'Muokkaa tietoja ja ryhmiä', icon: Pencil, onSelect: () => setEdit(c) }, { key: 'consent', label: 'Kirjaa markkinointilupa tai kielto', icon: ShieldCheck, onSelect: () => setConsent(c) }]} />
        </li>; })}</ul>}
      {pages > 1 && <div className="flex items-center justify-between gap-3 border-t p-3 text-sm"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => set({ sivu: page > 2 ? String(page - 1) : null })}>Edellinen</Button><span className="text-muted-foreground">Sivu {page} / {pages}</span><Button variant="outline" size="sm" disabled={page >= pages} onClick={() => set({ sivu: String(page + 1) })}>Seuraava</Button></div>}
    </section>

    {edit && <ContactDialog key={edit === 'new' ? 'new' : edit.id} contact={edit === 'new' ? null : edit} audiences={audiences} preselect={audience?.audience_id ?? null} onClose={() => setEdit(null)} onSaved={refresh} />}
    {consent && <ConsentDialog key={consent.id} contact={consent} onClose={() => setConsent(null)} onSaved={refresh} />}
  </div>;
}

function ContactDialog({ contact, audiences, preselect, onClose, onSaved }: { contact: AudienceContact | null; audiences: AudienceSummary[]; preselect: string | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ email: contact?.email ?? '', first: contact?.first_name ?? '', last: contact?.last_name ?? '', phone: contact?.phone ?? '', org: contact?.organization ?? '' });
  const [groups, setGroups] = useState<string[]>(contact ? contact.groups.map(g => g.audience_id) : preselect ? [preselect] : []);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const save = async () => {
    if (!validAudienceEmail(f.email)) return setError('Tarkista sähköpostiosoite.');
    if (!groups.length) return setError('Valitse vähintään yksi kohderyhmä.');
    setBusy(true); setError('');
    const { error: e } = await supabase.rpc('mkt_audience_contact_save', { p_id: contact?.id ?? null, p_email: f.email, p_first_name: f.first, p_last_name: f.last, p_phone: f.phone, p_organization: f.org, p_audiences: groups });
    setBusy(false);
    if (e) return setError(audienceError(e.message));
    toast.success(contact ? 'Yhteystieto tallennettu.' : 'Yhteystieto lisätty. Markkinointilupa on tilassa Ei varmennettu.'); onSaved(); onClose();
  };
  const field = (id: keyof typeof f, label: string, type = 'text') => <div><Label htmlFor={`aud-${id}`}>{label}</Label><Input id={`aud-${id}`} type={type} value={f[id]} onChange={e => setF({ ...f, [id]: e.target.value })} /></div>;
  return <Dialog open onOpenChange={v => { if (!v && !busy) onClose(); }}><DialogContent className="sm:max-w-lg">
    <DialogHeader><DialogTitle>{contact ? 'Muokkaa yhteystietoa' : 'Lisää yhteystieto kohderyhmään'}</DialogTitle><DialogDescription>Yhteystieto tallentuu vain markkinoinnin kohderyhmiin, ei asiakasrekisteriin. Markkinointilupa kirjataan erikseen.</DialogDescription></DialogHeader>
    <div className="grid gap-3 sm:grid-cols-2"><div className="sm:col-span-2">{field('email', 'Sähköposti', 'email')}</div>{field('first', 'Etunimi')}{field('last', 'Sukunimi')}{field('phone', 'Puhelin', 'tel')}{field('org', 'Organisaatio')}</div>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">Kohderyhmät</legend>
      {audiences.map(a => <label key={a.audience_id} className="flex items-center gap-2 text-sm"><Checkbox checked={groups.includes(a.audience_id)} onCheckedChange={v => setGroups(g => v ? [...g, a.audience_id] : g.filter(x => x !== a.audience_id))} />{a.name}</label>)}
      {contact && <p className="text-xs text-muted-foreground">Valinnan poistaminen poistaa yhteystiedon siitä ryhmästä.</p>}
    </fieldset>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>Peruuta</Button><Button disabled={busy} onClick={() => { void save(); }}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Tallenna</Button></DialogFooter>
  </DialogContent></Dialog>;
}

function ConsentDialog({ contact, onClose, onSaved }: { contact: AudienceContact; onClose: () => void; onSaved: () => void }) {
  const [status, setStatus] = useState<MarketingStatus>(contact.marketing_status);
  const [note, setNote] = useState(contact.status_note ?? '');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const save = async () => {
    if (status === 'confirmed' && !note.trim()) return setError('Kirjaa, mihin markkinointilupa perustuu.');
    setBusy(true); setError('');
    const { error: e } = await supabase.rpc('mkt_audience_contact_status', { p_id: contact.id, p_status: status, p_note: note });
    setBusy(false);
    if (e) return setError(audienceError(e.message));
    toast.success('Markkinointiluvan tila tallennettu.'); onSaved(); onClose();
  };
  return <Dialog open onOpenChange={v => { if (!v && !busy) onClose(); }}><DialogContent className="sm:max-w-md">
    <DialogHeader><DialogTitle>Markkinointilupa</DialogTitle><DialogDescription className="break-all">{contact.email}</DialogDescription></DialogHeader>
    <div><Label htmlFor="aud-consent">Tila</Label><Select value={status} onValueChange={v => setStatus(v as MarketingStatus)}><SelectTrigger id="aud-consent"><SelectValue /></SelectTrigger><SelectContent>{STATUS_OPTIONS.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div>
    <div><Label htmlFor="aud-note">{status === 'confirmed' ? 'Luvan peruste (pakollinen)' : 'Huomio'}</Label><Textarea id="aud-note" value={note} maxLength={500} onChange={e => setNote(e.target.value)} placeholder={status === 'confirmed' ? 'Esim. tilasi uutiskirjeen lomakkeella 3.1.2027' : ''} /></div>
    <p className="text-xs text-muted-foreground">Kielto säilyy, vaikka sama osoite tuotaisiin myöhemmin uudelleen listalta.</p>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <DialogFooter><Button variant="outline" disabled={busy} onClick={onClose}>Peruuta</Button><Button disabled={busy} onClick={() => { void save(); }}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Tallenna</Button></DialogFooter>
  </DialogContent></Dialog>;
}
