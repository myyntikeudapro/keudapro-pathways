import { AFFILIATION_LABEL, AUTHORITY_LABEL } from '@/lib/expertOrganizations';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, Check, ClipboardList, FileCheck2, GraduationCap, Loader2, LogOut, Save, Send, UserRound } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SEO } from '@/components/seo/SEO';
import { Helmet } from 'react-helmet-async';
import logo from '@/assets/keudapro-logo.png';
import { AvailabilityEditor } from '@/components/experts/AvailabilityEditor';
import { cleanForm, ExpertBasicFields, ExpertSkillFields } from '@/components/experts/ExpertFields';
import { expertError, fiDate, PORTAL_PATH, REVIEW_LABEL, submitGaps, toForm, type ReviewState } from '@/lib/expertNetwork';
import { portalCall, portalMember, portalQuery, safeNext, type PortalData } from '@/lib/expertPortal';
import { EvidenceEditor } from '@/components/experts/EvidenceEditor';
import { DECISION_LABEL, requirementError } from '@/lib/expertRequirements';
import { downloadEvidenceFile, removeEvidenceFile, uploadEvidenceFile } from '@/lib/expertRequirementsData';

export type PortalView = 'profiili' | 'osaaminen' | 'naytto' | 'saatavuus' | 'toimeksiannot';
const NAV: [PortalView, string, typeof UserRound][] = [['profiili', 'Oma profiili', UserRound], ['osaaminen', 'Osaamiseni ja kokemukseni', GraduationCap], ['naytto', 'Osaamisnäyttö', FileCheck2], ['saatavuus', 'Saatavuus', CalendarDays], ['toimeksiannot', 'Omat toimeksiannot', ClipboardList]];
const CONTACT = 'myynti@keudapro.com';

