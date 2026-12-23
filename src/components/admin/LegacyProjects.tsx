import { ListExport } from './ListExport';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, ClipboardCheck, Link2, Link2Off, Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Choice } from './CrmWorkspace';
import { RowActions } from './RowActions';
import { ProjectConflictNotice } from './ProjectConflictNotice';
import { projectConflictCandidates } from '@/lib/projectConflicts';
import type { CustomerData } from '@/lib/customerRegister';
import { money } from '@/lib/crm';
import { customerProjectLabel, leadHref, shortDate, type CustomerRecord } from '@/lib/customerRegister';
import { BILLING_LABELS, FIELD_LABELS, PATH_LABELS, STATUS_LABELS, UNVERIFIED_SOURCE, linkProjectLead, projectErrorText, projectStateLabel, sortProjects, sourceText, verifyGaps, verifyProject, type EnrichField, type LegacyProject, type VerifyForm } from '@/lib/projectImport';

const NONE = 'none';
type Mark = { source?: string; by?: string; at?: string; file?: string };

/** Severa projects of one customer, by unit. History only: nothing here is a sales case, order or invoice, and Severa's Deadline and Kehitys are shown as unconfirmed source text. */
export function LegacyProjects({ record: r, data, person, onSaved }: { record: CustomerRecord; data: CustomerData; person: (id: string | null) => string; onSaved: () => void }) {
  const [verify, setVerify] = useState<LegacyProject | null>(null);
  const [link, setLink] = useState<LegacyProject | null>(null);
  const [busy, setBusy] = useState(false);
  const leads = r.leads.filter(l => l.project_number != null);
  const groups = [...r.units.map(u => ({ id: u.id, name: u.name, no: u.source_customer_no })), { id: null as string | null, name: 'Ei yksikköä', no: null as string | null }]
    .map(u => ({ ...u, projects: sortProjects(r.legacyProjects.filter(p => (p.unit_id ?? null) === u.id)) })).filter(u => u.projects.length);
  const mark = (p: LegacyProject, f: string) => { const m = (p.verified as Record<string, Mark> | null)?.[f]; return m ? `${m.source === 'manual' ? `vahvistanut ${person(m.by ?? null)}` : `Severa-viennistä ${m.file ?? ''}`.trim()} ${shortDate(m.at)}` : null; };
  const unlink = async (p: LegacyProject) => { setBusy(true); try { await linkProjectLead(p.id, null); toast.success('Liitos Työtilan projektiin poistettu.'); onSaved(); } catch (e) { toast.error(projectErrorText(e)); } finally { setBusy(false); } };
  const value = (p: LegacyProject, f: EnrichField) => f === 'status' ? STATUS_LABELS[p.status ?? ''] : f === 'billing_state' ? BILLING_LABELS[p.billing_state ?? ''] : f === 'contract_value' ? p.contract_value == null ? null : `${money(Number(p.contract_value))} (alv 0 %)` : p[f] ? shortDate(p[f]) : null;
  return <section className="space-y-5">
    <div className="min-w-0"><h3 className="text-lg">Severa-historia</h3><p className="mt-1 max-w-3xl text-sm text-muted-foreground">Severasta tuodut projektit yksiköittäin. Ne ovat asiakkuushistoriaa: niistä ei synny myyntitöitä, tilauksia eikä laskutusta, eivätkä ne näy myynnin luvuissa. Tila, päivät, sopimusarvo ja laskutus näkyvät vasta, kun ne on vahvistettu.</p></div>
    {groups.length > 0 && <ListExport title={`Severa-historia ${r.organization.name}`} headers={['Severa-projektinumero', 'Projekti', 'Yksikkö', 'Severa-asiakasnumero', 'Tila', 'Projektipäällikkö Severassa', 'Alkoi', 'Päättyi', 'Sopimusarvo', 'Laskutus', 'Työtilan projekti']} criteria={`Asiakkaan ${r.organization.name} Severasta tuodut projektit. Vahvistamattomat tiedot ovat tyhjiä.`} rows={() => groups.flatMap(u => u.projects.map(p => [p.source_project_no, p.name, u.name, u.no ?? '', projectStateLabel(p), sourceText(p, 'project_manager'), value(p, 'started_on') ?? '', value(p, 'ended_on') ?? '', value(p, 'contract_value') ?? '', value(p, 'billing_state') ?? '', p.lead_id ? customerProjectLabel(r, p.lead_id) : '']))} />}
    {groups.length === 0 ? <p className="py-8 text-sm text-muted-foreground">Ei Severasta tuotuja projekteja.</p> : groups.map(u => <div key={u.id ?? 'none'} className="space-y-1">
      <h4 className="text-base">{u.name}{u.no && <span className="text-sm font-normal text-muted-foreground"> · Severa-asiakasnumero {u.no}</span>} <span className="text-sm font-normal text-muted-foreground">({u.projects.length})</span></h4>
      <ul className="divide-y border-y">{u.projects.map(p => { const lead = p.lead_id ? r.leads.find(l => l.id === p.lead_id) : null; return <li key={p.id} data-testid={`legacy-project-${p.source_project_no}`} className="flex items-start justify-between gap-3 py-4">
        <div className="min-w-0 space-y-2">
          <p className="break-words font-medium">Severa {p.source_project_no} · {p.name}</p>
          {sourceText(p, 'customer_match_source') === 'exact_name_user_approved' && <p className="rounded-md border px-3 py-2 text-sm"><strong>Asiakasliitos: hyväksytty nimitäsmäys.</strong> Liitetty täsmälleen samannimiseen Severa-yksikköön käyttäjän luvalla 23.12.2026. Alkuperäinen Severa-asiakasnumero puuttuu.</p>}
          <ProjectConflictNotice no={p.source_project_no} candidates={projectConflictCandidates(p, data.leads)} label={id => customerProjectLabel(data, id)} />
          <div className="flex flex-wrap gap-2"><Badge variant={p.status ? 'secondary' : 'outline'}>{projectStateLabel(p)}</Badge>{p.status && <Badge variant="outline" className="whitespace-normal">{PATH_LABELS[p.path as keyof typeof PATH_LABELS] ?? p.path}</Badge>}{p.contains_person_name && <Badge variant="outline">Sisältää henkilön nimen</Badge>}</div>
          <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            <div><dt className="inline text-muted-foreground">Projektipäällikkö Severassa: </dt><dd className="inline break-words">{sourceText(p, 'project_manager')}</dd></div>
            {(['started_on', 'ended_on', 'contract_value', 'billing_state'] as const).map(f => <div key={f}><dt className="inline text-muted-foreground">{FIELD_LABELS[f]}: </dt><dd className="inline break-words">{value(p, f) ?? 'Vahvistamatta'}{value(p, f) && mark(p, f) && <span className="text-xs text-muted-foreground"> ({mark(p, f)})</span>}</dd></div>)}
          </dl>
          {p.status && mark(p, 'status') && <p className="text-xs text-muted-foreground">Tila: {mark(p, 'status')}</p>}
          <p className="rounded-md bg-muted px-3 py-2 text-xs"><strong>{UNVERIFIED_SOURCE}:</strong> Deadline {sourceText(p, 'deadline')} · Kehitys {sourceText(p, 'kehitys')}</p>
          {lead && <Button asChild variant="outline" size="sm" className="h-auto max-w-full whitespace-normal break-words py-2 text-left"><Link to={leadHref(lead.id)}>Liitetty Työtilan projektiin {customerProjectLabel(r, lead.id)}<ArrowUpRight className="ml-2 h-4 w-4 shrink-0" /></Link></Button>}
        </div>
        <RowActions label={`Severa ${p.source_project_no}`} actions={[
          { key: 'verify', label: 'Vahvista tiedot', icon: ClipboardCheck, onSelect: () => setVerify(p) },
          { key: 'link', label: p.lead_id ? 'Vaihda Työtilan projekti' : 'Liitä Työtilan projektiin', icon: Link2, blocked: leads.length ? null : 'Asiakkaalla ei ole Työtilan projektia, jolla on projektinumero.', onSelect: () => setLink(p) },
          ...(p.lead_id ? [{ key: 'unlink', label: 'Poista liitos', icon: Link2Off, blocked: busy ? 'Tallennus on kesken.' : null, onSelect: () => void unlink(p) }] : []),
        ]} />
      </li>; })}</ul>
    </div>)}
    <Dialog open={!!verify} onOpenChange={o => !o && setVerify(null)}><DialogContent className="ws-dialog ws-area-sales max-h-[90dvh] overflow-y-auto sm:max-w-xl">{verify && <VerifyBody key={verify.id} project={verify} onDone={() => { setVerify(null); onSaved(); }} />}</DialogContent></Dialog>
    <Dialog open={!!link} onOpenChange={o => !o && setLink(null)}><DialogContent className="ws-dialog ws-area-sales sm:max-w-xl">{link && <LinkBody key={link.id} project={link} options={leads.map(l => [l.id, customerProjectLabel(r, l.id)] as [string, string])} onDone={() => { setLink(null); onSaved(); }} />}</DialogContent></Dialog>
  </section>;
}

