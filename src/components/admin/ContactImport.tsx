import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, FileUp, Loader2, RotateCcw, SkipForward, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Choice } from './CrmWorkspace';
import { ListExport } from './ListExport';
import type { CustomerData } from '@/lib/customerRegister';
import { contactHref, MARKETING_STATUS } from '@/lib/contactRegister';
import { cleanText } from '@/lib/customerImport';
import { CONTACT_CHUNK, GROUP_LABELS, applyContactDecisions, buildContactPreview, contactImportErrorText, contactSummary, findContactBatch, groupCounts, loadContactBatchRows, readContactFile, stageContactBatch, toContactDecision, validEmail,
  type ContactDecision, type ContactEdit, type ContactFileRow, type ContactPreviewRow, type Group, type RowStatus, type StoredContactRow } from '@/lib/contactImport';

const PAGE = 50;
const n = (count: number, one: string, many: string) => count === 1 ? `1 ${one}` : `${count} ${many}`;
const STATUS: Record<RowStatus, string> = { valmis: 'Valmis hyväksyttäväksi', tarkista: 'Vaatii päätöksen', estetty: 'Ei voi tuoda', ohitettu: 'Ohitettu', tuotu: 'Jo tuotu' };
const ACTION: Record<string, string> = { luo: 'Uusi yhteyshenkilö', liita: 'Liitetään olemassa olevaan henkilöön', tayta: 'Puhelin täydennetään', ei_muutosta: 'Ei muutosta, lähde lisätään' };
const OUTCOME: Record<string, string> = { luotu_yhteyshenkilo: 'Tuotu uutena', liitetty_yhteyshenkilo: 'Liitetty olemassa olevaan henkilöön', taydennetty: 'Puhelin täydennetty', jo_tuotu: 'Oli jo tuotu', ohitettu: 'Ohitettu', virhe: 'Virhe' };
const HEADERS = ['Rivi', 'Nimi', 'Sähköposti', 'Puhelin', 'Severa-asiakasnumero', 'Asiakas Severassa', 'Asiakas Työtilassa', 'Yksikkö', 'Tila', 'Ehdotus', 'Ryhmät', 'Huomiot', 'Markkinointikäyttö'];
const exportRows = (rows: ContactPreviewRow[]) => rows.map(p => [p.rowNo, p.name, p.email, p.phone, p.customerNo, cleanText(p.raw.customer_name), p.org?.name ?? '', p.unit?.name ?? '', STATUS[p.status], p.action ? ACTION[p.action] : '', p.groups.map(g => GROUP_LABELS[g]).join(', '), p.notes.join(' '), MARKETING_STATUS]);

/** Admin-only import of Severa contact persons into the shared contact register. Preview first; every row is approved, changed or skipped by a person.
 *  The customer comes only from the Severa customer number. Changes no offers, orders, sales work, projects, units, customer details or owners, and is never a marketing consent. */
