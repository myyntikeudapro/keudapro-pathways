import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { customerLinkHref, importedCustomerHref } from '@/lib/workspaceNextStep';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, FileUp, Loader2, Lock, Search, Sparkles } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { RegistryResults } from './RegistryLookup';
import { registryByBusinessId, registryLookupTerm } from '@/lib/ytj';
import { findOrganizations, normalizeBusinessId } from '@/lib/customerLink';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { buildCallPayload, buildSourceDocs, callSourceText, lockedBusinessIdConflict, normalizeCallExtras, sourceFilePath, SOURCE_RPC, type CallStep } from '@/lib/offerImport';
import { CallNotesRecorder } from './CallNotesRecorder';
import { backfill, cardContact, carryOver, contactNote, missingLater } from '@/lib/offerCapture';
import { DOCUMENT_ACCEPT, MAX_DOCUMENT_BYTES, documentKind, documentText, pdfText } from '@/lib/documentText';
import { BILLING_LABELS, DATE_FIELDS, FIELD_GROUPS, FIELD_LABELS, LONG_FIELDS, attachmentsText, buildImportCommand, fieldsToValues, importErrorMessage, normalizeExtraction, validateForm, type ImportFieldKey, type ImportFields } from '@/lib/offerImport';

type LeadOption = { id: string; name: string; organization: string | null };
/** A card-started import is locked to the card and its already linked customer. */
export type LockedLead = { id: string; organizationName: string; businessId: string; contactName?: string | null; contactEmail?: string | null };
const MAX_TEXT = 60000;

const defaultClose = () => { const d = new Date(); d.setDate(d.getDate() + 30); return d.toISOString().slice(0, 10); };

