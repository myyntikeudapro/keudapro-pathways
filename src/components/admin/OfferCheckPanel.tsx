import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, CircleAlert, Send, Sparkles, Pencil, Save } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { OfferDraftFields } from './OfferDraftFields';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { editedContract, readOfferDocument, offerEditError, type DeliveryDetails } from '@/lib/offerEditing';
import { StepButton } from './StepButton';
import { FLOW_REFOCUS } from '@/hooks/useFlowTaskFocus';
import { customerLinkHref, salesTaskHref } from '@/lib/workspaceNextStep';
import { contractValue, type Contract } from '@/lib/orderReview';
import { APPROVAL_METHODS, approveOfferVersion, type VersionApprovalDraft } from '@/lib/offerVersionApproval';
import { CHECK_FIELDS, MARK_LABEL, applyAiCheck, checkGaps, checkNotes, checkRows, prefillCheck, type AiCheck, type CheckField, type CheckMarks } from '@/lib/offerCheck';

type Loaded = { version: { id: string; versionNo: number; approved: boolean; editRevision: number; details: DeliveryDetails | null; contract: Contract } | null; organization: string | null; contact: string | null; previous: { terms: string | null; payment_terms: string | null } | null; sources: number };

async function loadCheck(offerId: string, leadId: string): Promise<Loaded> {
  const db = supabase as any;
  const v = await db.from('crm_offer_versions').select('*').eq('offer_id', offerId).order('version_no', { ascending: false }).limit(1).maybeSingle();
  if (v.error) throw v.error;
  const lead = await db.from('booking_requests').select('organization_id,contact_id').eq('id', leadId).maybeSingle();
  if (lead.error) throw lead.error;
  const orgId = lead.data?.organization_id ?? null;
  const [org, contact, lines, prev, docs] = await Promise.all([
    orgId ? db.from('crm_organizations').select('name').eq('id', orgId).maybeSingle() : { data: null },
    lead.data?.contact_id ? db.from('crm_contacts').select('name').eq('id', lead.data.contact_id).maybeSingle() : { data: null },
    v.data ? db.from('crm_offer_version_lines').select('*').eq('version_id', v.data.id).order('line_no') : { data: [] },
    orgId ? db.from('crm_offer_versions').select('terms,payment_terms').eq('organization_id', orgId).not('approved_at', 'is', null).neq('offer_id', offerId).order('approved_at', { ascending: false }).limit(1).maybeSingle() : { data: null },
    db.from('crm_source_documents').select('id', { count: 'exact', head: true }).eq('offer_id', offerId),
  ]);
  for (const r of [org, contact, lines, prev, docs]) if ((r as any).error) throw (r as any).error;
  const rows = (lines.data ?? []) as any[];
  const d = v.data;
  return {
    organization: org.data?.name ?? null, contact: contact.data?.name ?? null, previous: prev.data ?? null, sources: (docs as any).count ?? 0,
    version: d ? { id: d.id, versionNo: d.version_no, approved: !!d.approved_at, editRevision: d.edit_revision, details: d.delivery_details, contract: {
      amount: rows.reduce((s, l) => s + Number(l.quantity) * Number(l.unit_price), 0), vat_basis: d.vat_basis, vat_rate: d.vat_rate === null ? null : Number(d.vat_rate), vat_reason: d.vat_reason, content: d.content,
      lines: rows.map(l => ({ line_no: l.line_no, description: l.description, quantity: Number(l.quantity), unit_price: Number(l.unit_price) })),
      starts_on: d.starts_on, ends_on: d.ends_on, terms: d.terms, payment_terms: d.payment_terms, billing_mode: d.billing_mode, billing_installments: d.billing_installments ?? [] } } : null,
  };
}

/**
 * One guided check per offer: known facts prefilled, open items named, one clear step forward.
 * AI only proposes into visibly marked fields; saving, status and the customer's approval are always a person's action.
 * `children` is the manual status control, shown as-is when the offer has no stored version.
 */