function VerifyBody({ project: p, onDone }: { project: LegacyProject; onDone: () => void }) {
  const customer = p.path === 'active_or_future' || p.path === 'history';
  const [f, setF] = useState<VerifyForm>({ status: p.status ?? '', startedOn: p.started_on ?? '', endedOn: p.ended_on ?? '', contractValue: p.contract_value == null ? '' : String(p.contract_value).replace('.', ','), billingState: p.billing_state ?? '', path: '' });
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const gaps = verifyGaps(f);
  const save = async () => {
    if (gaps.length) { setError(gaps.join(' ')); return; }
    setBusy(true); setError('');
    try { await verifyProject(p.id, f); toast.success('Tiedot vahvistettu.'); onDone(); } catch (e) { setError(projectErrorText(e)); } finally { setBusy(false); }
  };
  const pickOne = (v: string) => v === NONE ? '' : v;
  return <>
    <DialogHeader><DialogTitle>Vahvista tiedot: Severa {p.source_project_no}</DialogTitle><DialogDescription>{p.name}. Kirjaa vain tiedot, jotka olet tarkistanut. Tallennus merkitsee muutetut kentät sinun vahvistamiksesi. Severan Deadline ({sourceText(p, 'deadline')}) ja Kehitys ({sourceText(p, 'kehitys')}) ovat vahvistamatonta lähdetietoa, eikä niitä kopioida kenttiin.</DialogDescription></DialogHeader>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); void save(); }}>
      <Choice label="Tila" value={f.status || NONE} onChange={v => setF({ ...f, status: pickOne(v) })} options={[[NONE, 'Vahvistamatta'], ...Object.entries(STATUS_LABELS)]} />
      <Choice label="Laskutuksen tila" value={f.billingState || NONE} onChange={v => setF({ ...f, billingState: pickOne(v) })} options={[[NONE, 'Vahvistamatta'], ...Object.entries(BILLING_LABELS)]} />
      <div className="space-y-1"><Label htmlFor="lp-start">Alkoi</Label><Input id="lp-start" type="date" value={f.startedOn} onChange={e => setF({ ...f, startedOn: e.target.value })} /></div>
      <div className="space-y-1"><Label htmlFor="lp-end">Päättyi</Label><Input id="lp-end" type="date" value={f.endedOn} onChange={e => setF({ ...f, endedOn: e.target.value })} /></div>
      <div className="space-y-1"><Label htmlFor="lp-value">Sopimusarvo (alv 0 %), €</Label><Input id="lp-value" inputMode="decimal" value={f.contractValue} onChange={e => setF({ ...f, contractValue: e.target.value })} /></div>
      {customer && <Choice label="Projektin laji" value={f.path || NONE} onChange={v => setF({ ...f, path: pickOne(v) })} options={[[NONE, 'Tilan mukaan'], ['active_or_future', PATH_LABELS.active_or_future], ['history', PATH_LABELS.history]]} />}
      <p className="text-xs text-muted-foreground sm:col-span-2">Vahvistus ei luo myyntityötä, tilausta eikä laskutuserää, eikä sopimusarvoa lasketa myynnin lukuihin.</p>
      {error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{error}</p>}
      <DialogFooter className="sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Tallenna vahvistus</Button></DialogFooter>
    </form>
  </>;
}

function LinkBody({ project: p, options, onDone }: { project: LegacyProject; options: [string, string][]; onDone: () => void }) {
  const [lead, setLead] = useState(p.lead_id ?? NONE); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const save = async () => {
    if (lead === NONE) { setError('Valitse Työtilan projekti.'); return; }
    setBusy(true); setError('');
    try { await linkProjectLead(p.id, lead); toast.success('Severa-projekti liitetty Työtilan projektiin.'); onDone(); } catch (e) { setError(projectErrorText(e)); } finally { setBusy(false); }
  };
  return <>
    <DialogHeader><DialogTitle>Liitä Työtilan projektiin: Severa {p.source_project_no}</DialogTitle><DialogDescription>Liitos kertoo, että kyse on samasta työstä. Työtilan projektia, sen tarjouksia tai tilauksia ei muuteta.</DialogDescription></DialogHeader>
    <Choice label="Työtilan projekti" value={lead} onChange={setLead} options={[[NONE, 'Valitse…'], ...options]} />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <DialogFooter><Button disabled={busy} onClick={() => void save()}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Link2 className="mr-2 h-4 w-4" />}Tallenna liitos</Button></DialogFooter>
  </>;
}
