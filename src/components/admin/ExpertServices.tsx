import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Archive, ArrowRight, BookOpen, Pencil, Plus, Save, Trash2, Users } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { fiDate } from '@/lib/expertNetwork';
import { CATEGORIES, CATEGORY_LABEL, CHECK_LABEL, checksFor, LEVELS, ruleGap, ruleText, type CardVersion, type Category, type Check, type Contract, type ReqTemplate, type Requirement, type Rule, type ServiceCard } from '@/lib/expertRequirements';
import { cardVersion, fitLink, reqCall, reqError, todayIso, useRequirementData, useRequirementRefresh, type RequirementData } from '@/lib/expertRequirementsData';
import { ListExport } from './ListExport';

const db = supabase as any;
const field = 'h-10 rounded-md border border-input bg-background px-3 text-sm';
const VERSION_LABEL = { luonnos: 'Luonnos', voimassa: 'Voimassa', korvattu: 'Korvattu' } as const;
function useRun() {
  const refresh = useRequirementRefresh(); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const run = async (work: () => Promise<unknown>) => { setBusy(true); setError(''); try { const out = await work(); await refresh(); return out ?? true; } catch (e) { setError(reqError(e)); await refresh(); return false; } finally { setBusy(false); } };
  return { busy, error, setError, run };
}

