import { ListExport } from '@/components/admin/ListExport';
import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Eye, Factory, Link2, Loader2, Pencil, Plus, RefreshCw, Tags, Trash2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { WorkspaceNav } from '@/components/admin/WorkspaceNav';
import { WorkspaceHeader } from '@/components/admin/WorkspaceHeader';
import { QuickAddTrainer } from '@/components/admin/QuickAddTrainer';
import { RowActions } from '@/components/admin/RowActions';
import { ExpertBadges, ExpertCard, useExpertRefresh } from '@/components/admin/ExpertCard';
import { SEO } from '@/components/seo/SEO';
import { expertAvailabilityQuery, expertIndustriesQuery, expertInvitesQuery, expertSkillListQuery, expertSkillsQuery, trainerRegistryQuery } from '@/lib/trainerRegistry';
import { ServicesView } from '@/components/admin/ExpertServices';
import { FitView } from '@/components/admin/ExpertFit';
import { ApprovalsView, CapacityView } from '@/components/admin/ExpertApprovals';
import { reqQueries } from '@/lib/expertRequirementsData';
import { PartnersView } from '@/components/admin/ExpertOrganizations';
import { orgQueries } from '@/lib/expertOrganizationsData';
import { collaboration, COLLABORATION_LABEL, deleteBlock, EMPTY_FILTERS, expertError, fiDate, inQueue, matchesFilters, MODES, MODE_LABEL, profileGaps, profileStale, retentionDate, retentionDue, groupIndustries, industryGroupMap, INDUSTRY_GROUPS, REVIEW_LABEL, type Expert, type ExpertFilters, type ReviewState } from '@/lib/expertNetwork';

const db = supabase as any;
export const EXPERTS_PATH = '/admin/asiantuntijat';
const VIEWS = [['luettelo', 'Asiantuntijat'], ['hakemukset', 'Hakemukset'], ['seuranta', 'Seuranta'], ['palvelut', 'Palvelut ja vaatimukset'], ['arviot', 'Soveltuvuusarviot'], ['hyvaksynnat', 'Hyväksynnät'], ['kapasiteetti', 'Kapasiteetti'], ['kumppanit', 'Kumppaniorganisaatiot']] as const;
const field = 'h-10 rounded-md border border-input bg-background px-3 text-sm';

export default function AdminExpertsPage() {
  const { user, loading, roleLoading, isEditor } = useAuth();
  if (loading || roleLoading) return <Loader2 className="m-8 h-6 w-6 animate-spin" aria-label="Tarkistetaan käyttöoikeutta" />;
  if (!user) return <Navigate to="/admin/login" replace />;
  if (!isEditor) return <Navigate to="/admin/tuotanto" replace />;
  return <div className="ws-page ws-with-nav ws-area-experts"><WorkspaceNav /><SEO title="Asiantuntijaverkosto – KeudaPRO" description="Asiantuntijaverkosto työtilassa." path={EXPERTS_PATH} /><WorkspaceHeader title="Asiantuntijaverkosto" subtitle="Kouluttajat, valmentajat ja muut asiantuntijat: osaaminen, yhteystiedot ja yhteistyön tila." /><main className="container mx-auto space-y-6 px-4 py-8"><Network /></main></div>;
}