/** Without `open` the dialog renders its own trigger button; with `open`/`onOpenChange` it is opened from elsewhere (e.g. the sales page menu). */
export function OfferImportDialog({ leads, onImported, open: controlledOpen, onOpenChange, lockedLead, mode = 'document' }: { leads: LeadOption[]; onImported: () => void; open?: boolean; onOpenChange?: (open: boolean) => void; lockedLead?: LockedLead; mode?: 'document' | 'call' }) {
  const isCall = mode === 'call';
  const navigate = useNavigate();
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = (o: boolean) => { if (onOpenChange) onOpenChange(o); if (controlledOpen === undefined) setInnerOpen(o); };
  const [step, setStep] = useState<'input' | 'review'>('input');
  const [lookup, setLookup] = useState('');
  const knownOrgs = useQuery({ queryKey: ['org_candidates', lookup], enabled: lookup.length >= 3, queryFn: () => findOrganizations(lookup) });
  const [email, setEmail] = useState('');
  const [pdf, setPdf] = useState<{ name: string; text: string; file: File } | null>(null);
  const [extras, setExtras] = useState<{ name: string; text: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<ImportFields | null>(null);
  const [values, setValues] = useState<Record<ImportFieldKey, string> | null>(null);
  const [leadId, setLeadId] = useState('');
  const [expectedClose, setExpectedClose] = useState(defaultClose());
  const [opKey, setOpKey] = useState(() => crypto.randomUUID());
  const [callText, setCallText] = useState('');
  const [summary, setSummary] = useState('');
  const [includeSummary, setIncludeSummary] = useState(true);
  const [steps, setSteps] = useState<CallStep[]>([]);
  const [extractedBid, setExtractedBid] = useState<string | null>(null);
  const source = isCall
    ? (callText.trim() ? callSourceText(callText) : '')
    : [pdf ? `--- Tarjous (${pdf.name}) ---\n${pdf.text}` : '', email.trim() ? `--- Sähköpostikeskustelu ---\n${email.trim()}` : '', attachmentsText(extras)].filter(Boolean).join('\n\n');
  const hasChanges = open && (!!source.trim() || step === 'review');
  const clearDirty = useUnsavedChanges(hasChanges);
  const lockConflict = lockedLead ? lockedBusinessIdConflict(lockedLead.businessId, extractedBid) : null;
  const title = isCall ? 'Sanele puhelun muistiinpanot' : 'Tuo tarjous tai keskustelu';

  const reset = () => { setStep('input'); setEmail(''); setPdf(null); setExtras([]); setFields(null); setValues(null); setLeadId(''); setExpectedClose(defaultClose()); setOpKey(crypto.randomUUID()); setCallText(''); setSummary(''); setIncludeSummary(true); setSteps([]); setExtractedBid(null); setLookup(''); };

  /** Card-locked imports always use the card's customer; the source's own business ID is only compared. */
  const applyLock = (v: Record<ImportFieldKey, string>) => lockedLead ? { ...v, organization_name: lockedLead.organizationName, business_id: lockedLead.businessId } : v;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.type !== 'application/pdf' || file.size > 10 * 1024 * 1024) return toast.error('Valitse enintään 10 Mt:n PDF-tiedosto.');
    setBusy(true);
    try {
      const text = (await pdfText(file)).trim();
      if (!text) toast.error('PDF:stä ei löytynyt tekstiä. Liitä tarjouksen teksti käsin.');
      else setPdf({ name: file.name, text, file });
    } catch { toast.error('PDF:n lukeminen epäonnistui.'); }
    setBusy(false);
  };

  /** Other attachments (PDF, Word, text): only their text is read here and saved as a source on confirmation. */
  const onExtras = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const read: { name: string; text: string }[] = []; const failed: string[] = [];
    for (const file of Array.from(files).slice(0, 5)) {
      try {
        if (!documentKind(file) || file.size > MAX_DOCUMENT_BYTES) throw new Error('UNSUPPORTED');
        const text = (await documentText(file)).trim();
        if (text) read.push({ name: file.name, text }); else failed.push(file.name);
      } catch { failed.push(file.name); }
    }
    if (failed.length) toast.error(`Näistä ei saatu tekstiä: ${failed.join(', ')}. Tuetut: PDF, Word (.docx) ja tekstitiedosto, enintään 15 Mt. Skannatusta kuvasta teksti pitää liittää käsin.`);
    setExtras(prev => [...prev.filter(p => !read.some(r => r.name === p.name)), ...read].slice(0, 5));
    setBusy(false);
  };

  const extract = async () => {
    if (source.length < 20) return toast.error(isCall ? 'Sanele tai kirjoita muistiinpanot ensin.' : 'Liitä sähköpostiketju tai lataa tarjous-PDF.');
    if (source.length > MAX_TEXT) return toast.error('Teksti on liian pitkä (enintään 60 000 merkkiä).');
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('offer-import-extract', { body: isCall ? { text: source, source_kind: 'call' } : { text: source } });
    setBusy(false);
    if (error || !data?.fields) {
      let msg = 'Poiminta epäonnistui. Voit täyttää tiedot käsin.';
      try { const body = await (error as { context?: Response })?.context?.json(); if (body?.error) msg = body.error; } catch { /* keep default */ }
      toast.error(msg);
      const blank = normalizeExtraction({}, source);
      setFields(blank); setValues(applyLock(fieldsToValues(blank))); setExtractedBid(null); setSummary(''); setSteps([]); setStep('review');
      return;
    }
    const read = normalizeExtraction(data.fields, source);
    // The source's own business ID is compared with the card before any backstop proposal is added.
    setExtractedBid(read.business_id.value);
    const norm = cardContact(backfill(read, source), lockedLead ? { name: lockedLead.contactName, email: lockedLead.contactEmail } : null);
    setFields(norm); setValues(applyLock(fieldsToValues(norm)));
    if (isCall) { const extras = normalizeCallExtras(data.call, source); setSummary(extras.summary.value ?? ''); setSteps(extras.next_steps); }
    setStep('review');
  };

  const confirm = async () => {
    if (!values) return;
    if (lockConflict) return toast.error(lockConflict);
    const form = { leadId: lockedLead ? lockedLead.id : leadId || null, values: applyLock(values), expectedClose, serviceKey: null, sourceText: source, lockedToLead: !!lockedLead };
    const check = validateForm(form);
    const call = isCall ? buildCallPayload(summary, includeSummary, steps) : null;
    const errors = [...check.errors, ...(call && 'errors' in call ? call.errors : [])];
    if (errors.length) return toast.error(errors.join(' · '));
    setBusy(true);
    const cmd = buildImportCommand(form, opKey);
    // The original PDF goes to private storage first; the database links it only if the import commits.
    const path = pdf ? sourceFilePath(opKey) : null;
    if (pdf && path) {
      const up = await supabase.storage.from('crm-source-files').upload(path, pdf.file, { contentType: 'application/pdf', upsert: false });
      if (up.error && !/exists|duplicate/i.test(up.error.message)) { setBusy(false); return toast.error('Alkuperäisen PDF:n tallennus epäonnistui. Mitään ei kirjattu.'); }
    }
    const sources = buildSourceDocs({ pdf: pdf ? { name: pdf.name, text: pdf.text, storagePath: path } : null, email: isCall ? '' : email, call: isCall ? callText : '', attachments: isCall ? [] : extras });
    const { data, error } = await supabase.rpc(SOURCE_RPC, { ...cmd.args, p_sources: sources, ...(call && 'payload' in call ? { p_call: call.payload } : {}) } as any);
    if (error) {
      // Unlinked upload is removed so no file is left without its import (storage policy allows only unlinked removal).
      if (path && !/OP_KEY_REUSED/.test(error.message)) await supabase.storage.from('crm-source-files').remove([path]);
      setBusy(false);
      return toast.error(importErrorMessage(error.message));
    }
    const res0 = data as { organization_id?: string };
    // Official company facts are fetched and stored by the server for the saved business ID; a failed lookup never undoes the import.
    const savedBid = lockedLead ? null : normalizeBusinessId(form.values.business_id);
    if (savedBid && res0?.organization_id) await registryByBusinessId(savedBid, res0.organization_id).catch(() => undefined);
    setBusy(false);
    const res = data as { organization_id?: string; lead_id?: string; offer_id?: string; sources_saved?: number; replayed?: boolean; call_summary_saved?: boolean; tasks_saved?: number };
    const callNote = isCall && !res.replayed ? ` ${res.call_summary_saved ? 'Puhelun yhteenveto kirjattu historiaan. ' : ''}Tehtäviä lisätty: ${res.tasks_saved ?? 0}.` : '';
    toast.success(`${res.replayed ? 'Tuonti oli jo kirjattu – mitään ei tallennettu kahdesti. ' : lockedLead ? 'Tarjousluonnos kirjattu tälle kortille. ' : 'Tiedot kirjattu: asiakas ja tarjousluonnos. '}Lähteitä tallennettu erikseen: ${res.sources_saved ?? 0}.${callNote} Tilausta ei vahvistettu.`);
    clearDirty(); onImported(); setOpen(false); reset();
    if (lockedLead) return;
    const destination = importedCustomerHref(res);
    if (destination) navigate(destination);
  };

  const setValue = (k: ImportFieldKey, v: string) => setValues(prev => (prev ? { ...prev, [k]: v } : prev));
  const setStepAt = (i: number, patch: Partial<CallStep>) => setSteps(prev => prev.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const lockedField = (k: ImportFieldKey) => !!lockedLead && (k === 'organization_name' || k === 'business_id');

  return <Dialog open={open} onOpenChange={o => { if (!o && (busy || (hasChanges && !window.confirm('Hylätäänkö tuonnin tallentamattomat tiedot?')))) return; if (!o) clearDirty(); setOpen(o); if (!o) reset(); }}>
    {controlledOpen === undefined && <DialogTrigger asChild><Button variant="secondary" size="sm"><Sparkles className="mr-2 h-4 w-4" />Tuo tarjous tai keskustelu</Button></DialogTrigger>}
    <DialogContent className="ws-dialog ws-area-sales max-h-[90dvh] w-[calc(100vw-1rem)] max-w-3xl overflow-y-auto p-4 sm:p-6">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>Tekoäly ehdottaa tiedot, sinä tarkistat ja vahvistat. Mitään ei tallenneta ennen vahvistusta. Tuonti ei koskaan merkitse kauppaa voitetuksi, vahvista tilausta, lähetä viestejä tai käynnistä laskutusta.</DialogDescription>
      </DialogHeader>
      {lockedLead && <div className="space-y-2"><Button type="button" variant="outline" size="sm" onClick={() => { if (hasChanges && !window.confirm('Asiakasvalinnan vaihtaminen sulkee tuonnin. Hylätäänkö tallentamattomat tiedot?')) return; clearDirty(); setOpen(false); reset(); navigate(customerLinkHref(lockedLead.id)); }}>Muuta asiakasvalintaa</Button><p className="flex items-start gap-2 rounded-md border bg-muted/40 p-2 text-sm"><Lock className="mt-0.5 h-4 w-4 shrink-0" /><span>Kirjataan tälle kortille: <span className="font-medium">{lockedLead.organizationName}</span> ({lockedLead.businessId})</span></p></div>}
      {step === 'input' ? <div className="space-y-4">
        {isCall ? <>
          <CallNotesRecorder disabled={busy} onTranscript={t => setCallText(prev => (prev.trim() ? `${prev.trim()}\n\n${t}` : t))} />
          <div className="space-y-2"><Label htmlFor="call-notes">Muistiinpanot (litteroitu teksti, muokattavissa)</Label><Textarea id="call-notes" rows={8} maxLength={MAX_TEXT - 40} placeholder="Litteroitu teksti ilmestyy tähän. Voit myös kirjoittaa tai liittää muistiinpanot." value={callText} onChange={e => setCallText(e.target.value)} /><p className="text-xs text-muted-foreground">Korjaa tunnistusvirheet ennen poimintaa. Teksti tallentuu kortin lähdeaineistoksi vasta vahvistettaessa.</p></div>
        </> : <>
          <div className="space-y-2"><Label htmlFor="import-email">Sähköpostiketju tai muu teksti</Label><Textarea id="import-email" rows={10} maxLength={MAX_TEXT} placeholder="Liitä tähän sähköpostikeskustelu tai tarjouksen teksti" value={email} onChange={e => setEmail(e.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="import-pdf">Tarjous-PDF (alkuperäinen tiedosto tallennetaan yksityisesti vasta vahvistettaessa)</Label><Input id="import-pdf" type="file" accept="application/pdf" disabled={busy} onChange={e => onFile(e.target.files?.[0])} />{pdf && <p className="text-xs text-muted-foreground">Luettu: {pdf.name} · {pdf.text.length.toLocaleString('fi-FI')} merkkiä</p>}</div>
          <div className="space-y-2"><Label htmlFor="import-extras">Muut liitteet, esim. ohjelma tai tarvekuvaus (PDF, Word tai teksti, enintään 5)</Label><Input id="import-extras" type="file" multiple accept={DOCUMENT_ACCEPT} disabled={busy} onChange={e => { void onExtras(e.target.files); e.target.value = ''; }} />
            {extras.length > 0 && <ul className="space-y-1 text-xs text-muted-foreground">{extras.map(x => <li key={x.name} className="flex items-center justify-between gap-2"><span className="min-w-0 break-words">Luettu: {x.name} · {x.text.length.toLocaleString('fi-FI')} merkkiä</span><Button type="button" variant="ghost" size="sm" className="h-8 shrink-0" onClick={() => setExtras(prev => prev.filter(p => p.name !== x.name))}>Poista</Button></li>)}</ul>}
            <p className="text-xs text-muted-foreground">Liitteistä tallennetaan luettu teksti lähdeaineistoksi. Alkuperäiset tiedostot voit lisätä kortin Tiedostot-välilehdelle.</p></div>
          <p className={`text-xs ${source.length > MAX_TEXT ? 'text-destructive' : 'text-muted-foreground'}`} role="status">Aineistoa yhteensä {source.length.toLocaleString('fi-FI')} / {MAX_TEXT.toLocaleString('fi-FI')} merkkiä.</p>
        </>}
        <div className="flex justify-end"><Button className="h-11" onClick={extract} disabled={busy || source.length < 20}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileUp className="mr-2 h-4 w-4" />}Poimi tiedot</Button></div>
      </div> : values && fields && <div className="space-y-4">
        <p className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />Tarkista jokainen kenttä. Korostetut kentät ovat epävarmoja, tyhjät puuttuvat lähteestä. Asiakas tunnistetaan Y-tunnuksella. Toteutuksen tiedot ja sisältö siirtyvät tarjoukselta ehdotuksina tilaukseen, ohjelmaan ja tuotannolle.</p>
        {(() => { const missing = missingLater(values); const note = contactNote(values); return (missing.length > 0 || note) ? <div className="space-y-1 rounded-md border p-3 text-sm" data-testid="import-missing">
          {missing.length > 0 && <><p className="font-medium">Myöhemmissä vaiheissa kysytään vielä ({missing.length})</p>
            <ul className="flex flex-wrap gap-x-3 gap-y-1">{missing.map(m => <li key={m.key}><button type="button" className="underline" onClick={() => document.getElementById(`f-${m.key}`)?.focus()}>{m.label}</button></li>)}</ul>
            <p className="text-xs text-muted-foreground">Täytä ne nyt, jos tieto on jo olemassa – muuten sama asia kysytään uudelleen tilauksessa, ohjelmassa tai laskutuksessa.</p></>}
          {note && <p className="text-amber-900">{note}</p>}
        </div> : <p className="rounded-md border p-3 text-sm" data-testid="import-missing">Kaikki myöhemmissä vaiheissa kysyttävät tiedot on täytetty.</p>; })()}
        {lockConflict && <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive">{lockConflict}</p>}
        {!lockedLead && (() => { const term = registryLookupTerm(values.organization_name ?? '', values.business_id ?? ''); return <div className="space-y-2 rounded-md border p-2">
          <div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" size="sm" disabled={!term} onClick={() => setLookup(term)}><Search className="mr-2 h-4 w-4" />Hae yrityksen tiedot (YTJ)</Button><p className="text-xs text-muted-foreground">Hakee asiakkaan virallisen nimen ja Y-tunnuksen nimellä tai Y-tunnuksella. Osoite ja muut yritystiedot tallentuvat asiakaskortille.</p></div>
          {lookup && knownOrgs.isSuccess && <RegistryResults query={lookup} known={knownOrgs.data} selected={normalizeBusinessId(values.business_id ?? '')} labels={{ pick: 'Käytä näitä tietoja', picked: 'Tiedot valittu', existing: 'Jo asiakas – käytä näitä tietoja' }} onPick={c => { setValue('organization_name', c.name); setValue('business_id', c.businessId); }} onPickExisting={k => { setValue('organization_name', k.name); if (k.business_id) setValue('business_id', k.business_id); }} />}
        </div>; })()}
        {FIELD_GROUPS.map(g => <fieldset key={g.title} className="space-y-2"><legend className="text-sm font-semibold">{g.title} <span className="font-normal text-muted-foreground">· löytyi {g.keys.filter(k => fields[k].value !== null).length}/{g.keys.length}</span></legend><div className="grid gap-3 sm:grid-cols-2">
          {g.keys.map(k => {
            const f = fields[k]; const uncertain = f.value !== null && f.confidence === 'epavarma';
            return <div key={k} className={`space-y-1 rounded-md border p-2 ${uncertain ? 'border-amber-400 bg-amber-50' : ''} ${k === 'approval_evidence' || LONG_FIELDS[k] ? 'sm:col-span-2' : ''}`} data-field={k}>
              <Label htmlFor={`f-${k}`} className="flex items-center justify-between gap-2 text-xs"><span>{FIELD_LABELS[k]}</span>{uncertain ? <span className="text-amber-800">Epävarma</span> : f.value === null ? <span className="text-muted-foreground">Ei löytynyt</span> : null}</Label>
              {k === 'billing_mode' ? <select id={`f-${k}`} className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={values[k]} onChange={e => setValue(k, e.target.value)}><option value="">Ei tiedossa</option><option value="start">{BILLING_LABELS.start}</option><option value="end">{BILLING_LABELS.end}</option><option value="installments">{BILLING_LABELS.installments}</option></select>
                : k === 'approved' ? <select id={`f-${k}`} className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={values[k]} onChange={e => setValue(k, e.target.value)}><option value="">Ei tiedossa</option><option value="kyllä">Kyllä (ehdotus)</option><option value="ei">Ei</option></select>
                : LONG_FIELDS[k] ? <Textarea id={`f-${k}`} rows={k === 'content' ? 8 : 3} maxLength={LONG_FIELDS[k]} value={values[k]} onChange={e => setValue(k, e.target.value)} />
                : DATE_FIELDS.includes(k) ? <Input id={`f-${k}`} type="date" value={values[k]} onChange={e => setValue(k, e.target.value)} />
                : <Input id={`f-${k}`} value={values[k]} readOnly={lockedField(k)} className={lockedField(k) ? 'bg-muted' : undefined} onChange={e => setValue(k, e.target.value)} />}
              {(() => { const c = carryOver(values)[k]; return c ? <p className="flex flex-wrap items-center gap-2 text-xs text-amber-900">Kohdassa {c.from}: {DATE_FIELDS.includes(k) ? c.value.split('-').reverse().map(Number).join('.') : c.value}. Tallentuu tähän, ellet muuta.<Button type="button" size="sm" variant="outline" className="h-7" onClick={() => setValue(k, c.value)}>Käytä</Button></p> : null; })()}
              {lockedField(k) && <p className="text-xs text-muted-foreground">Kortin asiakas – vaihdetaan asiakasvalinnan kautta.</p>}
              {values[k] !== (f.value ?? '') && <p className="text-xs text-primary">Muokattu käsin</p>}
              {f.quote && <p className="text-xs italic text-muted-foreground">Lähde: ”{f.quote}”</p>}
            </div>;
          })}
        </div></fieldset>)}
        {values.approved === 'kyllä' && <p className="text-sm text-muted-foreground">Hyväksyntä kirjataan vain ehdotuksena asiakkaan historiaan. Tarjousversion hyväksyntä ja tilauksen vahvistus tehdään erikseen.</p>}
        {isCall && <section aria-label="Puhelun yhteenveto ja jatkotoimet" className="space-y-3 rounded-md border p-3">
          <div className="space-y-1">
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-5 w-5" checked={includeSummary} onChange={e => setIncludeSummary(e.target.checked)} />Kirjaa puhelun yhteenveto yhteydenpitohistoriaan</label>
            <Textarea id="call-summary" aria-label="Puhelun yhteenveto" rows={3} maxLength={1800} disabled={!includeSummary} placeholder="Yhteenvetoa ei löytynyt – kirjoita halutessasi." value={summary} onChange={e => setSummary(e.target.value)} />
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Sovitut jatkotoimet {steps.length ? `(${steps.filter(x => x.include).length}/${steps.length} valittu)` : ''}</p>
            {steps.length === 0 && <p className="text-sm text-muted-foreground">Tekstistä ei löytynyt sovittuja jatkotoimia.</p>}
            {steps.map((x, i) => <div key={i} className="space-y-2 rounded-md border p-2" data-step={i}>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={x.include} onChange={e => setStepAt(i, { include: e.target.checked })} />Lisää tehtäväksi</label>
              <div className="grid gap-2 sm:grid-cols-[1fr_11rem]">
                <Input aria-label={`Jatkotoimi ${i + 1}`} maxLength={200} value={x.title} disabled={!x.include} onChange={e => setStepAt(i, { title: e.target.value })} />
                <Input aria-label={`Jatkotoimen ${i + 1} päivämäärä`} type="date" value={x.due_on ?? ''} disabled={!x.include} onChange={e => setStepAt(i, { due_on: e.target.value || null })} />
              </div>
              <p className="text-xs italic text-muted-foreground">Lähde: ”{x.quote}”{!x.due_on && x.include ? ' · Valitse päivämäärä' : ''}</p>
            </div>)}
            <Button type="button" variant="outline" size="sm" disabled={steps.length >= 10} onClick={() => setSteps(prev => [...prev, { title: '', due_on: null, quote: 'Lisätty käsin', include: true }])}>Lisää jatkotoimi</Button>
          </div>
          <p className="text-xs text-muted-foreground">Tehtävät annetaan kortin vastuuhenkilölle. Litteroitu teksti tallentuu kortin lähdeaineistoksi; ääntä ei tallenneta.</p>
        </section>}
        <div className="grid gap-3 sm:grid-cols-2">
          {!lockedLead && <div className="space-y-1"><Label htmlFor="import-lead" className="text-xs">Liitä olemassa olevaan yhteydenottoon (valinnainen)</Label><select id="import-lead" className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={leadId} onChange={e => setLeadId(e.target.value)}><option value="">Luo uusi yhteydenotto</option>{leads.map(l => <option key={l.id} value={l.id}>{l.name}{l.organization ? ` – ${l.organization}` : ''}</option>)}</select></div>}
          <div className="space-y-1"><Label htmlFor="import-close" className="text-xs">Arvioitu päätöspäivä</Label><Input id="import-close" type="date" value={expectedClose} onChange={e => setExpectedClose(e.target.value)} /></div>
        </div>
        <div className="flex flex-wrap justify-between gap-2"><Button variant="outline" disabled={busy} onClick={() => setStep('input')}>Takaisin</Button><Button className="h-11" onClick={confirm} disabled={busy || !!lockConflict}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Vahvista ja kirjaa</Button></div>
      </div>}
    </DialogContent>
  </Dialog>;
}