/** Services and their requirement cards: the shared library, each service's versioned requirements by role, and contract-specific adjustments. */
export function ServicesView() {
  const [params, setParams] = useSearchParams(); const { data, loading, failed } = useRequirementData(); const [library, setLibrary] = useState(false); const [adding, setAdding] = useState(false);
  const set = (patch: Record<string, string>) => { const next = new URLSearchParams(params); Object.entries(patch).forEach(([k, v]) => v ? next.set(k, v) : next.delete(k)); setParams(next, { replace: true }); };
  if (failed) return <p role="alert" className="text-destructive">Palveluita ja vaatimuksia ei voitu lukea. Päivitä näkymä ja yritä uudelleen.</p>;
  if (loading) return <p className="text-sm text-muted-foreground">Ladataan…</p>;
  const cards = data.cards.filter(c => !c.archived_at); const archived = data.cards.filter(c => c.archived_at); const open = data.cards.find(c => c.id === params.get('kortti')) ?? null;
  const row = (card: ServiceCard) => { const v = cardVersion(data.versions, card.id); const draft = data.versions.find(x => x.card_id === card.id && x.state === 'luonnos'); const reqs = v ? data.requirements.filter(r => r.version_id === v.id) : [];
    return <li key={card.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
      <div className="min-w-0 flex-1 space-y-1.5"><Button variant="link" className="h-auto max-w-full whitespace-normal p-0 text-left text-base" onClick={() => set({ kortti: card.id })}>{card.name}</Button>
        <p className="break-words text-sm">{v?.state === 'voimassa' ? `Vaatimusversio ${v.version}, voimassa ${fiDate(v.valid_from)} alkaen` : 'Vaatimuksia ei ole vielä julkaistu'}{draft && v?.state === 'voimassa' ? ` · luonnos versiosta ${draft.version} kesken` : ''}</p>
        <p className="break-words text-sm text-muted-foreground">{reqs.filter(r => !r.contract_id).length} vaatimusta · roolit: {v?.roles.join(', ')} · {data.contracts.filter(k => k.card_id === card.id && !k.archived_at).length} sopimusta</p>
        <div className="flex flex-wrap gap-1.5">{reqs.some(r => r.open_interpretation) && <Badge variant="outline" className="border-ws-bronze/60 bg-ws-bronze-light">{reqs.filter(r => r.open_interpretation).length} tulkintaa tarkistettava</Badge>}{card.archived_at && <Badge variant="outline">Arkistoitu</Badge>}</div></div>
      <div className="flex shrink-0 flex-wrap gap-2"><Button asChild size="sm"><Link to={fitLink({ card: card.id })}><Users className="mr-2 h-4 w-4" />Näytä soveltuvat asiantuntijat</Link></Button><Button size="sm" variant="outline" onClick={() => set({ kortti: card.id })}>Avaa vaatimukset<ArrowRight className="ml-2 h-4 w-4" /></Button></div></li>; };
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="min-w-0 flex-1 text-sm text-muted-foreground">Palvelukortti kertoo, mitä asiantuntijalta vaaditaan palvelussa. Vaatimukset poimitaan yhteisestä kirjastosta, ja sopimus voi tarkentaa niitä.</p>
      <div className="flex flex-wrap gap-2">{cards.length > 0 && <ListExport title="Palvelut ja vaatimukset" headers={['Palvelu', 'Vaatimusversio', 'Voimassa alkaen', 'Vaatimuksia', 'Roolit', 'Sopimuksia', 'Tarkistettavia tulkintoja']} criteria={`Aktiiviset palvelukortit: ${cards.length} riviä.`} rows={() => cards.map(c => { const v = cardVersion(data.versions, c.id); const reqs = v ? data.requirements.filter(r => r.version_id === v.id) : []; return [c.name, v?.state === 'voimassa' ? `Versio ${v.version}` : 'Ei julkaistu', v?.state === 'voimassa' ? fiDate(v.valid_from) : '', reqs.filter(r => !r.contract_id).length, v?.roles.join(', ') ?? '', data.contracts.filter(k => k.card_id === c.id && !k.archived_at).length, reqs.filter(r => r.open_interpretation).length]; })} />}<Button onClick={() => setAdding(true)}><Plus className="mr-2 h-4 w-4" />Uusi palvelukortti</Button><Button variant="outline" onClick={() => setLibrary(true)}><BookOpen className="mr-2 h-4 w-4" />Vaatimuskirjasto ({data.templates.filter(t => !t.archived_at).length})</Button></div></div>
    {!cards.length ? <p className="border-y py-8 text-muted-foreground">Palvelukortteja ei ole vielä. Lisää ensin vaatimukset kirjastoon ja tee sitten palvelukortti.</p> : <ul className="divide-y border-y">{cards.map(row)}</ul>}
    {archived.length > 0 && <details className="text-sm"><summary className="cursor-pointer">Arkistoidut palvelukortit ({archived.length})</summary><ul className="divide-y">{archived.map(row)}</ul></details>}
    <Dialog open={!!open} onOpenChange={next => { if (!next) set({ kortti: '' }); }}><DialogContent className="ws-dialog ws-area-experts max-h-[90dvh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{open?.name}</DialogTitle><DialogDescription>Palvelukortti: asiantuntijavaatimukset</DialogDescription></DialogHeader>{open && <CardEditor key={open.id} card={open} data={data} />}</DialogContent></Dialog>
    <Dialog open={adding} onOpenChange={setAdding}><DialogContent className="ws-dialog ws-area-experts max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>Uusi palvelukortti</DialogTitle><DialogDescription>Kortti tehdään luonnoksena. Vaatimukset lisätään seuraavaksi.</DialogDescription></DialogHeader>{adding && <CardForm card={null} onDone={id => { setAdding(false); if (id) set({ kortti: id }); }} />}</DialogContent></Dialog>
    <Dialog open={library} onOpenChange={setLibrary}><DialogContent className="ws-dialog ws-area-experts max-h-[90dvh] max-w-2xl overflow-y-auto"><DialogHeader><DialogTitle>Vaatimuskirjasto</DialogTitle><DialogDescription>Yhteiset vaatimukset, joita palvelukortit käyttävät. Asiantuntijan näyttö kohdistetaan näihin, joten sama varmennettu näyttö käy kaikkiin palveluihin.</DialogDescription></DialogHeader><Library templates={data.templates} /></DialogContent></Dialog>
  </>;
}

function RuleFields({ category, rule, onChange, id }: { category: string; rule: Rule; onChange: (rule: Rule) => void; id: string }) {
  const checks = checksFor(category);
  return <>
    <div className="space-y-1.5"><Label htmlFor={`${id}-check`}>Tarkistustapa</Label><select id={`${id}-check`} className={`${field} w-full`} value={rule.check} disabled={checks.length === 1} onChange={e => onChange({ check: e.target.value as Check })}>{checks.map(c => <option key={c} value={c}>{CHECK_LABEL[c]}</option>)}</select></div>
    {rule.check === 'kesto' && <><div className="space-y-1.5"><Label htmlFor={`${id}-months`}>Vähimmäiskesto, kuukautta *</Label><Input id={`${id}-months`} type="number" min={1} max={600} value={rule.minMonths ?? ''} onChange={e => onChange({ ...rule, minMonths: e.target.value ? Number(e.target.value) : undefined })} /></div>
      <div className="space-y-1.5"><Label htmlFor={`${id}-years`}>Tarkastelujakso, vuotta</Label><Input id={`${id}-years`} type="number" min={1} max={50} value={rule.withinYears ?? ''} onChange={e => onChange({ ...rule, withinYears: e.target.value ? Number(e.target.value) : undefined })} aria-describedby={`${id}-years-hint`} /><p id={`${id}-years-hint`} className="text-xs text-muted-foreground">Tyhjä = koko työura lasketaan.</p></div></>}
    {rule.check === 'taso' && <div className="space-y-1.5"><Label htmlFor={`${id}-level`}>Vähimmäistaso *</Label><select id={`${id}-level`} className={`${field} w-full`} value={rule.minLevel ?? ''} onChange={e => onChange({ ...rule, minLevel: e.target.value ? Number(e.target.value) : undefined })}><option value="">Valitse taso</option>{(LEVELS[category] ?? []).map((l, i) => <option key={l} value={i + 1}>{l}</option>)}</select></div>}
  </>;
}

function Library({ templates }: { templates: ReqTemplate[] }) {
  const { busy, error, setError, run } = useRun(); const blank = { id: '', category: 'tutkinto' as Category, name: '', description: '', rule: { check: checksFor('tutkinto')[0] } as Rule }; const [f, setF] = useState<typeof blank | null>(null);
  return <div className="space-y-3">
    {!templates.length ? <p className="text-sm text-muted-foreground">Kirjastossa ei ole vielä vaatimuksia.</p> : <ul className="divide-y rounded-md border">{templates.map(t => <li key={t.id} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2 text-sm">
      <div className="min-w-0 flex-1"><p className="break-words font-medium">{t.name}{t.archived_at ? ' (arkistoitu)' : ''}</p><p className="break-words text-muted-foreground">{CATEGORY_LABEL[t.category]} · {ruleText(t.rule, t.category)}</p>{t.description && <p className="break-words">{t.description}</p>}</div>
      <div className="flex shrink-0 gap-1"><Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Muokkaa vaatimusta ${t.name}`} disabled={busy} onClick={() => { setError(''); setF({ id: t.id, category: t.category, name: t.name, description: t.description ?? '', rule: t.rule }); }}><Pencil className="h-4 w-4" /></Button>
        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`${t.archived_at ? 'Palauta' : 'Arkistoi'} vaatimus ${t.name}`} title={t.archived_at ? 'Palauta käyttöön' : 'Arkistoi: ei enää valittavissa uusiin kortteihin'} disabled={busy} onClick={() => run(() => reqCall('exp_req_template_archive', { p_id: t.id, p_archived: !t.archived_at }))}><Archive className="h-4 w-4" /></Button></div></li>)}</ul>}
    {error && !f && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!f ? <Button variant="outline" onClick={() => { setError(''); setF(blank); }}><Plus className="mr-2 h-4 w-4" />Lisää vaatimus kirjastoon</Button>
      : <form className="grid gap-3 rounded-md border p-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); const gap = !f.name.trim() ? 'Anna vaatimukselle nimi.' : ruleGap(f.rule, f.category); if (gap) { setError(gap); return; } if (await run(() => reqCall('exp_req_template_save', { p: f }))) setF(null); }}>
        <div className="space-y-1.5"><Label htmlFor="tpl-category">Vaatimusluokka</Label><select id="tpl-category" className={`${field} w-full`} value={f.category} onChange={e => setF({ ...f, category: e.target.value as Category, rule: { check: checksFor(e.target.value)[0] } })}>{CATEGORIES.map(c => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></div>
        <div className="space-y-1.5"><Label htmlFor="tpl-name">Nimi *</Label><Input id="tpl-name" maxLength={200} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Esimerkiksi Soveltuva korkeakoulututkinto" /></div>
        <RuleFields id="tpl" category={f.category} rule={f.rule} onChange={rule => setF({ ...f, rule })} />
        <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="tpl-description">Kuvaus</Label><Textarea id="tpl-description" rows={2} maxLength={2000} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></div>
        {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
        <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" disabled={busy}><Save className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : 'Tallenna vaatimus'}</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => setF(null)}>Peruuta</Button></div></form>}
  </div>;
}

function CardForm({ card, onDone }: { card: ServiceCard | null; onDone: (id?: string) => void }) {
  const { busy, error, setError, run } = useRun();
  const templates = useQuery({ queryKey: ['prod_templates_brief'], queryFn: async () => { const { data, error: e } = await db.from('prod_templates').select('key,name').order('name'); if (e) throw e; return data as { key: string; name: string }[]; } });
  const products = useQuery({ queryKey: ['cat_products_brief'], queryFn: async () => { const { data, error: e } = await db.from('cat_products').select('id,name').is('archived_at', null).order('name'); if (e) throw e; return data as { id: string; name: string }[]; } });
  const [f, setF] = useState({ name: card?.name ?? '', description: card?.description ?? '', product_id: card?.product_id ?? '', template_key: card?.template_key ?? '', roles: 'valmentaja', source_note: '' });
  return <form className="grid gap-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); if (!f.name.trim()) { setError('Anna palvelulle nimi.'); return; } const out = await run(() => reqCall('exp_card_save', { p: card ? { id: card.id, name: f.name, description: f.description, product_id: f.product_id, template_key: f.template_key } : { ...f, roles: f.roles.split(',').map(r => r.trim()).filter(Boolean) } })); if (out) onDone(String(out)); }}>
    <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="card-name">Palvelun nimi *</Label><Input id="card-name" maxLength={200} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
    <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="card-description">Kuvaus</Label><Textarea id="card-description" rows={2} maxLength={3000} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></div>
    <div className="space-y-1.5"><Label htmlFor="card-product">Tuote tuoteluettelossa</Label><select id="card-product" className={`${field} w-full`} value={f.product_id} onChange={e => setF({ ...f, product_id: e.target.value })}><option value="">Ei liitetty tuotteeseen</option>{(products.data ?? []).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
    <div className="space-y-1.5"><Label htmlFor="card-template">Toteutuspohja tuotannossa</Label><select id="card-template" className={`${field} w-full`} value={f.template_key} onChange={e => setF({ ...f, template_key: e.target.value })}><option value="">Ei liitetty toteutuspohjaan</option>{(templates.data ?? []).map(t => <option key={t.key} value={t.key}>{t.name}</option>)}</select></div>
    {!card && <><div className="space-y-1.5"><Label htmlFor="card-roles">Roolit</Label><Input id="card-roles" value={f.roles} onChange={e => setF({ ...f, roles: e.target.value })} aria-describedby="card-roles-hint" /><p id="card-roles-hint" className="text-xs text-muted-foreground">Erota pilkulla, esimerkiksi valmentaja, vastuuvalmentaja.</p></div>
      <div className="space-y-1.5"><Label htmlFor="card-source">Vaatimusten lähde</Label><Input id="card-source" maxLength={2000} value={f.source_note} onChange={e => setF({ ...f, source_note: e.target.value })} placeholder="Esimerkiksi palvelukuvaus ja sen päiväys" /></div></>}
    {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
    <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" disabled={busy}><Save className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : card ? 'Tallenna perustiedot' : 'Tee palvelukortti'}</Button>{!card && <Button type="button" variant="ghost" disabled={busy} onClick={() => onDone()}>Peruuta</Button>}</div>
  </form>;
}

type ReqDraft = { id?: string; template_id: string; role: string; mandatory: boolean; rule: Rule; detail: string; open_interpretation: string; overrides_id: string; waived: boolean };
function RequirementForm({ version, contract, base, templates, initial, onDone }: { version: CardVersion; contract: Contract | null; base: Requirement[]; templates: ReqTemplate[]; initial: Requirement | null; onDone: () => void }) {
  const { busy, error, setError, run } = useRun(); const usable = templates.filter(t => !t.archived_at || t.id === initial?.template_id);
  const start = (): ReqDraft => initial ? { id: initial.id, template_id: initial.template_id, role: initial.role ?? '', mandatory: initial.mandatory, rule: initial.rule, detail: initial.detail ?? '', open_interpretation: initial.open_interpretation ?? '', overrides_id: initial.overrides_id ?? '', waived: initial.waived }
    : { template_id: usable[0]?.id ?? '', role: '', mandatory: true, rule: usable[0]?.rule ?? { check: 'näyttö' }, detail: '', open_interpretation: '', overrides_id: '', waived: false };
  const [f, setF] = useState(start); const over = base.find(b => b.id === f.overrides_id) ?? null; const tpl = templates.find(t => t.id === (over?.template_id ?? f.template_id)); const id = `req-${contract?.id ?? 'base'}`;
  if (!usable.length) return <p className="text-sm">Vaatimuskirjasto on tyhjä. Lisää vaatimukset ensin kirjastoon.</p>;
  return <form className="grid gap-3 rounded-md border p-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); const gap = !tpl ? 'Valitse vaatimus.' : f.waived ? null : ruleGap(f.rule, tpl.category); if (gap) { setError(gap); return; }
    if (await run(() => reqCall('exp_requirement_save', { p: { ...f, id: f.id ?? '', version_id: version.id, contract_id: contract?.id ?? '', sort: initial?.sort ?? base.length } }))) onDone(); }}>
    {contract && !initial && <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={`${id}-over`}>Mitä tarkennus koskee</Label><select id={`${id}-over`} className={`${field} w-full`} value={f.overrides_id} onChange={e => { const b = base.find(x => x.id === e.target.value); setF({ ...f, overrides_id: e.target.value, waived: false, template_id: b?.template_id ?? usable[0].id, rule: b?.rule ?? usable[0].rule, mandatory: b?.mandatory ?? true, role: b?.role ?? '' }); }}><option value="">Uusi lisävaatimus tähän sopimukseen</option>{base.map(b => <option key={b.id} value={b.id}>Muuta kortin vaatimusta: {b.name}</option>)}</select></div>}
    {over && <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.waived} onChange={e => setF({ ...f, waived: e.target.checked })} />Vaatimus ei koske tätä sopimusta</label>}
    {!over && <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={`${id}-tpl`}>Vaatimus kirjastosta *</Label><select id={`${id}-tpl`} className={`${field} w-full`} disabled={!!initial} value={f.template_id} onChange={e => { const t = usable.find(x => x.id === e.target.value)!; setF({ ...f, template_id: t.id, rule: t.rule }); }}>{usable.map(t => <option key={t.id} value={t.id}>{t.name} ({CATEGORY_LABEL[t.category].toLocaleLowerCase('fi')})</option>)}</select></div>}
    {!f.waived && tpl && <>
      <RuleFields id={id} category={tpl.category} rule={f.rule} onChange={rule => setF({ ...f, rule })} />
      <div className="space-y-1.5"><Label htmlFor={`${id}-role`}>Koskee roolia</Label><select id={`${id}-role`} className={`${field} w-full`} value={f.role} onChange={e => setF({ ...f, role: e.target.value })}><option value="">Kaikki roolit</option>{version.roles.map(r => <option key={r} value={r}>{r}</option>)}</select></div>
      <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={f.mandatory} onChange={e => setF({ ...f, mandatory: e.target.checked })} />Pakollinen (muuten katsotaan eduksi)</label>
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={`${id}-detail`}>Tarkennus tässä palvelussa</Label><Textarea id={`${id}-detail`} rows={2} maxLength={2000} value={f.detail} onChange={e => setF({ ...f, detail: e.target.value })} /></div>
      <div className="space-y-1.5 sm:col-span-2"><Label htmlFor={`${id}-open`}>Tarkistettava tulkinta</Label><Textarea id={`${id}-open`} rows={2} maxLength={2000} value={f.open_interpretation} onChange={e => setF({ ...f, open_interpretation: e.target.value })} aria-describedby={`${id}-open-hint`} /><p id={`${id}-open-hint`} className="text-xs text-muted-foreground">Kirjaa tähän, mikä vaatimuksessa pitää vielä varmistaa alkuperäisestä palvelukuvauksesta. Tyhjä = tulkinta on varmistettu.</p></div></>}
    {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
    <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" size="sm" disabled={busy}><Save className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : 'Tallenna'}</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onDone}>Peruuta</Button></div>
  </form>;
}

function RequirementRows({ rows, base, editable, onEdit }: { rows: Requirement[]; base: Requirement[]; editable: boolean; onEdit: (r: Requirement) => void }) {
  const { busy, error, run } = useRun();
  if (!rows.length) return <p className="text-sm text-muted-foreground">Ei vaatimuksia.</p>;
  return <><ul className="divide-y rounded-md border">{rows.map(r => { const over = base.find(b => b.id === r.overrides_id); return <li key={r.id} className="space-y-1 px-3 py-2 text-sm">
    <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 flex-1"><p className="break-words font-medium">{r.name}</p>
      <p className="break-words text-muted-foreground">{r.waived ? 'Ei koske tätä sopimusta' : [CATEGORY_LABEL[r.category], r.mandatory ? 'pakollinen' : 'katsotaan eduksi', ruleText(r.rule, r.category), r.role ? `rooli: ${r.role}` : 'kaikki roolit'].join(' · ')}{over ? ` · korvaa kortin vaatimuksen (${ruleText(over.rule, over.category)})` : r.contract_id ? ' · lisävaatimus' : ''}</p></div>
      {editable && <div className="flex shrink-0 gap-1"><Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Muokkaa vaatimusta ${r.name}`} disabled={busy} onClick={() => onEdit(r)}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" aria-label={`Poista vaatimus ${r.name}`} disabled={busy} onClick={() => { if (window.confirm(`Poistetaanko vaatimus: ${r.name}?`)) run(() => reqCall('exp_requirement_remove', { p_id: r.id })); }}><Trash2 className="h-4 w-4" /></Button></div>}</div>
    {r.detail && <p className="break-words">{r.detail}</p>}
    {r.open_interpretation && <p className="rounded-md border border-ws-bronze/40 bg-ws-bronze-light p-2">Tarkistettava tulkinta: {r.open_interpretation}</p>}
  </li>; })}</ul>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</>;
}