function Shell({ title, path, view, children }: { title: string; path: string; view?: PortalView; children: ReactNode }) {
  const { user, signOut } = useAuth(); const navigate = useNavigate();
  return <div className="flex min-h-screen flex-col bg-keuda-gray-section">
    <SEO title={`${title} – KeudaPRO Asiantuntijaverkosto`} description="KeudaPROn asiantuntijaverkoston portaali kouluttajille, valmentajille ja muille asiantuntijoille." path={path} /><Helmet><meta name="robots" content="noindex" /></Helmet>
    <header className="border-b bg-background"><div className="keuda-container flex flex-wrap items-center justify-between gap-3 py-3">
      <Link to={PORTAL_PATH} className="flex items-center gap-3"><img src={logo} alt="KeudaPRO" className="h-7 w-auto" /><span className="border-l pl-3 text-sm font-semibold text-keuda-blue">Asiantuntijaverkosto</span></Link>
      {user ? <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm"><span className="min-w-0 break-all text-muted-foreground">{user.email}</span><Button variant="outline" size="sm" onClick={async () => { await signOut(); navigate(PORTAL_PATH); }}><LogOut className="mr-2 h-4 w-4" />Kirjaudu ulos</Button></div> : <Button asChild variant="outline" size="sm"><Link to={`${PORTAL_PATH}/kirjaudu`}>Kirjaudu</Link></Button>}
    </div>
    {view && <nav aria-label="Portaalin sivut" className="keuda-container flex flex-wrap gap-x-1">{NAV.map(([key, label, Icon]) => <Link key={key} to={`${PORTAL_PATH}/${key}`} aria-current={view === key ? 'page' : undefined} className={`flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium ${view === key ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}><Icon className="h-4 w-4" aria-hidden />{label}</Link>)}</nav>}
    </header>
    <main className="keuda-container w-full flex-1 py-8">{children}</main>
    <footer className="border-t bg-background"><div className="keuda-container py-4 text-xs text-muted-foreground">Tietojasi käytetään vain KeudaPROn asiantuntijaverkoston ylläpitoon ja koulutustehtävien tarjoamiseen. Kysymykset: <a className="underline" href={`mailto:${CONTACT}`}>{CONTACT}</a></div></footer>
  </div>;
}
const Panel = ({ title, children, tone }: { title?: string; children: ReactNode; tone?: 'note' }) => <section className={`rounded-xl border p-5 sm:p-6 ${tone === 'note' ? 'border-keuda-blue/30 bg-keuda-blue-light' : 'bg-card shadow-[var(--shadow-card)]'}`}>{title && <h2 className="mb-4 text-lg font-bold text-keuda-blue">{title}</h2>}{children}</section>;
const Busy = () => <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" aria-label="Ladataan" /></div>;

export function ExpertLanding() {
  const { user } = useAuth();
  return <Shell title="Hae asiantuntijaverkostoon" path={PORTAL_PATH}>
    <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr] lg:items-start">
      <div className="space-y-5">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Kouluttajille, valmentajille ja asiantuntijoille</p>
        <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-keuda-blue sm:text-5xl">Hae KeudaPROn asiantuntijaverkostoon</h1>
        <p className="max-w-xl text-lg text-foreground/80">Kerro osaamisestasi ja siitä, millaisia koulutuksia haluat tehdä. Kun hakemuksesi on hyväksytty, voimme tarjota sinulle osaamistasi vastaavia koulutus- ja valmennustehtäviä.</p>
        <div className="flex flex-wrap gap-3">{user ? <Button asChild size="lg"><Link to={`${PORTAL_PATH}/profiili`}>Jatka omaan profiiliin<ArrowRight className="ml-2 h-4 w-4" /></Link></Button> : <><Button asChild size="lg"><Link to={`${PORTAL_PATH}/kirjaudu?tila=uusi`}>Luo tunnus ja aloita hakemus<ArrowRight className="ml-2 h-4 w-4" /></Link></Button><Button asChild size="lg" variant="outline"><Link to={`${PORTAL_PATH}/kirjaudu`}>Minulla on jo tunnus</Link></Button></>}</div>
      </div>
      <Panel title="Näin haku etenee"><ol className="space-y-4">{[['Luo tunnus', 'Sähköpostilla ja salasanalla. Vahvista osoitteesi sinulle lähetetystä viestistä.'], ['Täytä osaamisprofiili', 'Perustiedot, osaamisalat, pätevyydet, kokemus, toteutustavat ja alueet. Voit tallentaa ja jatkaa myöhemmin.'], ['Lähetä hakemus', 'KeudaPRO tarkistaa hakemuksen ja voi pyytää täydennystä.'], ['Hyväksyntä', 'Hyväksyttynä voit ilmoittaa saatavuutesi ja pitää tietosi ajan tasalla.']].map(([t, d], i) => <li key={t} className="flex gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span><div><p className="font-semibold">{t}</p><p className="text-sm text-muted-foreground">{d}</p></div></li>)}</ol></Panel>
    </div>
    <div className="mt-8"><Panel tone="note" title="Mitä tietoja kysymme ja miksi"><p className="text-sm">Kysymme vain tiedot, joita tarvitaan sopivien tehtävien löytämiseen: yhteystiedot, osaaminen ja pätevyydet, kokemus, toteutustavat, alueet, kielet ja saatavuus. Näet ja muokkaat vain omia tietojasi. Hylätyn hakemuksen tiedot poistetaan 6 kuukauden ja keskeneräisen hakemuksen 12 kuukauden kuluttua.</p></Panel></div>
  </Shell>;
}

type AuthMode = 'signin' | 'uusi' | 'unohtunut';
export function ExpertAuth() {
  const { user, loading } = useAuth(); const [params] = useSearchParams(); const navigate = useNavigate();
  const mode: AuthMode = params.get('tila') === 'uusi' ? 'uusi' : params.get('tila') === 'unohtunut' ? 'unohtunut' : 'signin'; const next = safeNext(params.get('jatka')); const keep = params.get('jatka') ? `&jatka=${encodeURIComponent(next)}` : '';
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [sent, setSent] = useState('');
  if (!loading && user) return <Navigate to={next} replace />;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setError(''); setSent('');
    if (mode === 'uusi' && password !== confirm) { setError('Salasanat eivät täsmää.'); return; }
    setBusy(true);
    try {
      if (mode === 'signin') { const { error: failure } = await supabase.auth.signInWithPassword({ email: email.trim(), password }); if (failure) throw new Error(failure.message.includes('not confirmed') ? 'Vahvista ensin sähköpostiosoitteesi sinulle lähetetystä viestistä.' : 'Kirjautuminen ei onnistunut. Tarkista sähköposti ja salasana.'); navigate(next, { replace: true }); }
      else if (mode === 'uusi') { const { data, error: failure } = await supabase.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: `${window.location.origin}${next}` } }); if (failure) throw new Error(failure.message.includes('Password') || failure.message.includes('password') ? 'Salasana ei kelpaa. Käytä vähintään 8 merkkiä ja vältä yleisiä salasanoja.' : 'Tunnuksen luonti ei onnistunut. Yritä hetken kuluttua uudelleen.'); if (data.session) navigate(next, { replace: true }); else setSent('Lähetimme vahvistusviestin osoitteeseen ' + email.trim() + '. Avaa viestin linkki, niin pääset jatkamaan. Jos sinulla on jo tunnus tällä osoitteella, kirjaudu sisään.'); }
      else { const { error: failure } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}${PORTAL_PATH}/salasana` }); if (failure) throw new Error('Palautusviestin lähetys ei onnistunut. Yritä hetken kuluttua uudelleen.'); setSent('Jos osoitteella on tunnus, lähetimme siihen linkin salasanan vaihtamiseen.'); }
    } catch (err) { setError(err instanceof Error ? err.message : 'Toiminto ei onnistunut.'); } finally { setBusy(false); }
  };
  const title = { signin: 'Kirjaudu asiantuntijaportaaliin', uusi: 'Luo tunnus', unohtunut: 'Unohtunut salasana' }[mode];
  return <Shell title={title} path={`${PORTAL_PATH}/kirjaudu`}><div className="mx-auto max-w-md"><Panel>
    <h1 className="mb-1 text-2xl font-bold text-keuda-blue">{title}</h1>
    <p className="mb-5 text-sm text-muted-foreground">{{ signin: 'Kirjaudu sähköpostillasi ja salasanallasi.', uusi: 'Tunnuksella täytät hakemuksen ja pidät tietosi ajan tasalla. Tunnus ei avaa KeudaPROn sisäistä työtilaa.', unohtunut: 'Anna sähköpostiosoitteesi, niin lähetämme linkin salasanan vaihtamiseen.' }[mode]}</p>
    {sent ? <p role="status" className="rounded-md border border-keuda-blue/30 bg-keuda-blue-light p-3 text-sm">{sent}</p> : <form onSubmit={submit} className="space-y-4">
      <div className="space-y-1.5"><Label htmlFor="exp-email">Sähköposti</Label><Input id="exp-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} /></div>
      {mode !== 'unohtunut' && <div className="space-y-1.5"><Label htmlFor="exp-password">Salasana</Label><Input id="exp-password" type="password" autoComplete={mode === 'uusi' ? 'new-password' : 'current-password'} required minLength={mode === 'uusi' ? 8 : undefined} value={password} onChange={e => setPassword(e.target.value)} />{mode === 'uusi' && <p className="text-xs text-muted-foreground">Vähintään 8 merkkiä.</p>}</div>}
      {mode === 'uusi' && <div className="space-y-1.5"><Label htmlFor="exp-confirm">Salasana uudelleen</Label><Input id="exp-confirm" type="password" autoComplete="new-password" required value={confirm} onChange={e => setConfirm(e.target.value)} /></div>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Hetkinen…' : { signin: 'Kirjaudu', uusi: 'Luo tunnus', unohtunut: 'Lähetä palautuslinkki' }[mode]}</Button>
    </form>}
    <div className="mt-5 flex flex-col gap-2 border-t pt-4 text-sm">
      {mode !== 'signin' && <Link className="text-keuda-blue underline" to={`${PORTAL_PATH}/kirjaudu${keep ? `?${keep.slice(1)}` : ''}`}>Minulla on jo tunnus: kirjaudu</Link>}
      {mode !== 'uusi' && <Link className="text-keuda-blue underline" to={`${PORTAL_PATH}/kirjaudu?tila=uusi${keep}`}>Ei vielä tunnusta: luo tunnus</Link>}
      {mode === 'signin' && <Link className="text-keuda-blue underline" to={`${PORTAL_PATH}/kirjaudu?tila=unohtunut`}>Unohditko salasanasi?</Link>}
    </div></Panel></div></Shell>;
}

export function ExpertPassword() {
  const { user, loading } = useAuth(); const navigate = useNavigate();
  const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [linkError] = useState(() => window.location.hash.includes('error'));
  return <Shell title="Vaihda salasana" path={`${PORTAL_PATH}/salasana`}><div className="mx-auto max-w-md"><Panel>
    <h1 className="mb-4 text-2xl font-bold text-keuda-blue">Vaihda salasana</h1>
    {loading ? <Busy /> : !user ? <div className="space-y-3 text-sm"><p>{linkError ? 'Palautuslinkki ei ole enää voimassa.' : 'Avaa tämä sivu sähköpostiisi lähetetystä palautuslinkistä.'}</p><Button asChild variant="outline"><Link to={`${PORTAL_PATH}/kirjaudu?tila=unohtunut`}>Pyydä uusi palautuslinkki</Link></Button></div>
      : <form className="space-y-4" onSubmit={async e => { e.preventDefault(); if (password !== confirm) { setError('Salasanat eivät täsmää.'); return; } setBusy(true); const { error: failure } = await supabase.auth.updateUser({ password }); setBusy(false); if (failure) { setError('Salasanan vaihto ei onnistunut. Käytä vähintään 8 merkkiä tai pyydä uusi palautuslinkki.'); return; } navigate(`${PORTAL_PATH}/profiili`, { replace: true }); }}>
        <p className="break-all text-sm text-muted-foreground">Tunnus: {user.email}</p>
        <div className="space-y-1.5"><Label htmlFor="exp-new-password">Uusi salasana</Label><Input id="exp-new-password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={e => setPassword(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="exp-new-confirm">Uusi salasana uudelleen</Label><Input id="exp-new-confirm" type="password" autoComplete="new-password" required value={confirm} onChange={e => setConfirm(e.target.value)} /></div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>{busy ? 'Tallennetaan…' : 'Tallenna uusi salasana'}</Button></form>}
  </Panel></div></Shell>;
}

export function ExpertInvite() {
  const { token = '' } = useParams(); const { user, loading } = useAuth(); const navigate = useNavigate(); const qc = useQueryClient();
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const valid = /^[a-f0-9]{48}$/.test(token); const here = encodeURIComponent(`${PORTAL_PATH}/kutsu/${token}`);
  return <Shell title="Kutsu asiantuntijaverkostoon" path={`${PORTAL_PATH}/kutsu`}><div className="mx-auto max-w-lg"><Panel>
    <h1 className="mb-3 text-2xl font-bold text-keuda-blue">Kutsu asiantuntijaverkostoon</h1>
    {!valid ? <p role="alert" className="text-sm">Kutsulinkki on virheellinen. Tarkista, että kopioit koko linkin, tai pyydä KeudaPROlta uusi kutsu.</p> : loading ? <Busy /> : !user ? <div className="space-y-4 text-sm"><p>KeudaPRO on kutsunut sinut täydentämään omat tietosi asiantuntijaverkostossa. Luo ensin tunnus tai kirjaudu sisään. Sen jälkeen liität tunnuksesi profiiliisi tällä samalla linkillä.</p><div className="flex flex-wrap gap-2"><Button asChild><Link to={`${PORTAL_PATH}/kirjaudu?tila=uusi&jatka=${here}`}>Luo tunnus</Link></Button><Button asChild variant="outline"><Link to={`${PORTAL_PATH}/kirjaudu?jatka=${here}`}>Kirjaudu</Link></Button></div></div>
      : <div className="space-y-4 text-sm"><p>Olet kirjautunut tunnuksella <strong className="break-all">{user.email}</strong>. Kun liität kutsun, tämä tunnus saa pääsyn kutsuttuun profiiliin. Kutsu toimii vain kerran.</p><p className="text-muted-foreground">Jos tämä ei ole oma tunnuksesi, kirjaudu ensin ulos.</p>
        {error && <p role="alert" className="text-destructive">{error}</p>}
        <Button disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await portalCall('exp_invite_accept', { p_token: token }); await qc.invalidateQueries({ queryKey: ['expert_portal_me'] }); navigate(`${PORTAL_PATH}/profiili`, { replace: true }); } catch (e) { setError(expertError(e)); } finally { setBusy(false); } }}><Check className="mr-2 h-4 w-4" />{busy ? 'Liitetään…' : 'Liitä tunnus profiiliini'}</Button></div>}
  </Panel></div></Shell>;
}