function Network() {
  const [params, setParams] = useSearchParams(); const refresh = useExpertRefresh();
  const registry = useQuery(trainerRegistryQuery); const skillList = useQuery(expertSkillListQuery); const skills = useQuery(expertSkillsQuery); const availability = useQuery(expertAvailabilityQuery); const invites = useQuery(expertInvitesQuery); const industries = useQuery(expertIndustriesQuery); const evidence = useQuery(reqQueries.evidence); const cards = useQuery(reqQueries.cards); const approvals = useQuery(reqQueries.approvals); const partners = useQuery(orgQueries.partners);
  const [result, setResult] = useState(''); const [skillsOpen, setSkillsOpen] = useState(false); const [industriesOpen, setIndustriesOpen] = useState(false);
  const view = VIEWS.some(([k]) => k === params.get('nakyma')) ? params.get('nakyma')! : 'luettelo';
  const set = (patch: Record<string, string>) => { const next = new URLSearchParams(params); Object.entries(patch).forEach(([k, v]) => v ? next.set(k, v) : next.delete(k)); setParams(next, { replace: true }); };
  const all = registry.data ?? []; const selected = all.find(e => e.id === params.get('asiantuntija')) ?? null;
  const open = (e: Expert, edit = false) => set({ asiantuntija: e.id, muokkaa: edit ? '1' : '' });
  const skillCount = (id: string) => (skills.data ?? []).filter(s => s.expert_id === id).length;
  const queue = all.filter(e => inQueue(e.review_state)).sort((a, b) => (a.submitted_at ?? '').localeCompare(b.submitted_at ?? ''));
  const waiting = all.filter(e => e.review_state === 'täydennettävä'); const rejected = all.filter(e => e.review_state === 'hylätty');
  const approved = all.filter(e => e.review_state === 'hyväksytty');
  const follow = { recheck: approved.filter(e => e.recheck_fields.length), gaps: approved.filter(e => e.status === 'aktiivinen' && profileGaps(e, skillCount(e.id)).length), stale: approved.filter(e => e.status === 'aktiivinen' && profileStale(e)), unfinished: all.filter(e => e.review_state === 'keskeneräinen' || e.review_state === 'täydennettävä'), due: all.filter(e => retentionDue(e)), evidence: all.filter(e => e.review_state !== 'hylätty' && (evidence.data ?? []).some(v => v.expert_id === e.id && v.state === 'tarkistamaton')) };
  const followCount = new Set(Object.values(follow).flat().map(e => e.id)).size;
  const counts: Record<string, number | null> = { luettelo: all.length, hakemukset: queue.length, seuranta: followCount, palvelut: (cards.data ?? []).filter(c => !c.archived_at).length, arviot: null, hyvaksynnat: (approvals.data ?? []).filter(a => !a.revoked_at).length, kapasiteetti: null, kumppanit: partners.data ? partners.data.length : null };
  const menu = (e: Expert) => <RowActions label={e.name} actions={[
    { key: 'open', label: 'Avaa profiilikortti', icon: Eye, onSelect: () => open(e) }, { key: 'edit', label: 'Muokkaa tietoja', icon: Pencil, onSelect: () => open(e, true) },
    { key: 'invite', label: 'Kutsu täydentämään tietoja', icon: Link2, blocked: e.review_state === 'hylätty' ? 'Hylätylle hakemukselle ei luoda kutsua' : null, onSelect: () => open(e) },
    { key: 'delete', label: 'Poista hakemus ja tiedot', icon: Trash2, destructive: true, blocked: deleteBlock(e), onSelect: async () => { if (!window.confirm(`Poistetaanko hakemus ja kaikki sen tiedot pysyvästi: ${e.name}?`)) return; const { error } = await db.rpc('exp_staff_delete', { p_id: e.id }); setResult(error ? expertError(error) : 'Hakemus poistettu.'); await refresh(); } },
  ]} />;
  const line = (e: Expert, extra?: string, action?: { label: string; onClick: () => void }) => <li key={e.id} className="flex flex-wrap items-start justify-between gap-3 py-4">
    <div className="min-w-0 flex-1 space-y-1.5"><Button variant="link" className="h-auto max-w-full whitespace-normal p-0 text-left text-base" onClick={() => open(e)}>{e.name}</Button>
      <p className="break-words text-sm">{[e.organization, e.region || 'Alue avoin', e.delivery_modes.map(m => MODE_LABEL[m]).join(', ')].filter(Boolean).join(' · ')}</p>
      <p className="break-words text-sm text-muted-foreground">{(skills.data ?? []).filter(s => s.expert_id === e.id).map(s => (skillList.data ?? []).find(k => k.id === s.skill_id)?.name).filter(Boolean).join(', ') || e.specialties || 'Osaamisalat puuttuvat'}</p>
      {extra && <p className="text-sm">{extra}</p>}<ExpertBadges expert={e} availability={availability.data ?? []} /></div>
    <div className="flex shrink-0 items-center gap-1">{action && <Button size="sm" onClick={action.onClick}>{action.label}<ArrowRight className="ml-2 h-4 w-4" /></Button>}{menu(e)}</div></li>;
  const group = (title: string, rows: Expert[], empty: string, extra?: (e: Expert) => string, action?: (e: Expert) => { label: string; onClick: () => void }) => <section><h2>{title} ({rows.length})</h2>{rows.length ? <ul className="divide-y">{rows.map(e => line(e, extra?.(e), action?.(e)))}</ul> : <p className="text-sm text-muted-foreground">{empty}</p>}</section>;

  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="Asiantuntijaverkoston näkymät" className="flex flex-wrap gap-2">{VIEWS.map(([key, label]) => <Button key={key} asChild size="sm" variant={view === key ? 'default' : 'outline'}><Link to={`${EXPERTS_PATH}${key === 'luettelo' ? '' : `?nakyma=${key}`}`} aria-current={view === key ? 'page' : undefined}>{label}{counts[key] == null ? '' : ` (${counts[key]})`}</Link></Button>)}</nav>
      <div className="flex flex-wrap gap-2"><QuickAddTrainer label="Lisää asiantuntija" title="Uusi asiantuntija" saveText="Tallenna asiantuntija" onAdded={id => { setResult('Asiantuntija tallennettu verkostoon hyväksyttynä. Täydennä osaamistiedot profiilikortilla.'); set({ asiantuntija: id, muokkaa: '1' }); }} /><Button variant="outline" onClick={() => setSkillsOpen(true)}><Tags className="mr-2 h-4 w-4" />Osaamisalat</Button><Button variant="outline" onClick={() => setIndustriesOpen(true)}><Factory className="mr-2 h-4 w-4" />Toimialat</Button><Button variant="outline" size="icon" aria-label="Päivitä asiantuntijaverkosto" title="Päivitä asiantuntijaverkosto" onClick={() => refresh()}><RefreshCw className="h-4 w-4" /></Button></div>
    </div>
    {result && <p role="status" className="text-sm">{result}</p>}
    {registry.isPending ? <Loader2 className="h-5 w-5 animate-spin" aria-label="Ladataan asiantuntijoita" /> : registry.isError || skills.isError || skillList.isError || availability.isError ? <p role="alert" className="text-destructive">Asiantuntijaverkostoa ei voitu lukea. Päivitä näkymä ja yritä uudelleen.</p>
      : view === 'palvelut' ? <ServicesView /> : view === 'arviot' ? <FitView experts={all} skills={skills.data ?? []} skillNames={Object.fromEntries((skillList.data ?? []).map(s => [s.id, s.name]))} /> : view === 'hyvaksynnat' ? <ApprovalsView experts={all} /> : view === 'kapasiteetti' ? <CapacityView experts={all} availability={availability.data ?? []} /> : view === 'kumppanit' ? <PartnersView experts={all} />
      : view === 'luettelo' ? <Directory all={all} line={line} skillList={skillList.data ?? []} industryList={(industries.data ?? []).map(i => i.name)} ctx={{ industryGroups: industryGroupMap(industries.data ?? []), skills: skills.data ?? [], skillNames: Object.fromEntries((skillList.data ?? []).map(s => [s.id, s.name])), availability: availability.data ?? [] }} />
      : view === 'hakemukset' ? <div className="space-y-6">
        {group('Käsiteltävät hakemukset', queue, 'Ei käsiteltäviä hakemuksia.', e => `${REVIEW_LABEL[e.review_state as ReviewState]} · lähetetty ${fiDate(e.submitted_at)}${all.some(o => o.id !== e.id && !!e.email && o.email?.toLowerCase() === e.email.toLowerCase()) ? ' · Sama sähköposti on jo toisella henkilöllä: tarkista kaksoiskappale' : ''}`, e => ({ label: e.review_state === 'saapunut' ? 'Avaa ja ota tarkistukseen' : 'Avaa ja tee päätös', onClick: () => open(e) }))}
        {group('Odottaa hakijan täydennystä', waiting, 'Ei täydennettäviä hakemuksia.', e => `Täydennyspyyntö ${fiDate(e.review_changed_at)}: ${e.review_note ?? ''}`)}
        {group('Hylätyt hakemukset', rejected, 'Ei hylättyjä hakemuksia.', e => `Hylätty ${fiDate(e.review_changed_at)} · tiedot poistettava ${fiDate(retentionDate(e))}`)}
      </div>
      : <div className="space-y-6">
        {group('Osaaminen tarkistettava uudelleen', follow.recheck, 'Ei tarkistettavia osaamismuutoksia.', e => `Muuttunut ${fiDate(e.recheck_since)}: ${e.recheck_fields.join(', ')}`, e => ({ label: 'Avaa ja varmenna', onClick: () => open(e) }))}
        {group('Näyttö odottaa varmennusta', follow.evidence, 'Ei tarkistamatonta näyttöä.', e => `${(evidence.data ?? []).filter(v => v.expert_id === e.id && v.state === 'tarkistamaton').length} todistetta toimitettu, tarkistamatta`, e => ({ label: 'Avaa ja tarkista näyttö', onClick: () => open(e) }))}
        {group('Keskeneräiset profiilit', follow.gaps, 'Kaikilla aktiivisilla asiantuntijoilla on perustiedot.', e => `Puuttuu: ${profileGaps(e, skillCount(e.id)).join(', ')}`, e => ({ label: 'Avaa ja kutsu täydentämään', onClick: () => open(e) }))}
        {group('Vanhentuneet profiilit (yli 12 kk päivittämättä)', follow.stale, 'Ei vanhentuneita profiileja.', e => `Päivitetty viimeksi ${fiDate(e.profile_confirmed_at ?? e.created_at)}`, e => ({ label: 'Avaa ja kutsu päivittämään', onClick: () => open(e) }))}
        {group('Keskeneräiset hakemukset', follow.unfinished, 'Ei keskeneräisiä hakemuksia.', e => `${REVIEW_LABEL[e.review_state as ReviewState]} · tiedot poistettava ${fiDate(retentionDate(e))}`)}
        {group('Säilytysaika päättynyt: poistettavat', follow.due, 'Ei poistettavia tietoja.', e => `Säilytysaika päättyi ${fiDate(retentionDate(e))}`, e => ({ label: 'Avaa ja poista', onClick: () => open(e) }))}
      </div>}
    <Dialog open={!!selected} onOpenChange={next => { if (!next) set({ asiantuntija: '', muokkaa: '' }); }}><DialogContent className="ws-dialog ws-area-experts max-h-[90dvh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{selected?.name}</DialogTitle><DialogDescription>Asiantuntijan profiilikortti</DialogDescription></DialogHeader>
      {selected && <ExpertCard key={`${selected.id}-${params.get('muokkaa') ?? ''}`} expert={selected} startEditing={params.get('muokkaa') === '1'} skills={skills.data ?? []} skillList={skillList.data ?? []} availability={availability.data ?? []} invites={invites.data ?? []} onClose={() => set({ asiantuntija: '', muokkaa: '' })} />}</DialogContent></Dialog>
    <SkillAreas open={skillsOpen} onOpenChange={setSkillsOpen} list={skillList.data ?? []} />
    <SkillAreas open={industriesOpen} onOpenChange={setIndustriesOpen} list={industries.data ?? []} kind="industry" inUse={name => all.some(e => (e.industry_tags ?? []).includes(name))} />
  </>;
}

