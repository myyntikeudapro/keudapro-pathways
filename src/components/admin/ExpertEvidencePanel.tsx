import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RotateCcw, ShieldCheck, ShieldX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useStaffProfiles } from '@/components/admin/WorkspacePerson';
import { EvidenceEditor, type EvidenceRow } from '@/components/experts/EvidenceEditor';
import { fiDate, type Expert } from '@/lib/expertNetwork';
import { compare, FINAL_LABEL, finalStatus, isFinal, readiness, type Evidence } from '@/lib/expertRequirements';
import { cardVersion, downloadEvidenceFile, fitLink, removeEvidenceFile, reqCall, reqError, todayIso, uploadEvidenceFile, useRequirementData, useRequirementRefresh } from '@/lib/expertRequirementsData';

/** Staff view of one person's evidence: add on their behalf, and mark each item verified or not verifiable with a note on how it was checked. */
export function StaffEvidence({ expert }: { expert: Expert }) {
  const { data, failed } = useRequirementData(); const refresh = useRequirementRefresh(); const staff = useStaffProfiles();
  const own = data.evidence.filter(e => e.expert_id === expert.id); const used = new Set(own.flatMap(e => e.template_ids));
  const templates = data.templates.filter(t => t.category !== 'asiakashyväksyntä' && (!t.archived_at || used.has(t.id)));
  if (failed) return <p role="alert" className="text-sm text-destructive">Osaamisnäyttöä ei voitu lukea.</p>;
  return <>
    <p className="mb-3 text-sm text-muted-foreground">Rakenteinen näyttö tutkinnoista, kokemuksesta ja pätevyyksistä. Vaatimus voi täyttyä vain varmennetulla näytöllä, joka on kohdistettu kyseiseen vaatimukseen.</p>
    <EvidenceEditor idPrefix="staff" rows={own.map(e => ({ ...e, reason: e.verify_note }))} templates={templates} onOpen={r => downloadEvidenceFile(r.file_path!, r.file_name)}
      onSave={async (payload, file) => { const uploaded = file ? await uploadEvidenceFile(expert.id, file) : null; try { await reqCall('exp_staff_evidence_save', { p_expert: expert.id, p: { ...payload, file_path: uploaded?.path ?? payload.file_path, file_name: uploaded?.name ?? payload.file_name } }); } catch (e) { await removeEvidenceFile(uploaded?.path); throw new Error(reqError(e)); } await refresh(); }}
      onRemove={async r => { let path: unknown; try { path = await reqCall('exp_staff_evidence_remove', { p_id: r.id }); } catch (e) { throw new Error(reqError(e)); } await removeEvidenceFile(path as string | null); await refresh(); }}
      extra={r => <Verify row={r} source={own.find(e => e.id === r.id)!} checker={id => (id && staff[id]?.display_name) || 'työtilan käyttäjä'} onDone={refresh} />} />
  </>;
}

function Verify({ row, source, checker, onDone }: { row: EvidenceRow; source: Evidence; checker: (id: string | null | undefined) => string; onDone: () => Promise<unknown> }) {
  const [note, setNote] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const run = async (state: string) => { if (state !== 'avoin' && note.trim().length < 3) { setError('Kirjoita, miten tieto tarkistettiin tai miksi sitä ei voitu varmentaa.'); return; } setBusy(true); setError(''); try { await reqCall('exp_staff_evidence_verify', { p_id: row.id, p_state: state, p_note: note }); setNote(''); await onDone(); } catch (e) { setError(reqError(e)); } finally { setBusy(false); } };
  const checked = row.state === 'varmennettu' || row.state === 'hylätty';
  return <div className="space-y-2 rounded-md bg-muted/40 p-2">
    {checked ? <div className="flex flex-wrap items-center justify-between gap-2 text-xs"><p className="min-w-0 break-words">{row.state === 'varmennettu' ? 'Varmennettu' : 'Merkitty ei varmennettavaksi'} {fiDate(source.verified_at)} ({checker(source.verified_by)}){source.verify_note ? `: ${source.verify_note}` : ''}</p><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => run('avoin')}><RotateCcw className="mr-2 h-4 w-4" />Palauta tarkistettavaksi</Button></div>
      : <div className="flex flex-wrap items-center gap-2"><Input aria-label={`Miten tarkistettu: ${row.title}`} className="h-9 min-w-0 flex-1" maxLength={500} placeholder="Miten tarkistettu, esim. alkuperäinen todistus nähty" value={note} onChange={e => setNote(e.target.value)} />
        <Button type="button" size="sm" disabled={busy} onClick={() => run('varmennettu')}><ShieldCheck className="mr-2 h-4 w-4" />Merkitse varmennetuksi</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => run('hylätty')}><ShieldX className="mr-2 h-4 w-4" />Ei voitu varmentaa</Button></div>}
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>;
}

