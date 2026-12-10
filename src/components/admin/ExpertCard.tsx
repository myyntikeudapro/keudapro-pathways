import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Link2, Pencil, Save, ShieldCheck, Trash2, UserCheck, UserMinus, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/hooks/useAuth';
import { useStaffProfiles } from '@/components/admin/WorkspacePerson';
import { AvailabilityEditor } from '@/components/experts/AvailabilityEditor';
import { cleanForm, ExpertBasicFields, ExpertSkillFields } from '@/components/experts/ExpertFields';
import { availabilityNow, COLLABORATION_LABEL, collaboration, deleteBlock, expertError, fiDate, inviteUrl, LEVEL_LABEL, MODE_LABEL, PORTAL_PATH, profileGaps, profileStale, retentionDate, REVIEW_ACTIONS, REVIEW_LABEL, reviewActions, toForm, type Availability, type Expert, type ExpertSkill, type ReviewAction, type ReviewState, industryGroupMap } from '@/lib/expertNetwork';
import { expertIndustriesQuery, openInvite, type ExpertInvite } from '@/lib/trainerRegistry';
import { ExpertServiceFit, StaffEvidence } from '@/components/admin/ExpertEvidencePanel';
import { reqQueries } from '@/lib/expertRequirementsData';
import { ExpertAffiliations } from '@/components/admin/ExpertOrganizations';
import { ORG_KEYS } from '@/lib/expertOrganizationsData';

const db = supabase as any;
export const EXPERT_KEYS = ['registered_trainers', 'expert_skills', 'expert_availability', 'expert_invites', 'expert_skill_list', 'expert_industries', ...Object.values(reqQueries).map(q => q.queryKey[0]), ...ORG_KEYS];
export function useExpertRefresh() { const qc = useQueryClient(); return () => Promise.all(EXPERT_KEYS.map(k => qc.invalidateQueries({ queryKey: [k] }))); }

export function ExpertBadges({ expert, availability }: { expert: Expert; availability: Availability[] }) {
  const state = collaboration(expert); const now = availabilityNow(availability.filter(a => a.expert_id === expert.id));
  return <div className="flex flex-wrap gap-1.5">
    <Badge variant={state === 'aktiivinen' ? 'default' : 'outline'}>{state === 'hakemus' ? (expert.review_state === 'keskeneräinen' ? REVIEW_LABEL.keskeneräinen : `Hakemus: ${REVIEW_LABEL[expert.review_state as ReviewState].toLocaleLowerCase('fi')}`) : COLLABORATION_LABEL[state]}</Badge>
    <Badge variant="outline">{expert.kind === 'sisäinen' ? 'Sisäinen' : 'Ulkoinen'}</Badge>
    {now !== 'ei ilmoitettu' && <Badge variant="outline">{now === 'estynyt' ? 'Ei käytettävissä nyt' : 'Käytettävissä nyt'}</Badge>}
    {expert.recheck_fields.length > 0 && <Badge variant="outline" className="border-ws-bronze/60 bg-ws-bronze-light">Osaaminen tarkistettava</Badge>}
  </div>;
}

function Row({ title, children }: { title: string; children: ReactNode }) { return <div><dt className="text-xs text-muted-foreground">{title}</dt><dd className="whitespace-pre-line break-words text-sm">{children || 'Ei annettu'}</dd></div>; }