export function ExpertPortal({ view }: { view: PortalView }) {
  const { user, loading } = useAuth(); const query = useQuery(portalQuery(user?.id));
  if (loading) return <Shell title="Asiantuntijaportaali" path={`${PORTAL_PATH}/${view}`}><Busy /></Shell>;
  if (!user) return <Navigate to={`${PORTAL_PATH}/kirjaudu?jatka=${encodeURIComponent(`${PORTAL_PATH}/${view}`)}`} replace />;
  const data = query.data; const title = NAV.find(([k]) => k === view)![1];
  return <Shell title={title} path={`${PORTAL_PATH}/${view}`} view={data?.profile ? view : undefined}>
    {query.isPending ? <Busy /> : query.isError || !data ? <p role="alert" className="text-destructive">Tietojasi ei voitu lukea. Päivitä sivu ja yritä uudelleen.</p>
      : !data.profile ? <Start data={data} /> : <div className="mx-auto max-w-3xl space-y-6" key={query.dataUpdatedAt}>
        <h1 className="text-2xl font-extrabold text-keuda-blue sm:text-3xl">{title}</h1>
        <Status data={data} view={view} />
        {view === 'profiili' ? <ProfileForm data={data} /> : view === 'osaaminen' ? <SkillsForm data={data} /> : view === 'naytto' ? <EvidenceView data={data} /> : view === 'saatavuus' ? <AvailabilityView data={data} /> : <Assignments data={data} />}
      </div>}
  </Shell>;
}
function usePortalSave() {
  const qc = useQueryClient(); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [result, setResult] = useState('');
  const run = async (work: () => Promise<unknown>, done: string | ((data: unknown) => string)) => { setBusy(true); setError(''); setResult(''); try { const data = await work(); sessionStorage.setItem('exp-portal-result', typeof done === 'string' ? done : done(data)); await qc.invalidateQueries({ queryKey: ['expert_portal_me'] }); return true; } catch (e) { setError(expertError(e)); return false; } finally { setBusy(false); } };
  /* The page remounts on fresh data, so the confirmation is carried over the reload of the form. */
  useEffect(() => { const saved = sessionStorage.getItem('exp-portal-result'); if (saved) { setResult(saved); sessionStorage.removeItem('exp-portal-result'); } }, []);
  return { busy, error, result, run, setError };
}
const Feedback = ({ error, result }: { error: string; result: string }) => <>{result && <p role="status" className="rounded-md border border-primary/30 bg-primary/10 p-3 text-sm">{result}</p>}{error && <p role="alert" className="text-sm text-destructive">{error}</p>}</>;