/** Where this person can be proposed and where they are separately approved: one row per service, contract and role, read from the same comparison as the fit view. */
export function ExpertServiceFit({ expert }: { expert: Expert }) {
  const { data, loading, failed } = useRequirementData(); const today = todayIso();
  if (failed) return <p role="alert" className="text-sm text-destructive">Palveluiden vaatimuksia ei voitu lukea.</p>;
  if (loading) return <p className="text-sm text-muted-foreground">Ladataan…</p>;
  const rows = data.cards.filter(c => !c.archived_at).flatMap(card => {
    const version = cardVersion(data.versions, card.id); if (!version) return [];
    const contracts = [null, ...data.contracts.filter(k => k.card_id === card.id && !k.archived_at && (data.requirements.some(r => r.contract_id === k.id && r.version_id === version.id) || data.approvals.some(a => a.contract_id === k.id && a.expert_id === expert.id)))];
    return version.roles.flatMap(role => contracts.map(contract => {
      const base = { requirements: data.requirements, approvals: data.approvals, expertId: expert.id, versionId: version.id, contractId: contract?.id ?? null, role, today };
      return { key: `${card.id}-${role}-${contract?.id ?? ''}`, card, version, role, contract, ready: readiness(compare({ ...base, evidence: data.evidence, judgments: data.judgments })), final: finalStatus({ ...base, versionState: version.state }) };
    }));
  });
  if (!rows.length) return <p className="text-sm text-muted-foreground">Palvelukortteja ei ole vielä määritelty. Lisää ne näkymässä Palvelut ja vaatimukset.</p>;
  const line = (r: typeof rows[number]) => <li key={r.key} className="flex flex-wrap items-start justify-between gap-2 px-3 py-2 text-sm">
    <div className="min-w-0 flex-1"><p className="break-words font-medium">{r.card.name}{r.contract ? ` · ${r.contract.name}` : ''} · {r.role}</p><p className="break-words text-muted-foreground">{r.ready.label}{r.version.state !== 'voimassa' ? ' · kortti on luonnos' : ''}</p></div>
    <div className="flex shrink-0 flex-wrap items-center gap-2"><Badge variant={isFinal(r.final) ? 'default' : 'outline'}>{FINAL_LABEL[r.final]}</Badge><Button asChild size="sm" variant="ghost"><Link to={fitLink({ card: r.card.id, role: r.role, contract: r.contract?.id, expert: expert.id })}>Avaa arvio<ArrowRight className="ml-2 h-4 w-4" /></Link></Button></div></li>;
  const approved = rows.filter(r => isFinal(r.final)); const others = rows.filter(r => !isFinal(r.final));
  return <div className="space-y-3">
    <div><p className="mb-1 text-sm font-medium">Erikseen hyväksytty ({approved.length})</p>{approved.length ? <ul className="divide-y rounded-md border">{approved.map(line)}</ul> : <p className="text-sm text-muted-foreground">Ei palvelukohtaisia hyväksyntöjä.</p>}</div>
    <div><p className="mb-1 text-sm font-medium">Muut palvelut: voidaanko ehdottaa ({others.length})</p>{others.length ? <ul className="divide-y rounded-md border">{others.map(line)}</ul> : <p className="text-sm text-muted-foreground">Ei muita palveluita.</p>}</div>
    <p className="text-xs text-muted-foreground">Vertailu kertoo vaatimusten tilan, ei päätöstä. Saatavuus näkyy erikseen kohdassa Saatavuus.</p>
  </div>;
}