export function ContactImport({ data, onSaved }: { data: CustomerData; onSaved: () => void }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<null | { fileName: string; hash: string; rows: ContactFileRow[] }>(null);
  const [fileError, setFileError] = useState(''); const [reading, setReading] = useState(false);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [stored, setStored] = useState<Record<number, StoredContactRow>>({});
  const [edits, setEdits] = useState<Record<number, ContactEdit>>({});
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [filter, setFilter] = useState('kaikki'); const [limit, setLimit] = useState(PAGE);
  const [confirm, setConfirm] = useState(false); const [busy, setBusy] = useState(false);
  const ctx = useMemo(() => ({ units: data.units ?? [], orgs: data.organizations, contacts: data.contacts, affiliations: data.affiliations ?? [], contactUnits: data.contactUnits ?? [] }), [data]);
  const preview = useMemo(() => file ? buildContactPreview(file.rows, ctx, edits, stored) : [], [file, ctx, edits, stored]);
  const sum = useMemo(() => contactSummary(preview, ctx), [preview, ctx]);
  const counts = groupCounts(preview);
  const shown = preview.filter(p => filter === 'kaikki' || p.groups.includes(filter as Group));
  const chosen = preview.filter(p => selected.has(p.rowNo) && p.status === 'valmis');
  const chosenSum = contactSummary(chosen, ctx);
  const decided = Object.values(stored).filter(s => s.outcome);
  const outcomeRows = (outcomes: string[]) => preview.filter(p => outcomes.includes(stored[p.rowNo]?.outcome ?? ''));
  const have = useMemo(() => new Set([...data.contacts.map(c => c.organization_id), ...(data.affiliations ?? []).map(a => a.organization_id)]), [data]);
  const without = useMemo(() => data.organizations.filter(o => !have.has(o.id)).sort((a, b) => a.name.localeCompare(b.name, 'fi')), [data.organizations, have]);
  const manual = preview.filter(p => p.status === 'tarkista' || p.status === 'estetty');

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setReading(true); setFileError('');
    try {
      const r = await readContactFile(f);
      if (r.error) { setFile(null); setFileError(r.error); return; }
      const existing = await findContactBatch(r.hash);
      if (existing && existing.batch_kind !== 'contacts') { setFile(null); setFileError('Tämä tiedosto on jo käytetty toisenlaiseen tuontiin. Samaa tiedostoa ei voi käyttää yhteyshenkilöiden tuontiin.'); return; }
      setStored(existing ? await loadContactBatchRows(existing.id) : {}); setBatchId(existing?.id ?? null);
      setEdits({}); setSelected(new Set()); setFilter('kaikki'); setLimit(PAGE);
      setFile({ fileName: r.fileName, hash: r.hash, rows: r.rows });
    } catch { setFile(null); setFileError('Tiedostoa ei voitu lukea. Tarkista, että se on Excel- tai CSV-tiedosto.'); }
    finally { setReading(false); if (input.current) input.current.value = ''; }
  };
  const send = async (decisions: ContactDecision[]) => {
    let id = batchId;
    if (!id) {
      if (!file) throw new Error('IMPORT_FILE_INVALID');
      id = await stageContactBatch(file.fileName, file.hash, preview); setBatchId(id); void qc.invalidateQueries({ queryKey: ['customer_import_batches'] });
    }
    const res = await applyContactDecisions(id, decisions);
    setStored(p => ({ ...p, ...Object.fromEntries(res.results.map(r => [r.row_no, r])) }));
    return res;
  };
  const skip = async (rowNo: number) => {
    setBusy(true);
    try { await send([{ row_no: rowNo, decision: 'ohita' }]); setSelected(s => new Set([...s].filter(x => x !== rowNo))); setEdits(e => ({ ...e, [rowNo]: { ...e[rowNo], reopened: false } })); toast.success(`Rivi ${rowNo} ohitettu. Mitään ei tuotu.`); }
    catch (e) { toast.error(contactImportErrorText(e)); } finally { setBusy(false); }
  };
  const approve = async () => {
    const decisions = chosen.map(p => toContactDecision(p, edits[p.rowNo])).filter((d): d is ContactDecision => !!d);
    if (!decisions.length) return;
    setBusy(true);
    try {
      const res = await send(decisions);
      const errors = res.results.filter(r => r.outcome === 'virhe').length;
      setSelected(new Set()); setConfirm(false); onSaved();
      if (errors) toast.error(`${errors} riviä ei voitu tallentaa. Syy näkyy rivillä.`);
      else toast.success(`Tuotu ${n(res.created, 'uusi yhteyshenkilö', 'uutta yhteyshenkilöä')}, liitetty ${res.linked}, täydennetty ${res.filled}. Markkinointikäytön peruste on tarkistamatta.`);
    } catch (e) { toast.error(contactImportErrorText(e)); setConfirm(false); } finally { setBusy(false); }
  };
  const toggle = (rowNo: number, on: boolean) => setSelected(s => { const x = new Set(s); if (on) x.add(rowNo); else x.delete(rowNo); return x; });
  const tab = (id: string, label: string, count: number) => <Button key={id} size="sm" variant={filter === id ? 'default' : 'outline'} aria-pressed={filter === id} disabled={!count && filter !== id} onClick={() => { setFilter(id); setLimit(PAGE); }}>{label} ({count})</Button>;
  const report = (title: string, rows: ContactPreviewRow[]) => <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span>{title}: <strong className="tabular-nums">{rows.length}</strong></span>{rows.length > 0 && <ListExport title={`Yhteyshenkilötuonti – ${title}`} headers={[...HEADERS, 'Tuonnin tulos', 'Virhe']} criteria={`Tiedosto: ${file?.fileName ?? ''} · ${title} · ${rows.length} riviä. Listaus ei ole markkinointilupa.`} rows={() => exportRows(rows).map((x, i) => [...x, OUTCOME[stored[rows[i].rowNo]?.outcome ?? ''] ?? '', rows[i].error ? contactImportErrorText(rows[i].error) : ''])} />}</li>;

  return <section className="space-y-6">
    <div className="space-y-2"><h2 className="text-xl text-keuda-navy-section">Severan yhteyshenkilöiden tuonti</h2>
      <p className="max-w-3xl text-sm text-muted-foreground">Henkilö liitetään asiakkaaseen vain, kun tiedoston Severa-asiakasnumero vastaa Työtilaan tuotua yksikköä – ei nimen eikä sähköpostin verkkotunnuksen perusteella. Sama henkilö tallennetaan kerran ja liitetään kaikkiin asiakkaisiinsa ja yksiköihinsä. Tuonti ei ole markkinointisuostumus, ei lähetä viestejä eikä muuta tarjouksia, tilauksia, projekteja, yksiköitä tai asiakkuusvastaavia.</p></div>
    <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card p-4">
      <input ref={input} type="file" accept=".xlsx,.csv,.txt" className="sr-only" aria-label="Severan yhteyshenkilötiedosto (Excel tai CSV)" onChange={e => void pick(e.target.files?.[0])} />
      <Button variant="secondary" className="font-semibold" disabled={reading} onClick={() => input.current?.click()}>{reading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileUp className="mr-2 h-4 w-4" />}{file ? 'Valitse toinen tiedosto' : 'Valitse tiedosto'}</Button>
      {file ? <p className="min-w-0 break-all text-sm"><strong>{file.fileName}</strong> · {file.rows.length} riviä{batchId && ' · tämä tiedosto on avattu aiemmin, aiemmat päätökset näkyvät riveillä'}</p> : <p className="min-w-0 text-sm text-muted-foreground">Excel (.xlsx) tai CSV Severan yhteystietoluettelosta: Etunimi, Sukunimi, Sähköposti, Matkapuhelin, Puhelin, Asiakkaan nimi, Asiakasnumero ja Y-tunnus.</p>}
    </div>
    {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
    {file && <>
      <dl aria-label="Esikatselun yhteenveto" className="grid grid-cols-2 gap-3 sm:grid-cols-4">{([['Rivejä yhteensä', sum.total], ['Uusia yhteyshenkilöitä', sum.created], ['Olemassa oleviin yhdistettäviä', sum.linked], ['Täydennettäviä', sum.filled], ['Ilman asiakasyhteyttä', sum.noCustomer], ['Tarkistettavia', sum.review], ['Asiakkaita, joille henkilöitä tulossa', sum.customers.length], ['Asiakkaita, joiden yhteyshenkilöpuute korjaantuu', sum.gapFixed]] as const).map(([l, v]) => <div key={l} className="rounded-lg border bg-card p-3"><dt className="text-xs text-muted-foreground">{l}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{v}</dd></div>)}</dl>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground"><p className="min-w-0 flex-1">Arvio koskee rivejä, jotka voidaan tuoda tai jotka odottavat päätöstäsi. Jo tuotuja {sum.done}, ohitettuja {sum.skipped}, ilman sähköpostia tuotavia {sum.noEmail}.</p>
        {sum.customers.length > 0 && <ListExport title="Asiakkaat, joille yhteyshenkilöitä on tulossa" headers={['Asiakas', 'Rivejä', 'Yhteyshenkilö ennestään']} criteria={`Tiedosto: ${file.fileName} · ${sum.customers.length} asiakasta.`} rows={() => sum.customers.map(c => [c.name, c.rows, c.hadContact ? 'Kyllä' : 'Ei'])} />}</div>
      {decided.length > 0 && <section aria-label="Tuonnin raportti" className="rounded-lg border border-primary/40 bg-primary/5 p-4"><h3 className="text-base font-semibold">Tuonnin raportti</h3>
        <ul className="mt-2 divide-y">
          {report('Tuodut uudet yhteyshenkilöt', outcomeRows(['luotu_yhteyshenkilo']))}{report('Olemassa olevaan henkilöön liitetyt', outcomeRows(['liitetty_yhteyshenkilo', 'jo_tuotu']))}{report('Täydennetyt', outcomeRows(['taydennetty']))}
          {report('Käsin tarkistettavat', manual)}{report('Virheeseen jääneet', outcomeRows(['virhe']))}
          <li className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span>Asiakkaat, joilla ei edelleenkään ole yhteyshenkilöä: <strong className="tabular-nums">{without.length}</strong></span>{without.length > 0 && <ListExport title="Asiakkaat ilman yhteyshenkilöä" headers={['Asiakas', 'Y-tunnus']} criteria={`${without.length} asiakasta ilman yhteyshenkilöä.`} rows={() => without.map(o => [o.name, o.business_id ?? ''])} />}</li>
        </ul><p className="mt-2 text-xs text-muted-foreground">Tarjouksia, tilauksia, myyntitöitä, projekteja tai markkinointilupia ei muutettu. Viestejä ei lähetetty.</p></section>}
      <nav aria-label="Esikatselun ryhmät" className="flex flex-wrap gap-2">{tab('kaikki', 'Kaikki rivit', preview.length)}{(Object.keys(GROUP_LABELS) as Group[]).map(g => tab(g, GROUP_LABELS[g], counts[g]))}</nav>
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-lg border bg-background p-3 shadow-sm">
        <Button size="sm" variant="outline" onClick={() => setSelected(new Set(shown.filter(p => p.status === 'valmis').slice(0, CONTACT_CHUNK).map(p => p.rowNo)))}>Valitse seuraavat {CONTACT_CHUNK} valmista</Button>
        {selected.size > 0 && <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Tyhjennä valinta</Button>}
        <p className="min-w-0 flex-1 text-sm" role="status">{chosen.length ? `Valittu ${n(chosen.length, 'rivi', 'riviä')}: uusia henkilöitä ${chosenSum.created}, olemassa oleviin yhdistettäviä ${chosenSum.linked}, täydennettäviä ${chosenSum.filled}.` : 'Valitse hyväksyttävät rivit. Tarkistettavat rivit vaativat ensin päätöksen rivillä.'}</p>
        {shown.length > 0 && <ListExport title="Severan yhteyshenkilötuonnin esikatselu" headers={HEADERS} criteria={`Tiedosto: ${file.fileName} · Ryhmä: ${filter === 'kaikki' ? 'Kaikki rivit' : GROUP_LABELS[filter as Group]} · ${shown.length} riviä. Listaus ei ole markkinointilupa.`} rows={() => exportRows(shown)} />}
        <Button disabled={!chosen.length || busy} onClick={() => setConfirm(true)}><Upload className="mr-2 h-4 w-4" />Hyväksy valitut ({chosen.length})</Button>
      </div>
      {shown.length === 0 ? <p className="border-y py-10 text-center text-sm text-muted-foreground">Ei rivejä tässä ryhmässä.</p>
        : <ul className="space-y-3">{shown.slice(0, limit).map(p => <ContactRowItem key={p.rowNo} p={p} edit={edits[p.rowNo] ?? {}} orgName={id => data.organizations.find(o => o.id === id)?.name ?? 'toinen asiakas'} selected={selected.has(p.rowNo)} busy={busy} onToggle={on => toggle(p.rowNo, on)} onEdit={patch => setEdits(e => ({ ...e, [p.rowNo]: { ...e[p.rowNo], ...patch } }))} onSkip={() => void skip(p.rowNo)} />)}</ul>}
      {shown.length > limit && <div className="text-center"><Button variant="outline" onClick={() => setLimit(l => l + PAGE)}>Näytä lisää ({shown.length - limit} riviä jäljellä)</Button></div>}
    </>}
    <AlertDialog open={confirm} onOpenChange={o => { if (!busy) setConfirm(o); }}><AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>Tuodaanko {n(chosen.length, 'rivi', 'riviä')}?</AlertDialogTitle><AlertDialogDescription>Syntyy {n(chosenSum.created, 'uusi yhteyshenkilö', 'uutta yhteyshenkilöä')}, olemassa olevaan henkilöön yhdistetään {chosenSum.linked} riviä ja puhelin täydennetään {chosenSum.filled} henkilölle. Olemassa olevia tietoja ei korvata. Tuonti ei ole markkinointisuostumus, eikä kenellekään lähetetä viestiä.</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel disabled={busy}>Peruuta</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e => { e.preventDefault(); void approve(); }}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Tuo valitut</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent></AlertDialog>
  </section>;
}