function Start({ data }: { data: PortalData }) {
  const [name, setName] = useState(''); const { busy, error, result, run } = usePortalSave();
  return <div className="mx-auto max-w-lg"><Panel title="Aloita hakemus">
    {data.account.staff ? <p className="text-sm">Olet kirjautunut KeudaPROn työtilan tunnuksella. Työtilan käyttäjän asiantuntijaprofiili liitetään kutsulla, jotta samasta henkilöstä ei synny kahta profiilia. Pyydä kutsu työtilan Asiantuntijaverkostosta.</p>
      : !data.account.confirmed ? <p className="text-sm">Vahvista ensin sähköpostiosoitteesi sinulle lähetetystä viestistä. Sen jälkeen voit aloittaa hakemuksen.</p>
      : <form className="space-y-4" onSubmit={e => { e.preventDefault(); run(() => portalCall('exp_portal_start', { p_name: name }), 'Hakemus aloitettu. Täytä tietosi ja lähetä hakemus, kun olet valmis.'); }}>
        <p className="text-sm text-muted-foreground">Kerro ensin nimesi. Sen jälkeen täytät osaamisprofiilin omassa tahdissasi: tiedot tallentuvat, ja voit jatkaa myöhemmin.</p>
        <div className="space-y-1.5"><Label htmlFor="exp-start-name">Nimi *</Label><Input id="exp-start-name" required maxLength={200} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></div>
        <Feedback error={error} result={result} /><Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Aloitetaan…' : 'Aloita hakemus'}<ArrowRight className="ml-2 h-4 w-4" /></Button></form>}
  </Panel></div>;
}

/** Tells the applicant where the application stands and what to do next. */
function Status({ data, view }: { data: PortalData; view: PortalView }) {
  const p = data.profile!; const state = p.review_state as ReviewState; const go = (to: PortalView, label: string) => view === to ? null : <Button asChild size="sm" className="mt-3"><Link to={`${PORTAL_PATH}/${to}`}>{label}<ArrowRight className="ml-2 h-4 w-4" /></Link></Button>;
  const body: Record<ReviewState, ReactNode> = {
    keskeneräinen: <><p><strong>Hakemusta ei ole vielä lähetetty.</strong> Täytä perustiedot ja osaamisesi ja lähetä hakemus sivun Oma profiili lopusta.</p>{view === 'profiili' ? go('osaaminen', 'Seuraavaksi: osaamiseni ja kokemukseni') : go('profiili', 'Lähetä hakemus Oma profiili -sivulla')}</>,
    saapunut: <p><strong>Hakemuksesi on saapunut {fiDate(p.submitted_at)}.</strong> KeudaPRO tarkistaa sen ja ilmoittaa päätöksestä. Voit täydentää tietojasi sillä välin.</p>,
    tarkistuksessa: <p><strong>Hakemuksesi on tarkistuksessa.</strong> KeudaPRO ilmoittaa päätöksestä. Voit täydentää tietojasi sillä välin.</p>,
    täydennettävä: <><p><strong>KeudaPRO pyytää täydentämään hakemusta:</strong></p><p className="mt-1 whitespace-pre-line">{p.review_note}</p><p className="mt-2">Täydennä tiedot ja lähetä hakemus uudelleen sivun Oma profiili lopusta.</p>{go('profiili', 'Avaa Oma profiili')}</>,
    hyväksytty: p.status === 'aktiivinen' ? <><p><strong>Olet KeudaPROn asiantuntijaverkoston jäsen.</strong> Pidä tietosi ja saatavuutesi ajan tasalla.</p>{p.recheck_fields.length > 0 && <p className="mt-2">Muutit tietoja ({p.recheck_fields.join(', ')}). KeudaPRO tarkistaa muutokset. Profiilisi on voimassa koko ajan.</p>}</> : <p><strong>Jäsenyytesi on merkitty passiiviseksi.</strong> Tietosi säilyvät, mutta sinua ei tarjota uusiin tehtäviin. Ota yhteyttä KeudaPROhon, jos haluat palata aktiiviseksi.</p>,
    hylätty: <><p><strong>Hakemustasi ei tällä kertaa hyväksytty.</strong></p>{p.review_note && <p className="mt-1 whitespace-pre-line">{p.review_note}</p>}<p className="mt-2">Tietosi poistetaan 6 kuukauden kuluttua päätöksestä. Tietoja ei voi enää muuttaa.</p></>,
  };
  return <Panel tone="note"><p className="mb-1 text-xs font-semibold uppercase tracking-wider text-keuda-blue">Tila: {state === 'hyväksytty' ? (p.status === 'aktiivinen' ? 'Hyväksytty, aktiivinen' : 'Hyväksytty, passiivinen') : REVIEW_LABEL[state]}</p><div className="text-sm">{body[state]}</div></Panel>;
}

function ProfileForm({ data }: { data: PortalData }) {
  const p = data.profile!; const [form, setForm] = useState(() => toForm(p, data.skills)); const { busy, error, result, run, setError } = usePortalSave(); const [consent, setConsent] = useState(false);
  const locked = p.review_state === 'hylätty'; const canSubmit = p.review_state === 'keskeneräinen' || p.review_state === 'täydennettävä'; const gaps = submitGaps(form);
  const save = () => portalCall('exp_portal_save_profile', { p: cleanForm(form) });
  return <>
    <Panel title="Perustiedot ja toteutus"><form className="space-y-5" onSubmit={e => { e.preventDefault(); run(save, 'Tiedot tallennettu.'); }}>
      <fieldset disabled={locked} className="space-y-5"><ExpertBasicFields idPrefix="portal" value={form} onChange={setForm} /></fieldset>
      <Feedback error={error} result={result} />{!locked && <Button type="submit" variant={canSubmit ? 'outline' : 'default'} disabled={busy}><Save className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : 'Tallenna tiedot'}</Button>}</form></Panel>
    <Panel title="Organisaatiosuhteesi">{!(data.affiliations ?? []).length ? <p className="text-sm text-muted-foreground">KeudaPRO ei ole vielä kirjannut sinulle organisaatiosuhteita.</p>
      : <ul className="divide-y rounded-md border">{data.affiliations.map((a, i) => <li key={i} className="break-words px-3 py-2 text-sm"><p className="font-medium">{a.organization} · {AFFILIATION_LABEL[a.kind]}{a.title ? ` · ${a.title}` : ''}</p><p>{a.valid_from ? fiDate(a.valid_from) : 'alku avoin'} – {a.valid_to ? fiDate(a.valid_to) : 'toistaiseksi'}{a.invoices ? ' · laskutat tämän organisaation kautta' : ''} · {a.confirmed ? 'KeudaPROn vahvistama' : 'vahvistamatta'}</p>{a.authority !== 'ei' && <p className="text-muted-foreground">Valtuutus: {AUTHORITY_LABEL[a.authority].toLocaleLowerCase('fi')}</p>}</li>)}</ul>}
      <p className="mt-3 text-xs text-muted-foreground">Organisaatiosuhteet kertovat, minkä organisaation kautta teet toimeksiantoja. KeudaPRO kirjaa ja vahvistaa ne. Jos tiedoissa on virhe tai suhde on muuttunut, ilmoita siitä KeudaPROn yhteyshenkilöllesi.</p></Panel>
    {canSubmit && <Panel title={p.review_state === 'täydennettävä' ? 'Lähetä täydennetty hakemus' : 'Lähetä hakemus'}>
      <div className="space-y-4 text-sm">
        <p>Kun lähetät hakemuksen, KeudaPRO tarkistaa tietosi. Voit muokata tietojasi myös lähettämisen jälkeen.</p>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={consent} onChange={e => setConsent(e.target.checked)} /><span>Hyväksyn, että KeudaPRO käsittelee antamiani tietoja asiantuntijaverkoston ylläpitoon ja koulutustehtävien tarjoamiseen.</span></label>
        <Button disabled={busy} onClick={() => { if (gaps.length) { setError(`Hakemuksesta puuttuu: ${gaps.join(', ')}.`); return; } if (!consent) { setError('Hyväksy tietojen käsittely ennen lähettämistä.'); return; } run(async () => { await save(); await portalCall('exp_portal_submit', { p_consent: true }); }, 'Hakemus lähetetty. KeudaPRO tarkistaa sen ja ilmoittaa päätöksestä.'); }}><Send className="mr-2 h-4 w-4" />{busy ? 'Lähetetään…' : 'Tallenna ja lähetä hakemus'}</Button>
      </div></Panel>}
  </>;
}