/** One expert's profile card: profile, application handling, verification, invitation, availability, admin-only commercial terms and retention. */
export function ExpertCard({ expert, skills, skillList, availability, invites, onClose, startEditing }: { expert: Expert; skills: ExpertSkill[]; skillList: { id: string; name: string }[]; availability: Availability[]; invites: ExpertInvite[]; onClose: () => void; startEditing?: boolean }) {
  const { isAdmin } = useAuth(); const refresh = useExpertRefresh(); const staff = useStaffProfiles(); const industries = useQuery(expertIndustriesQuery);
  const own = skills.filter(s => s.expert_id === expert.id); const names = Object.fromEntries(skillList.map(s => [s.id, s.name])); const periods = availability.filter(a => a.expert_id === expert.id);
  const [editing, setEditing] = useState(!!startEditing); const [form, setForm] = useState(() => toForm(expert, own));
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [result, setResult] = useState('');
  const [action, setAction] = useState<ReviewAction | null>(null); const [note, setNote] = useState(''); const [verifyNote, setVerifyNote] = useState(''); const [link, setLink] = useState(''); const [copied, setCopied] = useState(false);
  const run = async (work: () => PromiseLike<{ error: unknown; data?: unknown }>, done: string, after?: (data: unknown) => void) => {
    setBusy(true); setError(''); setResult('');
    try { const { error: failure, data } = await work(); if (failure) throw failure; after?.(data); await refresh(); setResult(done); return true; } catch (e) { setError(expertError(e)); await refresh(); return false; } finally { setBusy(false); }
  };
  const invite = openInvite(invites, expert.id); const linked = !!expert.portal_user_id || !!expert.user_id; const removal = retentionDate(expert); const gaps = profileGaps(expert, own.length);
  const staffName = (id: string | null) => (id && staff[id]?.display_name) || 'työtilan käyttäjä';
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); setError('Kopiointi ei onnistunut. Valitse linkki ja kopioi se käsin.'); } };

  if (editing) return <form className="space-y-5" onSubmit={async e => { e.preventDefault(); const f = cleanForm(form); if (await run(() => db.rpc('exp_staff_save', { p_id: expert.id, p_updated_at: expert.updated_at, p: f }), 'Tiedot tallennettu.')) setEditing(false); }}>
    <section><h3>Perustiedot ja toteutus</h3><ExpertBasicFields staff idPrefix="staff-expert" value={form} onChange={setForm} /></section>
    <section><h3>Osaaminen ja kokemus</h3><ExpertSkillFields idPrefix="staff-expert" value={form} onChange={setForm} skillList={skillList} industryList={(industries.data ?? []).map(i => i.name)} industryGroups={industryGroupMap(industries.data ?? [])} /></section>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}><Save className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : 'Tallenna muutokset'}</Button><Button type="button" variant="ghost" disabled={busy} onClick={() => { setEditing(false); setForm(toForm(expert, own)); }}>Peruuta</Button></div>
  </form>;

  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><ExpertBadges expert={expert} availability={availability} /><Button variant="outline" size="sm" onClick={() => { setForm(toForm(expert, own)); setEditing(true); }}><Pencil className="mr-2 h-4 w-4" />Muokkaa tietoja</Button></div>
    {result && <p role="status" className="text-sm">{result}</p>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}

    {expert.review_state !== 'hyväksytty' && <section><h3>Hakemuksen käsittely</h3>
      <dl className="grid gap-3 sm:grid-cols-2"><Row title="Tila">{REVIEW_LABEL[expert.review_state as ReviewState]}</Row><Row title="Hakemus lähetetty">{fiDate(expert.submitted_at) || 'Ei vielä lähetetty'}</Row>{expert.review_note && <div className="sm:col-span-2"><Row title={expert.review_state === 'hylätty' ? 'Hylkäyksen perustelu' : 'Viimeisin täydennyspyyntö'}>{expert.review_note}</Row></div>}</dl>
      {expert.review_state === 'keskeneräinen' && <p className="mt-2 text-sm text-muted-foreground">Hakija ei ole vielä lähettänyt hakemustaan, joten sitä ei voi käsitellä.</p>}
      {expert.review_state === 'täydennettävä' && <p className="mt-2 text-sm text-muted-foreground">Odottaa hakijan täydennystä. Hakemus palaa jonoon, kun hakija lähettää sen uudelleen.</p>}
      {!action ? <div className="mt-3 flex flex-wrap gap-2">{reviewActions(expert.review_state).map(a => <Button key={a} size="sm" variant={a === 'approve' || a === 'take' ? 'default' : 'outline'} disabled={busy} onClick={() => REVIEW_ACTIONS[a].note ? (setAction(a), setNote('')) : run(() => db.rpc('exp_staff_review', { p_id: expert.id, p_updated_at: expert.updated_at, p_action: a, p_note: null }), a === 'approve' ? 'Hyväksytty verkostoon. Henkilö on nyt valittavissa koulutuksille.' : 'Hakemuksen tila päivitetty.')}>{a === 'approve' && <Check className="mr-2 h-4 w-4" />}{REVIEW_ACTIONS[a].label}</Button>)}</div>
        : <form className="mt-3 space-y-2" onSubmit={async e => { e.preventDefault(); if (await run(() => db.rpc('exp_staff_review', { p_id: expert.id, p_updated_at: expert.updated_at, p_action: action, p_note: note }), action === 'request' ? 'Täydennyspyyntö tallennettu. Hakija näkee perustelun portaalissa.' : 'Hakemus hylätty.')) setAction(null); }}>
          <Label htmlFor="review-note">{action === 'request' ? 'Mitä hakijan pitää täydentää? *' : 'Hylkäyksen perustelu *'}</Label><Textarea id="review-note" required maxLength={1000} rows={3} value={note} onChange={e => setNote(e.target.value)} /><p className="text-xs text-muted-foreground">Hakija näkee tämän tekstin omassa portaalissaan.</p>
          <div className="flex flex-wrap gap-2"><Button type="submit" size="sm" disabled={busy || !note.trim()}>{busy ? 'Tallennetaan…' : REVIEW_ACTIONS[action].label}</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setAction(null)}>Peruuta</Button></div></form>}
    </section>}

    <section><h3>Perustiedot</h3><dl className="grid gap-3 sm:grid-cols-2"><Row title="Sähköposti">{expert.email}</Row><Row title="Puhelin">{expert.phone}</Row><Row title="Yritys tai yhteistyöorganisaatio">{expert.organization}</Row><Row title="Alueet">{expert.region}</Row><Row title="Toteutustavat">{expert.delivery_modes.map(m => MODE_LABEL[m]).join(', ')}</Row><Row title="Kielet">{expert.languages.join(', ')}</Row><Row title="Kapasiteetti">{expert.capacity_note}</Row><Row title="Kiinnostus uusiin tehtäviin">{expert.open_to_work ? 'Kiinnostunut' : 'Ei juuri nyt'}</Row><Row title="Tietolähde">{expert.source === 'hakemus' ? 'Oma hakemus' : 'KeudaPROn lisäämä'}</Row><Row title="Tiedot päivitetty">{fiDate(expert.profile_confirmed_at ?? expert.created_at)}{expert.review_state === 'hyväksytty' && profileStale(expert) ? ' · yli 12 kk sitten' : ''}</Row></dl>
      {expert.review_state === 'hyväksytty' && gaps.length > 0 && <p className="mt-2 text-sm">Profiilista puuttuu: {gaps.join(', ')}.</p>}</section>

    <section><h3>Osaaminen ja kokemus</h3>
      {own.length ? <ul className="mb-3 flex flex-wrap gap-1.5">{own.map(s => <li key={s.skill_id}><Badge variant="secondary">{names[s.skill_id] ?? 'Osaamisala'} · {LEVEL_LABEL[s.level]}</Badge></li>)}</ul> : <p className="mb-3 text-sm text-muted-foreground">Ei valittuja osaamisaloja.</p>}
      <dl className="grid gap-3"><Row title="Erityisosaaminen">{expert.specialties}</Row><Row title="Tutkinnot ja pätevyydet">{expert.qualifications}</Row><Row title="Koulutus- ja valmennuskokemus">{expert.experience}</Row><Row title="Toimialat">{(expert.industry_tags ?? []).join(', ')}</Row><Row title="Toimialakokemuksen kuvaus">{expert.industries}</Row><Row title="Kohderyhmät">{expert.audiences}</Row></dl></section>

    <section><h3>Organisaatiosuhteet</h3><ExpertAffiliations expert={expert} /></section>

    <section><h3>Osaamisnäyttö</h3><StaffEvidence expert={expert} /></section>

    <section><h3>Palvelut ja hyväksynnät</h3><ExpertServiceFit expert={expert} /></section>

    {expert.review_state === 'hyväksytty' && <section><h3>Osaamisen varmennus</h3>
      <p className="text-sm">{expert.verified_at ? `Varmennettu ${fiDate(expert.verified_at)} (${staffName(expert.verified_by)})${expert.verification_note ? `: ${expert.verification_note}` : ''}` : 'Osaamista ei ole vielä varmennettu.'}</p>
      {expert.recheck_fields.length > 0 && <p className="mt-2 rounded-md border border-ws-bronze/40 bg-ws-bronze-light p-2 text-sm"><strong>Tarkistettava uudelleen:</strong> asiantuntija muutti {fiDate(expert.recheck_since)} tietoja: {expert.recheck_fields.join(', ')}. Hyväksyntä ja muu profiili ovat voimassa.</p>}
      <form className="mt-3 space-y-2" onSubmit={async e => { e.preventDefault(); if (await run(() => db.rpc('exp_staff_verify', { p_id: expert.id, p_updated_at: expert.updated_at, p_note: verifyNote }), 'Osaaminen merkitty varmennetuksi.')) setVerifyNote(''); }}>
        <Label htmlFor="verify-note">Miten osaaminen varmennettiin</Label><Input id="verify-note" maxLength={500} placeholder="Esimerkiksi todistukset nähty tai referenssi tarkistettu" value={verifyNote} onChange={e => setVerifyNote(e.target.value)} />
        <Button type="submit" size="sm" variant="outline" disabled={busy}><ShieldCheck className="mr-2 h-4 w-4" />Merkitse osaaminen varmennetuksi</Button></form></section>}

    <section><h3>Saatavuus</h3>
      {expert.review_state === 'hyväksytty' ? <AvailabilityEditor idPrefix="staff-availability" rows={periods}
        onAdd={async row => { const { error: failure } = await db.from('exp_availability').insert({ expert_id: expert.id, kind: row.kind, starts_at: row.starts_at, ends_at: row.ends_at, note: row.note.trim() || null }); if (failure) throw new Error(expertError(failure)); await refresh(); }}
        onRemove={async id => { const { error: failure } = await db.from('exp_availability').delete().eq('id', id); if (failure) throw new Error(expertError(failure)); await refresh(); }} />
        : <p className="text-sm text-muted-foreground">Saatavuus tulee käyttöön, kun henkilö on hyväksytty verkostoon.</p>}</section>

    <section><h3>Kutsu täydentämään tietoja</h3>
      {linked ? <div className="space-y-2 text-sm"><p>Henkilöllä on jo kirjautumistunnus. Lähetä hänelle portaalin osoite, niin hän voi päivittää omat tietonsa.</p><div className="flex flex-wrap gap-2"><Input readOnly aria-label="Portaalin osoite" className="min-w-0 flex-1" value={`${window.location.origin}${PORTAL_PATH}/profiili`} onFocus={e => e.target.select()} /><Button type="button" variant="outline" onClick={() => copy(`${window.location.origin}${PORTAL_PATH}/profiili`)}><Copy className="mr-2 h-4 w-4" />{copied ? 'Kopioitu' : 'Kopioi osoite'}</Button></div></div>
        : expert.review_state === 'hylätty' ? <p className="text-sm text-muted-foreground">Hylätylle hakemukselle ei luoda kutsua.</p>
        : <div className="space-y-2 text-sm">
          <p>Kutsulinkillä henkilö luo oman tunnuksen ja liittää sen tähän profiiliin. Linkki toimii kerran ja vanhenee 14 päivässä. Tunnusta ei koskaan liitetä pelkän sähköpostiosoitteen perusteella.</p>
          {invite && !link && <p>Avoin kutsu luotu {fiDate(invite.created_at)}, voimassa {fiDate(invite.expires_at)} asti. Linkkiä ei voi näyttää uudelleen: luo tarvittaessa uusi, jolloin vanha lakkaa toimimasta.</p>}
          {link && <div className="space-y-2"><div className="flex flex-wrap gap-2"><Input readOnly aria-label="Kutsulinkki" className="min-w-0 flex-1" value={link} onFocus={e => e.target.select()} /><Button type="button" variant="outline" onClick={() => copy(link)}><Copy className="mr-2 h-4 w-4" />{copied ? 'Kopioitu' : 'Kopioi linkki'}</Button></div><p className="rounded-md border border-ws-bronze/40 bg-ws-bronze-light p-2">Sähköpostia ei lähetetä vielä. Kopioi linkki ja toimita se henkilölle itse. Automaattinen lähetys kytketään päälle vasta julkaisun yhteydessä.</p></div>}
          <div className="flex flex-wrap gap-2"><Button type="button" size="sm" disabled={busy} onClick={() => { setCopied(false); run(() => db.rpc('exp_staff_invite', { p_id: expert.id }), 'Kutsulinkki luotu.', data => setLink(inviteUrl(window.location.origin, String(data)))); }}><Link2 className="mr-2 h-4 w-4" />{invite ? 'Luo uusi kutsulinkki' : 'Luo kutsulinkki'}</Button>{invite && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => run(() => db.rpc('exp_staff_invite_revoke', { p_id: expert.id }), 'Kutsu peruttu.', () => setLink(''))}><X className="mr-2 h-4 w-4" />Peru kutsu</Button>}</div>
        </div>}</section>

    {isAdmin && <CommercialTerms expertId={expert.id} />}

    <section><h3>Jäsenyys ja säilytys</h3>
      <div className="space-y-2 text-sm">
        {expert.review_state === 'hyväksytty' ? <><p>{expert.status === 'aktiivinen' ? 'Aktiivinen jäsen: valittavissa myynnin ja tuotannon kouluttajavalinnoissa.' : 'Passiivinen jäsen: ei näy kouluttajavalinnoissa. Jo nimetyt koulutukset säilyvät.'}</p>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => { if (window.confirm(`${expert.status === 'aktiivinen' ? 'Merkitäänkö passiiviseksi' : 'Palautetaanko aktiiviseksi'}: ${expert.name}?`)) run(() => db.rpc('exp_staff_set_status', { p_id: expert.id, p_updated_at: expert.updated_at, p_status: expert.status === 'aktiivinen' ? 'passiivinen' : 'aktiivinen' }), 'Jäsenyyden tila päivitetty.'); }}>{expert.status === 'aktiivinen' ? <><UserMinus className="mr-2 h-4 w-4" />Merkitse passiiviseksi</> : <><UserCheck className="mr-2 h-4 w-4" />Palauta aktiiviseksi</>}</Button></>
          : <><p>{removal ? `Säilytysaika päättyy ${fiDate(removal)}${removal <= new Date() ? ': tiedot pitää poistaa' : ''}. Hylätyt hakemukset säilytetään 6 kuukautta ja keskeneräiset 12 kuukautta. Poisto tehdään käsin.` : 'Käsittelyssä olevalla hakemuksella ei ole poistopäivää.'}</p>
            <Button size="sm" variant="outline" className="text-destructive" disabled={busy || !!deleteBlock(expert)} onClick={async () => { if (window.confirm(`Poistetaanko hakemus ja kaikki sen tiedot pysyvästi: ${expert.name}?`) && await run(() => db.rpc('exp_staff_delete', { p_id: expert.id }), 'Hakemus poistettu.')) onClose(); }}><Trash2 className="mr-2 h-4 w-4" />Poista hakemus ja tiedot</Button></>}
      </div></section>
  </div>;
}