export function OfferCheckPanel({ offer, onSaved, children }: { offer: { id: string; title: string; status: string; lead_id: string }; onSaved?: () => void; children?: ReactNode }) {
  const q = useQuery({ queryKey: ['offer_check', offer.id], queryFn: () => loadCheck(offer.id, offer.lead_id) });
  if (q.isPending) return <p role="status" className="text-sm text-muted-foreground">Ladataan tarjouksen tarkistusta…</p>;
  if (q.isError) return <><p role="alert" className="text-sm text-destructive">Tarjouksen tarkistusta ei voitu ladata.</p>{children}</>;
  const v = q.data.version;
  if (!v) return <div className="space-y-2">{children}<p className="text-sm text-muted-foreground">Tällä tarjouksella ei ole tallennettua sisältöä eikä hintarivejä. Tuo tarjous yllä olevalla Tuo tarjous tai keskustelu -toiminnolla, niin tiedot täyttyvät tarkistettaviksi.</p></div>;
  if (v.approved) return <ApprovedVersion offerId={offer.id} version={v} onSaved={onSaved} />;
  return <Check key={`${v.id}:${v.editRevision}`} offer={offer} data={q.data} version={v} onSaved={onSaved} manual={children} />;
}

function ApprovedVersion({ offerId, version, onSaved }: { offerId: string; version: NonNullable<Loaded['version']>; onSaved?: () => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [opKey] = useState(() => crypto.randomUUID());
  const change = async () => {
    setBusy(true);
    try {
      const { error } = await (supabase as any).rpc('crm_offer_change_version', { p_version: version.id, p_expected: version.editRevision, p_op_key: opKey });
      if (error) throw error;
      toast.success('Uusi muutosversio avattu luonnoksena. Aiempi hyväksyntä ja tilaus säilyvät.');
      await qc.invalidateQueries(); onSaved?.();
    } catch (e) { toast.error(offerEditError(e)); } finally { setBusy(false); }
  };
  return <section aria-label="Hyväksytty tarjous" className="space-y-3 rounded-md border p-3">
    <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-primary" />Asiakkaan hyväksyntä on kirjattu tarjousversiolle {version.versionNo}.</p>
    <p className="text-xs text-muted-foreground">Hyväksytty versio säilyy. Muutosversio ei muuta vahvistettua tilausta eikä sen sopimusta.</p>
    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={change}><Pencil className="mr-2 h-4 w-4" />{busy ? 'Avataan…' : 'Tee muutosversio'}</Button>
  </section>;
}

function Check({ offer, data, version, onSaved, manual }: { offer: { id: string; title: string; status: string; lead_id: string }; data: Loaded; version: NonNullable<Loaded['version']>; onSaved?: () => void; manual?: ReactNode }) {
  const [base, setBase] = useState(version.contract);
  const [document, setDocument] = useState(() => readOfferDocument(version.contract.content, version.details));
  const [editing, setEditing] = useState(false);
  const c = editedContract(base, document);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const prefix = `oc-${offer.id.slice(0, 8)}`;
  const [initial] = useState(() => prefillCheck(version.contract, data.previous));
  const [d, setD] = useState<VersionApprovalDraft>(initial.draft);
  const [marks, setMarks] = useState<CheckMarks>(initial.marks);
  const dirty = JSON.stringify(d) !== JSON.stringify(initial.draft) || JSON.stringify(base) !== JSON.stringify(version.contract) || JSON.stringify(document) !== JSON.stringify(readOfferDocument(version.contract.content, version.details));
  const clearDirty = useUnsavedChanges(dirty);
  const [expected, setExpected] = useState(version.editRevision);
  const [approving, setApproving] = useState(offer.status === 'accepted');
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useState<{ state: 'idle' | 'running' | 'done' | 'error'; conflicts: AiCheck['conflicts']; notFound: CheckField[]; filled: CheckField[]; error?: string }>({ state: 'idle', conflicts: [], notFound: [], filled: [] });
  const set = (k: CheckField, value: string) => { setD(x => ({ ...x, [k]: value })); setMarks(m => ({ ...m, [k]: { origin: 'user' } })); };
  const latest = useRef(d); latest.current = d;
  const latestMarks = useRef(marks); latestMarks.current = marks;

  const runAi = async () => {
    setAi(a => ({ ...a, state: 'running', error: undefined }));
    const { data: res, error } = await supabase.functions.invoke('offer-import-extract', { body: { mode: 'check', offer_id: offer.id } });
    if (error || !res?.fields) {
      let message = 'Tekoälytarkistus epäonnistui. Voit täyttää tiedot käsin.';
      try { const body = await (error as any)?.context?.json?.(); if (body?.error) message = body.error; } catch { /* keep default */ }
      setAi(a => ({ ...a, state: 'error', error: message })); return;
    }
    const r = applyAiCheck(latest.current, latestMarks.current, res as AiCheck);
    setD(r.draft); setMarks(r.marks);
    setAi({ state: 'done', conflicts: (res as AiCheck).conflicts ?? [], notFound: r.notFound, filled: r.filled });
  };
  // Runs by itself once per browser session and offer version when there is stored source material to read.
  const auto = useRef(false);
  useEffect(() => {
    const key = `offer-check-ai:${version.id}`;
    if (auto.current || data.sources === 0 || sessionStorage.getItem(key)) return;
    auto.current = true; sessionStorage.setItem(key, '1'); void runAi();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version.id]);

  const saveAttempt = useRef<{ payload: string; key: string } | null>(null);
  const saveDraft = async () => {
    const args = { p_version: version.id, p_expected: expected, p_contract: { ...c, starts_on: d.startsOn || null, ends_on: d.endsOn || null, terms: d.terms || null, payment_terms: d.paymentTerms || null }, p_details: document.details };
    const payload = JSON.stringify(args);
    if (saveAttempt.current?.payload !== payload) saveAttempt.current = { payload, key: crypto.randomUUID() };
    const { data: result, error } = await (supabase as any).rpc('crm_save_offer_draft', { ...args, p_op_key: saveAttempt.current?.key });
    if (error) throw error;
    setExpected(result.edit_revision); clearDirty();
    return result.edit_revision as number;
  };
  const cancel = () => { setBase(version.contract); setDocument(readOfferDocument(version.contract.content, version.details)); setD(initial.draft); setMarks(initial.marks); setEditing(false); };
  const act = async (fn: () => Promise<void>, ok: string, after?: () => void) => {
    setBusy(true);
    try { await fn(); toast.success(ok); await qc.invalidateQueries(); onSaved?.(); after?.(); }
    catch (e) { toast.error(offerEditError(e)); }
    finally { setBusy(false); }
  };
  const setStatus = async (status: string) => { const { error } = await (supabase as any).from('crm_offers').update({ status }).eq('id', offer.id); if (error) throw error; };
  const rows = checkRows(c, d, data);
  const notes = checkNotes(d, new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki' }).format(new Date()));
  const saveGaps = checkGaps(c, d, prefix, 'save');
  const approveGaps = checkGaps(c, d, prefix, 'approve');
  const fieldLabel = (k: CheckField) => CHECK_FIELDS.find(([f]) => f === k)?.[1] ?? k;
  const mark = (k: CheckField) => { const m = marks[k]; if (!m) return null; return <p className="mt-1 break-words text-xs text-keuda-blue"><Sparkles className="mr-1 inline h-3 w-3" />{MARK_LABEL[m.origin]}{m.unsure ? ' (epävarma)' : ''}{m.origin === 'ai' && m.quote ? <span className="text-muted-foreground"> · Lähde: ”{m.quote}”</span> : null}</p>; };
  const field = (k: CheckField, type = 'text', placeholder?: string) => <div className="min-w-0"><label htmlFor={`${prefix}-${k}`} className="text-xs text-muted-foreground">{fieldLabel(k)}</label><Input id={`${prefix}-${k}`} type={type} value={d[k]} placeholder={placeholder} onChange={e => set(k, e.target.value)} />{mark(k)}</div>;
  const customerOpen = !data.organization || !data.contact;

  return <section aria-label={`Tarjouksen tarkistus: ${offer.title}`} className="space-y-4 rounded-md border border-keuda-blue/30 bg-keuda-blue/5 p-3">
    <div className="flex flex-wrap items-start justify-between gap-2"><h4 className="font-semibold text-keuda-blue">Tarjouksen tarkistus · versio {version.versionNo}</h4><Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}><Pencil className="mr-2 h-4 w-4" />Muokkaa tietoja</Button><p className="text-sm text-muted-foreground">Tiedossa olevat tiedot on täytetty valmiiksi. Tarkista merkityt kohdat ja valitse lopuksi, missä vaiheessa tarjous on.</p></div>
    <ul className="divide-y rounded-md border bg-background text-sm">{rows.map(r => <li key={r.key} className="flex items-start gap-2 px-3 py-2">{r.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-label="Kunnossa" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-label="Puuttuu" />}<span className="w-28 shrink-0 font-medium sm:w-40">{r.label}</span><span className="min-w-0 break-words text-muted-foreground">{r.value}{r.key === 'customer' && customerOpen && <> · <Link className="text-keuda-blue underline" to={customerLinkHref(offer.lead_id)}>Valitse asiakas ja yhteyshenkilö</Link></>}</span></li>)}</ul>
    {editing && <OfferDraftFields prefix={prefix} contract={base} document={document} onContract={setBase} onDocument={setDocument} />}
    <details className="text-sm"><summary className="cursor-pointer text-muted-foreground">Näytä tarjouksen sisältö ja rivit</summary><div className="space-y-1 border-l-2 border-border pl-3 pt-2"><p className="whitespace-pre-wrap break-words">{c.content || 'Sisältö puuttuu'}</p><p className="whitespace-pre-wrap break-words">{contractValue('lines', c.lines)}</p><p>{contractValue('vat_basis', c.vat_basis)} · Laskutustapa: {contractValue('billing_mode', c.billing_mode)}</p></div></details>
    <div className="grid gap-3 sm:grid-cols-2">{field('startsOn', 'date')}{field('endsOn', 'date')}{field('paymentTerms', 'text', 'esim. 14 päivää netto')}<div className="min-w-0 sm:col-span-2"><label htmlFor={`${prefix}-terms`} className="text-xs text-muted-foreground">{fieldLabel('terms')}</label><Textarea id={`${prefix}-terms`} rows={3} value={d.terms} placeholder="esim. KeudaPRO:n yleiset sopimusehdot" onChange={e => set('terms', e.target.value)} />{mark('terms')}</div></div>
    {notes.map(n => <p key={n} className="flex items-start gap-2 text-sm text-amber-700"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{n}</p>)}

    <div className="space-y-2 rounded-md border border-dashed bg-background p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" size="sm" disabled={ai.state === 'running'} onClick={runAi}><Sparkles className="mr-2 h-4 w-4" />{ai.state === 'running' ? 'Tekoäly tarkistaa…' : ai.state === 'done' ? 'Tarkista uudelleen tekoälyllä' : 'Tekoäly: tarkista ja täydennä'}</Button><span className="text-xs text-muted-foreground">{data.sources > 0 ? `Lukee tarjouksen ${data.sources} tallennettua lähdettä ja yhteydenpitomerkinnät.` : 'Tarjouksella ei ole tallennettua lähdeaineistoa; tekoäly lukee vain yhteydenpitomerkinnät.'} Tekoäly vain ehdottaa – sinä tallennat ja hyväksyt.</span></div>
      {ai.state === 'running' && <p role="status">Tekoäly käy lähdeaineistoa läpi…</p>}
      {ai.state === 'error' && <p role="alert" className="text-destructive">{ai.error}</p>}
      {ai.state === 'done' && <div role="status" className="space-y-2">
        <p>{ai.filled.length ? `Tekoäly täydensi: ${ai.filled.map(fieldLabel).join(', ')}. Tarkista ehdotukset kentistä.` : 'Tekoäly ei löytänyt lähteistä uutta täydennettävää.'}</p>
        {ai.notFound.length > 0 && <p className="text-muted-foreground">Ei löydy aineistosta: {ai.notFound.map(fieldLabel).join(', ')} – kysy asiakkaalta tai kirjaa itse.</p>}
        {ai.conflicts.length > 0 && <div><p className="font-medium text-amber-700">Lähteissä on eri tieto kuin tarjouksella:</p><ul className="mt-1 space-y-1">{ai.conflicts.map((x, i) => <li key={i} className="break-words border-l-2 border-amber-400 pl-2"><span className="font-medium">{x.topic}:</span> tarjouksella {x.offer_value}, lähteessä {x.source_value}<span className="block text-xs text-muted-foreground">”{x.quote}”</span></li>)}</ul></div>}
      </div>}
    </div>

    <div className="flex flex-wrap gap-2">
<StepButton variant="outline" busy={busy} onMissing={() => setEditing(true)} missing={saveGaps} onRun={() => act(async () => { await saveDraft(); }, 'Tarkistetut tiedot tallennettu')}><Save className="mr-2 h-4 w-4" />Tallenna muutokset</StepButton><Button type="button" variant="ghost" disabled={busy} onClick={cancel}>Peruuta muutokset</Button>
    </div>
    {!approving ? <div className="space-y-2">
      <p className="text-sm font-medium">Missä vaiheessa tarjous on?</p>
      <div className="flex flex-wrap gap-2">
        {offer.status === 'draft' && <StepButton variant="outline" busy={busy} onMissing={() => setEditing(true)} missing={saveGaps} onRun={() => act(async () => { await saveDraft(); await setStatus('sent'); }, 'Tarjous merkitty lähetetyksi. Mitään ei lähetetty asiakkaalle.')}><Send className="mr-2 h-4 w-4" />Merkitse lähetetyksi</StepButton>}
        <StepButton busy={busy} missing={saveGaps} onRun={() => { setApproving(true); window.setTimeout(() => window.document.getElementById(`${prefix}-${approveGaps.find(g => g.focus)?.focus?.split('-').pop() ?? 'method'}`)?.focus(), 0); }}><CheckCircle2 className="mr-2 h-4 w-4" />Asiakas hyväksyi – kirjaa hyväksyntä</StepButton>

        {offer.status === 'sent' && <Button type="button" variant="ghost" disabled={busy} onClick={() => act(() => setStatus('declined'), 'Tarjous merkitty hylätyksi')}>Asiakas hylkäsi</Button>}
      </div>
      {offer.status === 'draft' && <p className="text-xs text-muted-foreground">Merkintä ei lähetä tarjousta – lähetä se asiakkaalle itse.</p>}
    </div> : <div className="space-y-3 rounded-md border border-amber-300 bg-amber-50/60 p-3">
      <p className="text-sm font-medium">Kirjaa asiakkaan hyväksyntä tarjousversiolle {version.versionNo}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="min-w-0"><label htmlFor={`${prefix}-method`} className="text-xs text-muted-foreground">Miten asiakas hyväksyi</label><select id={`${prefix}-method`} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={d.method} onChange={e => set('method', e.target.value)}><option value="">Valitse</option>{APPROVAL_METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>{mark('method')}</div>
        {field('note', 'text', 'esim. Emilia Pesosen sähköposti 26.11.2026')}
      </div>
      <p className="text-xs text-muted-foreground">Hyväksynnän jälkeen tätä versiota ei voi enää muuttaa. Kirjaus ei vahvista tilausta, laskuta eikä lähetä viestejä.</p>
      <div className="flex flex-wrap gap-2">
        <StepButton busy={busy} onMissing={() => setEditing(true)} missing={approveGaps} onRun={() => act(async () => { const revision = await saveDraft(); await approveOfferVersion(supabase as any, version.id, d, revision); clearDirty(); if (offer.status !== 'accepted') await setStatus('accepted'); },
          'Asiakkaan hyväksyntä kirjattu. Vahvista tilaus seuraavaksi.', () => { navigate(salesTaskHref(offer.lead_id, 'order', offer.id)); window.dispatchEvent(new Event(FLOW_REFOCUS)); })}><CheckCircle2 className="mr-2 h-4 w-4" />Kirjaa hyväksyntä ja siirry tilaukseen</StepButton>
        {offer.status !== 'accepted' && <Button type="button" variant="ghost" disabled={busy} onClick={() => setApproving(false)}>Peruuta</Button>}
      </div>
    </div>}
    {manual && <details className="text-sm"><summary className="cursor-pointer text-muted-foreground">Muuta tilaa käsin</summary><div className="pt-2">{manual}</div></details>}
  </section>;
}