function SkillsForm({ data }: { data: PortalData }) {
  const p = data.profile!; const [form, setForm] = useState(() => toForm(p, data.skills)); const { busy, error, result, run } = usePortalSave(); const locked = p.review_state === 'hylätty';
  return <Panel title="Osaaminen, pätevyydet ja kokemus"><form className="space-y-5" onSubmit={e => { e.preventDefault(); run(() => portalCall('exp_portal_save_skills', { p: { skills: form.skills, specialties: form.specialties, qualifications: form.qualifications, experience: form.experience, industries: form.industries, audiences: form.audiences, industry_tags: form.industry_tags } }), changed => Array.isArray(changed) && changed.length ? `Tiedot tallennettu. KeudaPRO tarkistaa muutokset (${changed.join(', ')}). Profiilisi on voimassa koko ajan.` : 'Tiedot tallennettu.'); }}>
    {p.review_state === 'hyväksytty' && <p className="text-sm text-muted-foreground">Kun muutat osaamisaloja, erityisosaamista tai pätevyyksiä, KeudaPRO tarkistaa muutokset. Hyväksyntäsi ja muu profiilisi pysyvät voimassa.</p>}
    <fieldset disabled={locked} className="space-y-5"><ExpertSkillFields idPrefix="portal" value={form} onChange={setForm} skillList={data.skill_list} industryList={data.industry_list ?? []} industryGroups={data.industry_groups ?? {}} /></fieldset>
    <Feedback error={error} result={result} />{!locked && <Button type="submit" disabled={busy}><Save className="mr-2 h-4 w-4" />{busy ? 'Tallennetaan…' : 'Tallenna osaamistiedot'}</Button>}</form></Panel>;
}