type Terms = { id: string; day_rate: number | null; hour_rate: number | null; contract_ref: string | null; valid_from: string | null; valid_to: string | null; note: string | null };
const euro = (v: number | null) => v == null ? '' : new Intl.NumberFormat('fi-FI', { style: 'currency', currency: 'EUR' }).format(v);
/** Internal commercial terms: only site admins can read or write them, and they never reach the expert portal. */
function CommercialTerms({ expertId }: { expertId: string }) {
  const qc = useQueryClient(); const key = ['expert_commercial', expertId];
  const query = useQuery({ queryKey: key, queryFn: async () => { const { data, error } = await db.from('exp_commercial_terms').select('id,day_rate,hour_rate,contract_ref,valid_from,valid_to,note').eq('expert_id', expertId).order('created_at', { ascending: false }).limit(50); if (error) throw error; return data as Terms[]; } });
  const [f, setF] = useState({ day_rate: '', hour_rate: '', contract_ref: '', valid_from: '', valid_to: '', note: '' }); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const num = (v: string) => v.trim() === '' ? null : Number(v.replace(',', '.'));
  return <section><h3>Kaupalliset tiedot (vain pääkäyttäjät)</h3>
    {query.isError ? <p role="alert" className="text-sm text-destructive">Kaupallisia tietoja ei voitu lukea.</p> : !query.data?.length ? <p className="text-sm text-muted-foreground">Ei kaupallisia tietoja.</p> : <ul className="mb-3 divide-y rounded-md border">{query.data.map(t => <li key={t.id} className="flex items-start justify-between gap-3 px-3 py-2 text-sm"><div className="min-w-0 break-words"><p>{[t.day_rate != null && `${euro(t.day_rate)} / päivä`, t.hour_rate != null && `${euro(t.hour_rate)} / tunti`, t.contract_ref && `Sopimus ${t.contract_ref}`].filter(Boolean).join(' · ') || 'Ei hintatietoja'}</p><p className="text-muted-foreground">{[t.valid_from && `alkaen ${fiDate(t.valid_from)}`, t.valid_to && `${fiDate(t.valid_to)} asti`, t.note].filter(Boolean).join(' · ')}</p></div><Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label="Poista kaupallinen tieto" disabled={busy} onClick={async () => { if (!window.confirm('Poistetaanko kaupallinen tieto?')) return; setBusy(true); const { error: e } = await db.from('exp_commercial_terms').delete().eq('id', t.id); setBusy(false); setError(e ? 'Poisto ei onnistunut.' : ''); qc.invalidateQueries({ queryKey: key }); }}><Trash2 className="h-4 w-4" /></Button></li>)}</ul>}
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={async e => { e.preventDefault(); e.stopPropagation(); const day = num(f.day_rate), hour = num(f.hour_rate); if ([day, hour].some(v => v != null && (!Number.isFinite(v) || v < 0)) || (day == null && hour == null && !f.contract_ref.trim() && !f.note.trim())) { setError('Anna päivä- tai tuntihinta, sopimusviite tai lisätieto. Hinnan pitää olla luku.'); return; } setBusy(true); const { error: failure } = await db.from('exp_commercial_terms').insert({ expert_id: expertId, day_rate: day, hour_rate: hour, contract_ref: f.contract_ref.trim() || null, valid_from: f.valid_from || null, valid_to: f.valid_to || null, note: f.note.trim() || null }); setBusy(false); if (failure) { setError('Tallennus ei onnistunut. Vain pääkäyttäjä voi tallentaa kaupallisia tietoja.'); return; } setError(''); setF({ day_rate: '', hour_rate: '', contract_ref: '', valid_from: '', valid_to: '', note: '' }); qc.invalidateQueries({ queryKey: key }); }}>
      {([['day_rate', 'Päivähinta (€, alv 0 %)', 'text'], ['hour_rate', 'Tuntihinta (€, alv 0 %)', 'text'], ['contract_ref', 'Sopimusviite', 'text'], ['note', 'Lisätieto', 'text'], ['valid_from', 'Voimassa alkaen', 'date'], ['valid_to', 'Voimassa asti', 'date']] as const).map(([k, label, type]) => <div key={k} className="space-y-1.5"><Label htmlFor={`terms-${k}`}>{label}</Label><Input id={`terms-${k}`} type={type} inputMode={k.endsWith('rate') ? 'decimal' : undefined} maxLength={200} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></div>)}
      {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2"><Button type="submit" size="sm" variant="outline" disabled={busy}><Save className="mr-2 h-4 w-4" />Tallenna kaupallinen tieto</Button></div>
    </form></section>;
}