function CardEditor({ card, data }: { card: ServiceCard; data: RequirementData }) {
  const { busy, error, setError, run } = useRun(); const versions = data.versions.filter(v => v.card_id === card.id).sort((a, b) => b.version - a.version);
  const [versionId, setVersionId] = useState(''); const version = versions.find(v => v.id === versionId) ?? versions.find(v => v.state === 'luonnos') ?? versions.find(v => v.state === 'voimassa') ?? versions[0];
  const [editing, setEditing] = useState<{ contract: string | null; row: Requirement | null } | null>(null); const [validFrom, setValidFrom] = useState(todayIso()); const [roles, setRoles] = useState<string | null>(null); const [source, setSource] = useState<string | null>(null); const [newContract, setNewContract] = useState(false);
  if (!version) return <p className="text-sm">Kortilla ei ole vaatimusversiota.</p>;
  const rows = data.requirements.filter(r => r.version_id === version.id); const base = rows.filter(r => !r.contract_id); const contracts = data.contracts.filter(k => k.card_id === card.id && !k.archived_at); const draft = version.state === 'luonnos'; const open = base.filter(r => r.open_interpretation).length;
  return <div className="space-y-5">
    <section><h3>Perustiedot</h3><CardForm card={card} onDone={() => undefined} />
      <div className="mt-3 flex flex-wrap gap-2"><Button asChild size="sm"><Link to={fitLink({ card: card.id })}><Users className="mr-2 h-4 w-4" />Näytä soveltuvat asiantuntijat</Link></Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => reqCall('exp_card_save', { p: { id: card.id, name: card.name, description: card.description ?? '', product_id: card.product_id ?? '', template_key: card.template_key ?? '', archived: !card.archived_at } }))}><Archive className="mr-2 h-4 w-4" />{card.archived_at ? 'Palauta arkistosta' : 'Arkistoi palvelukortti'}</Button></div></section>

    <section><h3>Vaatimusversio</h3>
      <div className="flex flex-wrap items-end gap-3"><div className="space-y-1.5"><Label htmlFor="card-version">Näytettävä versio</Label><select id="card-version" className={field} value={version.id} onChange={e => { setVersionId(e.target.value); setEditing(null); setRoles(null); setSource(null); }}>{versions.map(v => <option key={v.id} value={v.id}>Versio {v.version} · {VERSION_LABEL[v.state]}</option>)}</select></div>
        <Badge variant={version.state === 'voimassa' ? 'default' : 'outline'}>{VERSION_LABEL[version.state]}</Badge></div>
      <p className="mt-2 text-sm text-muted-foreground">{draft ? 'Luonnosta voi muokata vapaasti. Julkaisun jälkeen versio lukitaan, ja muutokset tehdään uutena versiona.' : version.state === 'voimassa' ? `Voimassa ${fiDate(version.valid_from)} alkaen. Lukittu: muutokset tehdään uutena versiona, jolloin aiemmat päätökset jäävät näkyviin tälle versiolle.` : `Oli voimassa ${fiDate(version.valid_from)}–${fiDate(version.valid_to)}.`}</p>
      {draft ? <form className="mt-3 grid gap-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); if (await run(() => reqCall('exp_version_save', { p_version: version.id, p: { roles: (roles ?? version.roles.join(', ')).split(',').map(r => r.trim()).filter(Boolean), source_note: source ?? version.source_note ?? '' } }))) { setRoles(null); setSource(null); } }}>
        <div className="space-y-1.5"><Label htmlFor="version-roles">Roolit</Label><Input id="version-roles" value={roles ?? version.roles.join(', ')} onChange={e => setRoles(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="version-source">Vaatimusten lähde</Label><Input id="version-source" maxLength={2000} value={source ?? version.source_note ?? ''} onChange={e => setSource(e.target.value)} /></div>
        <div className="sm:col-span-2"><Button type="submit" size="sm" variant="outline" disabled={busy || (roles === null && source === null)}>Tallenna roolit ja lähde</Button></div></form>
        : <p className="mt-2 text-sm">Roolit: {version.roles.join(', ')}{version.source_note ? ` · Lähde: ${version.source_note}` : ''}</p>}
    </section>

    <section><h3>Palvelun vaatimukset ({base.length})</h3>
      <RequirementRows rows={base} base={base} editable={draft} onEdit={row => setEditing({ contract: null, row })} />
      {draft && (editing && editing.contract === null ? <div className="mt-3"><RequirementForm key={editing.row?.id ?? 'new'} version={version} contract={null} base={base} templates={data.templates} initial={editing.row} onDone={() => setEditing(null)} /></div>
        : <Button className="mt-3" variant="outline" size="sm" onClick={() => setEditing({ contract: null, row: null })}><Plus className="mr-2 h-4 w-4" />Lisää vaatimus</Button>)}
      {draft && <form className="mt-4 flex flex-wrap items-end gap-3 rounded-md border p-3" onSubmit={async e => { e.preventDefault(); if (!base.length) { setError('Lisää vähintään yksi vaatimus ennen julkaisua.'); return; } if (open && !window.confirm(`${open} vaatimuksen tulkinta on merkitty tarkistettavaksi. Julkaistaanko versio silti?`)) return; await run(() => reqCall('exp_version_publish', { p_version: version.id, p_valid_from: validFrom })); }}>
        <div className="space-y-1.5"><Label htmlFor="publish-from">Voimaan alkaen *</Label><Input id="publish-from" type="date" required value={validFrom} onChange={e => setValidFrom(e.target.value)} /></div><Button type="submit" disabled={busy}>Julkaise vaatimusversio</Button>
        <p className="w-full text-xs text-muted-foreground">Julkaisu lukitsee vaatimukset. Päätökset kirjataan aina julkaistuun versioon.{open ? ` Huomaa: ${open} tulkintaa on vielä tarkistamatta.` : ''}</p></form>}
      {version.state === 'voimassa' && <Button className="mt-3" size="sm" variant="outline" disabled={busy} onClick={async () => { const id = await run(() => reqCall('exp_version_draft', { p_card: card.id })); if (id) setVersionId(String(id)); }}>{versions.some(v => v.state === 'luonnos') ? 'Avaa keskeneräinen uusi versio' : 'Tee uusi versio muutoksia varten'}</Button>}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </section>

    <section><h3>Sopimuskohtaiset tarkennukset ({contracts.length})</h3>
      <p className="mb-3 text-sm text-muted-foreground">Sopimus voi tiukentaa tai poistaa kortin vaatimuksen tai lisätä oman. Tarkennus koskee vain tätä sopimusta.</p>
      {contracts.map(k => { const own = rows.filter(r => r.contract_id === k.id); const canEdit = version.state !== 'korvattu'; return <div key={k.id} className="mb-3 space-y-2 rounded-md border p-3">
        <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 flex-1 text-sm"><p className="break-words font-medium">{k.name}</p><p className="break-words text-muted-foreground">{[k.customer_name, k.contract_ref && `sopimus ${k.contract_ref}`, (k.valid_from || k.valid_to) && `${fiDate(k.valid_from)}–${fiDate(k.valid_to)}`].filter(Boolean).join(' · ')}</p></div>
          <Button asChild size="sm" variant="ghost"><Link to={fitLink({ card: card.id, contract: k.id })}>Soveltuvat tähän sopimukseen<ArrowRight className="ml-2 h-4 w-4" /></Link></Button></div>
        <RequirementRows rows={own} base={base} editable={canEdit} onEdit={row => setEditing({ contract: k.id, row })} />
        {canEdit && (editing?.contract === k.id ? <RequirementForm key={editing.row?.id ?? 'new'} version={version} contract={k} base={base.filter(b => b.id === editing.row?.overrides_id || !own.some(o => o.overrides_id === b.id))} templates={data.templates} initial={editing.row} onDone={() => setEditing(null)} />
          : <Button size="sm" variant="outline" onClick={() => setEditing({ contract: k.id, row: null })}><Plus className="mr-2 h-4 w-4" />Lisää tarkennus</Button>)}
      </div>; })}
      {newContract ? <ContractForm cardId={card.id} onDone={() => setNewContract(false)} /> : <Button size="sm" variant="outline" onClick={() => setNewContract(true)}><Plus className="mr-2 h-4 w-4" />Lisää sopimus</Button>}
    </section>
  </div>;
}

function ContractForm({ cardId, onDone }: { cardId: string; onDone: () => void }) {
  const { busy, error, setError, run } = useRun(); const [f, setF] = useState({ name: '', customer_name: '', contract_ref: '', valid_from: '', valid_to: '', note: '' });
  return <form className="grid gap-3 rounded-md border p-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); if (!f.name.trim() || !f.customer_name.trim()) { setError('Anna sopimuksen nimi ja tilaaja.'); return; } if (f.valid_from && f.valid_to && f.valid_to < f.valid_from) { setError('Päättymispäivä ei voi olla ennen alkamispäivää.'); return; } if (await run(() => reqCall('exp_contract_save', { p: { ...f, card_id: cardId } }))) onDone(); }}>
    <div className="space-y-1.5"><Label htmlFor="contract-name">Sopimuksen nimi *</Label><Input id="contract-name" maxLength={200} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
    <div className="space-y-1.5"><Label htmlFor="contract-customer">Tilaaja *</Label><Input id="contract-customer" maxLength={200} value={f.customer_name} onChange={e => setF({ ...f, customer_name: e.target.value })} /></div>
    <div className="space-y-1.5"><Label htmlFor="contract-ref">Sopimusnumero tai viite</Label><Input id="contract-ref" maxLength={200} value={f.contract_ref} onChange={e => setF({ ...f, contract_ref: e.target.value })} /></div>
    <div className="grid grid-cols-2 gap-3"><div className="space-y-1.5"><Label htmlFor="contract-from">Alkaa</Label><Input id="contract-from" type="date" value={f.valid_from} onChange={e => setF({ ...f, valid_from: e.target.value })} /></div><div className="space-y-1.5"><Label htmlFor="contract-to">Päättyy</Label><Input id="contract-to" type="date" value={f.valid_to} onChange={e => setF({ ...f, valid_to: e.target.value })} /></div></div>
    {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
    <div className="flex flex-wrap gap-2 sm:col-span-2"><Button type="submit" size="sm" disabled={busy}><Save className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : 'Tallenna sopimus'}</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onDone}>Peruuta</Button></div>
  </form>;
}