/** The expert's own structured evidence and the decisions that approve them for a service. Verified entries are read-only here. */
function EvidenceView({ data }: { data: PortalData }) {
  const p = data.profile!; const qc = useQueryClient(); const locked = p.review_state === 'hylätty'; const after = () => qc.invalidateQueries({ queryKey: ['expert_portal_me'] });
  const fail = (e: unknown) => new Error(requirementError(e, expertError));
  return <>
    <Panel title="Tutkinnot, kokemus, pätevyydet ja todisteet"><p className="mb-4 text-sm text-muted-foreground">Lisää tutkintosi, työkokemuksesi, sertifikaattisi ja muu näyttö osaamisestasi. Jokaisella tiedolla on tila: itse ilmoitettu, tarkistamaton (todiste toimitettu) tai KeudaPROn varmentama. Vain KeudaPRO voi merkitä tiedon varmennetuksi.</p>
      <EvidenceEditor idPrefix="portal" rows={data.evidence ?? []} templates={data.requirement_list ?? []} locked={r => r.state === 'varmennettu' ? 'Varmennettua tietoa ei voi muuttaa itse. Pyydä muutos KeudaPROlta.' : null}
        onOpen={r => downloadEvidenceFile(r.file_path!, r.file_name)}
        onSave={locked ? undefined : async (payload, file) => { const uploaded = file ? await uploadEvidenceFile(p.id, file) : null; try { await portalCall('exp_portal_evidence_save', { p: { ...payload, file_path: uploaded?.path ?? payload.file_path, file_name: uploaded?.name ?? payload.file_name } }); } catch (e) { await removeEvidenceFile(uploaded?.path); throw fail(e); } await after(); }}
        onRemove={locked ? undefined : async r => { let path: unknown; try { path = await portalCall('exp_portal_evidence_remove', { p_id: r.id }); } catch (e) { throw fail(e); } await removeEvidenceFile(path as string | null); await after(); }} /></Panel>
    <Panel title="Palvelut, joihin sinut on hyväksytty">{!(data.approvals ?? []).length ? <p className="text-sm text-muted-foreground">Sinulle ei ole vielä kirjattu palvelukohtaisia hyväksyntöjä. KeudaPRO arvioi soveltuvuuden palvelun vaatimuksia vasten, ja osa palveluista edellyttää lisäksi tilaajan hyväksyntää.</p>
      : <ul className="divide-y rounded-md border">{data.approvals.map((a, i) => <li key={i} className="px-3 py-2 text-sm"><p className="font-medium">{a.service}{a.contract ? ` · ${a.contract}` : ''} · {a.role}</p><p>{a.party === 'tilaaja' ? 'Tilaajan päätös' : 'KeudaPROn päätös'}: {DECISION_LABEL[a.decision].toLocaleLowerCase('fi')} {fiDate(a.decided_on)}{a.valid_until ? `, voimassa ${fiDate(a.valid_until)} asti` : ''}{a.current ? '' : ' · palvelun vaatimukset ovat päivittyneet, hyväksyntä tarkistetaan uudelleen'}</p>{a.conditions && <p className="text-muted-foreground">Ehdot: {a.conditions}</p>}</li>)}</ul>}
      <p className="mt-3 text-xs text-muted-foreground">KeudaPROn päätös ja tilaajan päätös ovat eri päätöksiä. Jos palvelu edellyttää tilaajan hyväksyntää, voit toimia palvelussa vasta, kun molemmat on kirjattu.</p></Panel>
  </>;
}