function Directory({ all, line, skillList, industryList, ctx }: { all: Expert[]; line: (e: Expert) => JSX.Element; skillList: { id: string; name: string }[]; industryList: string[]; ctx: Parameters<typeof matchesFilters>[2] }) {
  const [params, setParams] = useSearchParams();
  const f: ExpertFilters = { search: params.get('haku') ?? '', skill: params.get('osaamisala') ?? '', industry: params.get('toimiala') ?? '', industryGroup: params.get('toimialaryhma') ?? '', kind: params.get('tyyppi') ?? '', mode: params.get('toteutus') ?? '', region: params.get('alue') ?? '', state: params.get('tila') ?? EMPTY_FILTERS.state, availability: params.get('saatavuus') ?? '' };
  const set = (key: string, value: string) => { const next = new URLSearchParams(params); if (value || key === 'tila') next.set(key, value || 'kaikki'); else next.delete(key); setParams(next, { replace: true }); };
  const rows = all.filter(e => matchesFilters(e, { ...f, state: f.state === 'kaikki' ? '' : f.state }, ctx));
  return <>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Input aria-label="Osaamishaku" placeholder="Hae osaamisella, nimellä tai toimialalla" className="sm:col-span-2" value={f.search} onChange={e => set('haku', e.target.value)} />
      <select aria-label="Osaamisala" className={field} value={f.skill} onChange={e => set('osaamisala', e.target.value)}><option value="">Kaikki osaamisalat</option>{skillList.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <select aria-label="Toimiala" className={field} value={f.industryGroup ? `ryhma:${f.industryGroup}` : f.industry ?? ''} onChange={e => { const v = e.target.value; const next = new URLSearchParams(params); next.delete('toimiala'); next.delete('toimialaryhma'); if (v.startsWith('ryhma:')) next.set('toimialaryhma', v.slice(6)); else if (v) next.set('toimiala', v); setParams(next, { replace: true }); }}><option value="">Kaikki toimialat</option>{groupIndustries(industryList, ctx.industryGroups ?? {}).map(g => <optgroup key={g.group} label={g.group}><option value={`ryhma:${g.group}`}>{g.group} – kaikki</option>{g.names.map(name => <option key={name} value={name}>{name}</option>)}</optgroup>)}</select>
      <select aria-label="Yhteistyön tila" className={field} value={f.state} onChange={e => set('tila', e.target.value)}><option value="aktiivinen">Aktiiviset</option><option value="passiivinen">Passiiviset</option><option value="hakemus">Hakemus käsittelyssä</option><option value="hylätty">Hylätyt</option><option value="kaikki">Kaikki tilat</option></select>
      <select aria-label="Asiantuntijatyyppi" className={field} value={f.kind} onChange={e => set('tyyppi', e.target.value)}><option value="">Sisäiset ja ulkoiset</option><option value="sisäinen">Sisäiset</option><option value="ulkoinen">Ulkoiset</option></select>
      <select aria-label="Toteutustapa" className={field} value={f.mode} onChange={e => set('toteutus', e.target.value)}><option value="">Kaikki toteutustavat</option>{MODES.map(m => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}</select>
      <Input aria-label="Alue" placeholder="Alue" value={f.region} onChange={e => set('alue', e.target.value)} />
      <select aria-label="Saatavuus" className={field} value={f.availability} onChange={e => set('saatavuus', e.target.value)}><option value="">Kaikki saatavuudet</option><option value="käytettävissä">Käytettävissä nyt</option><option value="estynyt">Ei käytettävissä nyt</option><option value="ei ilmoitettu">Saatavuutta ei ilmoitettu</option><option value="avoin">Kiinnostunut uusista tehtävistä</option></select>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2"><p role="status" className="text-sm text-muted-foreground">{rows.length} / {all.length} asiantuntijaa</p><ListExport title="Asiantuntijat" headers={['Nimi', 'Organisaatio', 'Tyyppi', 'Alue', 'Toteutustavat', 'Kielet', 'Osaamisalat', 'Toimialat', 'Erityisosaaminen', 'Yhteistyön tila', 'Sähköposti', 'Puhelin']} criteria={`Haun ja rajauksen asiantuntijat: ${rows.length} / ${all.length}.`} rows={() => rows.map(e => [e.name, e.organization ?? '', e.kind, e.region, e.delivery_modes.map(m => MODE_LABEL[m]).join(', '), e.languages.join(', '), ctx.skills.filter(s => s.expert_id === e.id).map(s => ctx.skillNames[s.skill_id]).filter(Boolean).join(', '), (e.industry_tags ?? []).join(', '), e.specialties ?? '', COLLABORATION_LABEL[collaboration(e)], e.email ?? '', e.phone ?? ''])} /></div>
    {!rows.length ? <p className="border-y py-8 text-muted-foreground">{all.length ? 'Hakua vastaavia asiantuntijoita ei löytynyt. Kokeile väljempää hakua tai valitse Kaikki tilat.' : 'Asiantuntijaverkostossa ei ole vielä henkilöitä. Aloita painikkeesta Lisää asiantuntija.'}</p> : <ul className="divide-y border-y">{rows.map(e => line(e))}</ul>}
  </>;
}

/** The shared lists that profiles and the search use: skill areas, and industries when `kind` is `industry`. */
function SkillAreas({ open, onOpenChange, list, kind, inUse }: { open: boolean; onOpenChange: (open: boolean) => void; list: { id: string; name: string; group_name?: string }[]; kind?: 'industry'; inUse?: (name: string) => boolean }) {
  const table = kind ? 'exp_industries' : 'exp_skills';
  const T = kind ? { title: 'Toimialat', intro: 'Asiantuntijat valitsevat toimialansa tästä listasta profiilissa ja hakulomakkeella, ja luettelon suodatin käyttää samoja nimiä.', add: 'Lisää toimiala', aria: 'Uuden toimialan nimi', ph: 'Esimerkiksi Rakentaminen', dup: 'Samanniminen toimiala on jo listalla.', none: 'Listalla ei ole vielä toimialoja.', one: 'toimiala', used: 'Toimiala on valittuna jonkun profiilissa, joten sitä ei poisteta.' }
    : { title: 'Osaamisalat', intro: 'Asiantuntijat valitsevat osaamisensa tästä listasta, ja osaamishaku käyttää samoja nimiä.', add: 'Lisää osaamisala', aria: 'Uuden osaamisalan nimi', ph: 'Esimerkiksi Tekoäly työssä', dup: 'Samanniminen osaamisala on jo listalla.', none: 'Listalla ei ole vielä osaamisaloja.', one: 'osaamisala', used: 'Osaamisala on käytössä jonkun profiilissa, joten sitä ei voi poistaa.' };
  const refresh = useExpertRefresh(); const [name, setName] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [group, setGroup] = useState<string>('Muut toimialat');
  const groupSelect = 'h-10 rounded-md border border-input bg-background px-2 text-sm';
  const shown = kind ? groupIndustries(list.map(s => s.name), industryGroupMap(list)).flatMap(g => g.names.map(n => list.find(s => s.name === n)!)) : list;
  return <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="ws-dialog ws-area-experts max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{T.title}</DialogTitle><DialogDescription>{T.intro}</DialogDescription></DialogHeader>
    <form className="flex flex-wrap gap-2" onSubmit={async e => { e.preventDefault(); if (!name.trim()) return; setBusy(true); const { error: failure } = await db.from(table).insert(kind ? { name: name.trim(), group_name: group } : { name: name.trim() }); setBusy(false); setError(failure ? (String(failure.code) === '23505' ? T.dup : 'Tallennus ei onnistunut.') : ''); if (!failure) setName(''); await refresh(); }}>
      <Input aria-label={T.aria} className="min-w-0 flex-1" maxLength={80} placeholder={T.ph} value={name} onChange={e => setName(e.target.value)} />{kind && <select aria-label="Uuden toimialan päätoimiala" className={groupSelect} value={group} onChange={e => setGroup(e.target.value)}>{INDUSTRY_GROUPS.map(g => <option key={g} value={g}>{g}</option>)}</select>}<Button type="submit" disabled={busy || !name.trim()}><Plus className="mr-2 h-4 w-4" />{T.add}</Button></form>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!list.length ? <p className="text-sm text-muted-foreground">{T.none}</p> : <ul className="divide-y rounded-md border">{shown.map(s => <li key={s.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm"><span className="min-w-0 flex-1 break-words">{s.name}</span>{kind && <select aria-label={`Päätoimiala: ${s.name}`} className={`${groupSelect} h-8 shrink-0 text-xs`} disabled={busy} value={s.group_name ?? 'Muut toimialat'} onChange={async e => { setBusy(true); const { error: failure } = await db.from(table).update({ group_name: e.target.value }).eq('id', s.id); setBusy(false); setError(failure ? 'Päätoimialan vaihto ei onnistunut.' : ''); await refresh(); }}>{INDUSTRY_GROUPS.map(g => <option key={g} value={g}>{g}</option>)}</select>}<Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label={`Poista ${T.one} ${s.name}`} disabled={busy} onClick={async () => { if (inUse?.(s.name)) { setError(T.used); return; } if (!window.confirm(`Poistetaanko ${T.one} ${s.name}?`)) return; setBusy(true); const { error: failure } = await db.from(table).delete().eq('id', s.id); setBusy(false); setError(failure ? T.used : ''); await refresh(); }}><Trash2 className="h-4 w-4" /></Button></li>)}</ul>}
  </DialogContent></Dialog>;
}