function ContactRowItem({ p, edit, orgName, selected, busy, onToggle, onEdit, onSkip }: { p: ContactPreviewRow; edit: ContactEdit; orgName: (id: string) => string; selected: boolean; busy: boolean; onToggle: (on: boolean) => void; onEdit: (patch: ContactEdit) => void; onSkip: () => void }) {
  const [mail, setMail] = useState(p.email);
  const open = !['tuotu', 'ohitettu'].includes(p.status);
  const wrongMail = p.needs.includes('email') || (edit.email !== undefined && cleanText(p.raw.email) !== '' && !validEmail(cleanText(p.raw.email).toLowerCase()));
  const sameNameChoice = open && !p.email && (p.sameName.length > 0 || !!edit.contactId);
  return <li data-testid={`contact-row-${p.rowNo}`} className={`rounded-lg border bg-card p-4 ${p.status === 'valmis' ? 'border-l-4 border-l-primary' : !open ? 'opacity-75' : 'border-l-4 border-l-destructive/60'}`}>
    <div className="flex items-start gap-3">
      <Checkbox className="mt-1" aria-label={`Valitse rivi ${p.rowNo}: ${p.name || 'nimetön'}`} disabled={p.status !== 'valmis'} checked={selected && p.status === 'valmis'} onCheckedChange={v => onToggle(v === true)} />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="min-w-0 break-words font-semibold">{p.name || 'Nimi puuttuu'} <span className="text-xs font-normal text-muted-foreground">rivi {p.rowNo}</span></p>
          <div className="flex flex-wrap gap-1">{p.action && open && <Badge variant="outline" className="whitespace-normal font-normal">{ACTION[p.action]}</Badge>}{!p.email && <Badge variant="outline" className="whitespace-normal">Ei sähköpostia</Badge>}<Badge variant={p.status === 'valmis' ? 'secondary' : p.status === 'estetty' || p.status === 'tarkista' ? 'destructive' : 'outline'} className="whitespace-normal">{STATUS[p.status]}</Badge></div>
        </div>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><dt className="text-xs text-muted-foreground">Sähköposti</dt><dd className="break-all">{p.email || '–'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Puhelin</dt><dd className="break-words">{p.phone || '–'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Asiakas Työtilassa (Severa-asiakasnumero {p.customerNo || '–'})</dt><dd className="break-words">{p.org ? <>{p.org.name}{p.unit && p.unit.name !== p.org.name && <> · yksikkö {p.unit.name}</>}{p.org.business_id && <span className="text-muted-foreground"> · {p.org.business_id}</span>}</> : 'Ei löytynyt numerolla'}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Asiakas Severassa</dt><dd className="break-words">{cleanText(p.raw.customer_name) || '–'}{cleanText(p.raw.job_title) && <span className="text-muted-foreground"> · {cleanText(p.raw.job_title)}</span>}</dd></div>
        </dl>
        {p.existing && open && <p className="rounded-md bg-muted px-3 py-2 text-xs">Työtilassa: <Link className="font-medium text-primary underline" to={contactHref(p.existing.id)}>{p.existing.name}</Link> · {orgName(p.existing.organization_id)} · {p.existing.email ?? 'ei sähköpostia'} · {p.existing.phone ?? 'ei puhelinta'}</p>}
        {open && (p.needs.length > 0 || p.edited || sameNameChoice) && <div className="grid gap-3 rounded-md border border-dashed p-3 sm:grid-cols-2">
          {wrongMail && <div className="space-y-1 sm:col-span-2"><Label htmlFor={`ci-mail-${p.rowNo}`}>Korjattu sähköposti</Label><div className="flex flex-col gap-2 sm:flex-row"><Input id={`ci-mail-${p.rowNo}`} type="email" maxLength={254} value={mail} onChange={e => setMail(e.target.value)} /><Button size="sm" variant="secondary" className="shrink-0" disabled={!validEmail(mail.trim().toLowerCase())} onClick={() => onEdit({ email: mail.trim().toLowerCase() })}>Käytä tätä osoitetta</Button><Button size="sm" variant="outline" className="shrink-0" onClick={() => { setMail(''); onEdit({ email: '' }); }}>Tuo ilman sähköpostia</Button></div></div>}
          {(p.needs.includes('same_email') || edit.samePerson) && <label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={!!edit.samePerson} onCheckedChange={v => onEdit({ samePerson: v === true })} />Sama henkilö: sähköposti kuuluu yhdelle henkilölle, vaikka nimi on kirjoitettu eri tavalla</label>}
          {sameNameChoice && <Choice label="Samanniminen henkilö Työtilassa" value={edit.contactId ?? 'none'} onChange={v => onEdit({ contactId: v === 'none' ? undefined : v, distinct: false })} options={[['none', 'Ei valittu'], ...[...p.sameName, ...(p.existing && edit.contactId ? [p.existing] : [])].map(c => [c.id, `Sama henkilö: ${c.name} (${c.email ?? 'ei sähköpostia'})`] as [string, string])]} />}
          {(p.needs.includes('same_name') || edit.distinct) && <label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={!!edit.distinct} onCheckedChange={v => onEdit({ distinct: v === true, ...(v === true ? { contactId: undefined } : {}) })} />Eri henkilö: tuo erillisenä yhteyshenkilönä</label>}
          {(p.needs.includes('business_id') || edit.confirmCustomer) && <label className="flex items-start gap-2 text-sm"><Checkbox className="mt-0.5" checked={!!edit.confirmCustomer} onCheckedChange={v => onEdit({ confirmCustomer: v === true })} />Asiakasnumero {p.customerNo} on oikea; liitä asiakkaaseen {p.org?.name}</label>}
        </div>}
        {p.notes.length > 0 && <ul className="list-inside list-disc space-y-0.5 text-xs text-muted-foreground">{p.notes.map(x => <li key={x}>{x}</li>)}</ul>}
        {p.error && <p role="alert" className="text-sm text-destructive">Tuonti ei onnistunut: {contactImportErrorText(p.error)}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          {p.status === 'tuotu' ? <>{p.importedContactId && <Button asChild size="sm" variant="outline"><Link to={contactHref(p.importedContactId)}>Avaa henkilökortti<ArrowUpRight className="ml-2 h-4 w-4" /></Link></Button>}{p.importedOrgId && <Button asChild size="sm" variant="ghost"><Link to={`/admin/asiakkaat/${encodeURIComponent(p.importedOrgId)}?osio=yhteyshenkilot`}>Avaa asiakaskortti<ArrowUpRight className="ml-2 h-4 w-4" /></Link></Button>}</>
            : p.status === 'ohitettu' ? <Button size="sm" variant="outline" onClick={() => onEdit({ reopened: true })}><RotateCcw className="mr-2 h-4 w-4" />Palauta käsittelyyn</Button>
            : <Button size="sm" variant="ghost" disabled={busy} onClick={onSkip}><SkipForward className="mr-2 h-4 w-4" />Ohita</Button>}
        </div>
      </div>
    </div>
  </li>;
}