const Locked = ({ what }: { what: string }) => <Panel><p className="text-sm">{what} tulee käyttöön, kun hakemuksesi on hyväksytty ja jäsenyytesi on aktiivinen.</p></Panel>;
function AvailabilityView({ data }: { data: PortalData }) {
  const qc = useQueryClient(); if (!portalMember(data.profile)) return <Locked what="Saatavuuden ilmoittaminen" />;
  const after = () => qc.invalidateQueries({ queryKey: ['expert_portal_me'] });
  return <Panel title="Milloin olet käytettävissä"><p className="mb-4 text-sm text-muted-foreground">Merkitse jaksot, jolloin voit ottaa tehtäviä vastaan tai jolloin et ole käytettävissä. Merkintä ei varaa sinua koulutukseen: KeudaPRO sopii tehtävistä aina erikseen.</p>
    <AvailabilityEditor idPrefix="portal-availability" rows={data.availability}
      onAdd={async row => { try { await portalCall('exp_portal_availability_add', { p_kind: row.kind, p_starts: row.starts_at, p_ends: row.ends_at, p_note: row.note }); } catch (e) { throw new Error(expertError(e)); } await after(); }}
      onRemove={async id => { try { await portalCall('exp_portal_availability_remove', { p_id: id }); } catch (e) { throw new Error(expertError(e)); } await after(); }} /></Panel>;
}
function Assignments({ data }: { data: PortalData }) {
  if (!portalMember(data.profile)) return <Locked what="Toimeksiantojen näkymä" />;
  return <Panel title="Toimeksiannot"><div className="rounded-md border border-dashed p-6 text-center text-sm"><ClipboardList className="mx-auto mb-2 h-6 w-6 text-muted-foreground" aria-hidden /><p className="font-medium">Sinulla ei ole vielä toimeksiantoja.</p><p className="text-muted-foreground">Kun KeudaPRO sopii kanssasi koulutuksesta, se näkyy täällä. Toimeksiantojen näyttäminen otetaan käyttöön myöhemmässä vaiheessa.</p></div></Panel>;
}
