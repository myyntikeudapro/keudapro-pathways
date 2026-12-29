import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ExternalLink, FileUp, Loader2, PenLine, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Choice } from './CrmWorkspace';
import { StepButton } from './StepButton';
import { CallNotesRecorder } from './CallNotesRecorder';
import { ProductPricingFields } from './ProductPricingFields';
import { NetvisorProductPanel } from './NetvisorProductPanel';
import { NO_PRODUCT_CODE_TEXT } from '@/lib/productRegister';
import { pricingErrors } from '@/lib/productPricing';
import { CatalogOfferings } from './CatalogOfferings';
import { OfferHistoryList } from './OfferProduct';
import { catalogDb as db, personLabel, useProductLists, type CatalogAct, type CatalogData } from './catalogData';
import { DELIVERY_TYPES, INVOICERS, NONE, PRODUCTION_MODELS, focusLabel, listOptions, type FocusArea } from '@/lib/productClassification';
import { PRODUCT_STATUS, catalogPath } from '@/lib/catalog';
import { money, type TeamMember } from '@/lib/crm';
import { DOCUMENT_ACCEPT, MAX_DOCUMENT_BYTES, documentKind, documentText } from '@/lib/documentText';
import {
  PRODUCT_AREAS, PRODUCT_FIELD_LABELS, REVIEW_INTERVALS, REVIEW_LABEL, areaLabel, emptyForm, fiDate, formFields, formOf, isArchived, normalizeProductProposal,
  productError, productErrors, proposalToForm, publicationLabel, reviewDue, reviewState, type Product, type ProductForm, type ProductImportKey, type ProductProposal, type ReviewState,
} from '@/lib/productRegister';

const MAX_TEXT = 60000;
const fieldId = (k: string) => `tuote-${k}`;
const TONE: Record<ReviewState, string> = { ajan_tasalla: 'border-emerald-600/40 bg-emerald-50 text-emerald-900', pian: 'border-amber-500/50 bg-amber-50 text-amber-900', vanhentunut: 'border-destructive/50 bg-destructive/10 text-destructive', ei_tarkistettu: 'border-border bg-muted text-foreground' };

export function ReviewBadge({ product, now }: { product: Product; now: Date }) {
  const s = reviewState(product, now);
  return <Badge variant="outline" className={TONE[s]}>{REVIEW_LABEL[s]}</Badge>;
}

/** Shared fields of the add form and the product card; `proposal` shows the AI source quote under each proposed field. */
function ProductFields({ form, set, team, proposal, disabled }: { form: ProductForm; set: (patch: Partial<ProductForm>) => void; team: TeamMember[]; proposal?: ProductProposal | null; disabled?: boolean }) {
  const hint = (k: ProductImportKey) => {
    const p = proposal?.[k];
    if (!p) return null;
    if (p.value === null) return <p className="text-xs text-muted-foreground">Ei löytynyt lähteestä – täytä itse tai jätä tyhjäksi.</p>;
    return <p className={`flex items-start gap-1 text-xs ${p.confidence === 'varma' ? 'text-muted-foreground' : 'text-amber-800'}`}>
      {p.confidence !== 'varma' && <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />}
      <span className="min-w-0 break-words">{p.quote ? <>Lähde: ”{p.quote}”</> : 'Tekoälyn ehdotus ilman löytynyttä lainausta – tarkista.'}</span>
    </p>;
  };
  const text = (k: 'name' | 'target_group' | 'duration_text' | 'delivery_mode' | 'price_text', label: string, placeholder?: string) => <div className="space-y-1">
    <Label htmlFor={fieldId(k)}>{label}</Label>
    <Input id={fieldId(k)} value={form[k]} disabled={disabled} placeholder={placeholder} onChange={e => set({ [k]: e.target.value })} />
    {hint(k)}
  </div>;
  const lists = useProductLists();
  const pickOne = (k: 'category_id' | 'focus_area_id' | 'delivery_type' | 'production_model' | 'invoicer', label: string, options: [string, string][]) =>
    <Choice id={fieldId(k)} label={label} value={form[k] || NONE} onChange={v => !disabled && set({ [k]: v === NONE ? '' : v })} options={options} />;
  const fixed = (list: [string, string][]): [string, string][] => [[NONE, 'Ei valittu'], ...list];
  const owners = team.map(u => [u.id, u.email] as [string, string]);
  const ownerOptions = (id: string) => (owners.some(([v]) => v === id) ? owners : [[id, personLabel(team, id)] as [string, string], ...owners]);
  return <div className="grid gap-3 sm:grid-cols-2">
    <div className="sm:col-span-2">{text('name', 'Tuotteen nimi *')}</div>
    <div className="space-y-1"><Choice id={fieldId('service_key')} label="Palvelualue *" value={form.service_key} onChange={v => !disabled && set({ service_key: v })} options={PRODUCT_AREAS} />{hint('service_key')}</div>
    {text('price_text', 'Hinnan lisätieto', 'Esim. sisältää materiaalit')}
    <div className="space-y-1 sm:col-span-2">
      <Label htmlFor={fieldId('description')}>Kuvaus</Label>
      <Textarea id={fieldId('description')} rows={4} value={form.description} disabled={disabled} onChange={e => set({ description: e.target.value })} />
      {hint('description')}
    </div>
    <div className="sm:col-span-2">{text('target_group', 'Kohderyhmä', 'Kenelle tuote on tarkoitettu')}</div>
    {text('duration_text', 'Kesto', 'Esim. 2 h')}
    {text('delivery_mode', 'Toteutustapa', 'Esim. Teams tai lähiopetus')}
    <div className="space-y-1 sm:col-span-2">
      <Label htmlFor={fieldId('public_path')}>Verkkosivun osoite</Label>
      <Input id={fieldId('public_path')} value={form.public_path} disabled={disabled} placeholder="Esim. /osaaminen tai https://…" onChange={e => set({ public_path: e.target.value })} />
      <p className="text-xs text-muted-foreground">Sivu, jolla tuote esitellään. Osoitteen muuttaminen ei muuta verkkosivua.</p>
    </div>
    <Choice label="Myynnin vastuuhenkilö" value={form.sales_owner_id} onChange={v => !disabled && set({ sales_owner_id: v })} options={ownerOptions(form.sales_owner_id)} />
    <Choice label="Tuotannon vastuuhenkilö" value={form.production_owner_id} onChange={v => !disabled && set({ production_owner_id: v })} options={ownerOptions(form.production_owner_id)} />
    <Choice label="Tarkistusväli" value={form.review_interval_months} onChange={v => !disabled && set({ review_interval_months: v })} options={REVIEW_INTERVALS.some(([v]) => v === form.review_interval_months) ? REVIEW_INTERVALS : [[form.review_interval_months, `${form.review_interval_months} kk`], ...REVIEW_INTERVALS]} />
    <fieldset className="grid gap-3 rounded-lg border p-3 sm:col-span-2 sm:grid-cols-2">
      <legend className="px-1 text-sm font-semibold">Luokittelu ja laskutus</legend>
      {pickOne('category_id', 'Kategoria', listOptions(lists.categories, form.category_id))}
      {pickOne('focus_area_id', 'Kärki', listOptions<FocusArea>(lists.focusAreas, form.focus_area_id, focusLabel))}
      {pickOne('delivery_type', 'Toteutustyyppi', fixed(DELIVERY_TYPES))}
      {pickOne('production_model', 'Tuotantomalli', fixed(PRODUCTION_MODELS))}
      {pickOne('invoicer', 'Laskuttaja', fixed(INVOICERS))}
      <div className="space-y-1">
        <Label htmlFor={fieldId('netvisor_product_code')}>Tuotekoodi Severassa (1–601)</Label>
        <Input id={fieldId('netvisor_product_code')} inputMode="numeric" maxLength={3} value={form.netvisor_product_code} disabled={disabled} placeholder="Severa-koodi" onChange={e => set({ netvisor_product_code: e.target.value })} />
      </div>
      <p className="text-xs text-muted-foreground sm:col-span-2">Kentät ovat valinnaisia. Tuotteella on yksi tuotekoodi, jota käytetään myös Netvisorissa: kirjaa Severassa jo oleva koodi. Jos tuote on uusi, jätä kenttä tyhjäksi: pääkäyttäjä hyväksyy uuden numeron tuotekortilla, kun työtila on tarkistanut Netvisorista, että numero on vapaa.</p>
    </fieldset>
    <div className="sm:col-span-2"><ProductPricingFields form={form.pricing} set={pricing => set({ pricing })} disabled={disabled} /></div>
  </div>;
}
const gapsOf = (form: ProductForm) => [
  ...productErrors(form).filter(([k]) => k !== 'pricing').map(([k, label]) => ({ label, focus: fieldId(k) })),
  ...pricingErrors(form.pricing).map(({ key, label }) => ({ label, focus: `tuote-pricing-${key}` })),
];

/**
 * New product: fill the form yourself, or let AI propose the fields from pasted text, a PDF/Word file
 * or dictation. The proposal only prefills the form; the product is saved as a draft by the person.
 */
export function ProductAddDialog({ open, onOpenChange, team, me, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; team: TeamMember[]; me: string; onCreated: (id: string) => void }) {
  const [step, setStep] = useState<'source' | 'form'>('source');
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<ProductForm>(() => emptyForm(me));
  const [proposal, setProposal] = useState<ProductProposal | null>(null);
  const [newId, setNewId] = useState(() => crypto.randomUUID());
  const fileRef = useRef<HTMLInputElement>(null);
  const reset = () => { setStep('source'); setText(''); setFileName(null); setForm(emptyForm(me)); setProposal(null); setNewId(crypto.randomUUID()); };
  const source = text.trim();
  const append = (t: string) => setText(prev => (prev.trim() ? `${prev.trim()}\n\n${t}` : t));

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (!documentKind(file)) return toast.error('Tiedostomuotoa ei tueta. Lataa PDF, Word (.docx) tai tekstitiedosto.');
    if (file.size > MAX_DOCUMENT_BYTES) return toast.error('Tiedosto on liian suuri (enintään 15 Mt).');
    setBusy(true);
    try {
      const t = (await documentText(file)).trim();
      if (t.length < 20) toast.error('Tiedostosta ei löytynyt tekstiä. Skannattu kuva ei kelpaa – liitä teksti kenttään.');
      else { append(t.slice(0, MAX_TEXT)); setFileName(file.name); }
    } catch { toast.error('Tiedoston lukeminen epäonnistui. Liitä teksti kenttään.'); }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const extract = async () => {
    if (source.length < 20) return toast.error('Kirjoita, liitä, lataa tai sanele tuotteen tiedot ensin (vähintään 20 merkkiä).');
    if (source.length > MAX_TEXT) return toast.error('Teksti on liian pitkä (enintään 60 000 merkkiä).');
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('product-import-extract', { body: { text: source } });
    setBusy(false);
    if (error || !data?.fields) {
      let msg = 'Poiminta epäonnistui. Voit täyttää tiedot käsin.';
      try { const body = await (error as { context?: Response })?.context?.json(); if (body?.error) msg = body.error; } catch { /* keep default */ }
      toast.error(msg); setProposal(null); setStep('form');
      return;
    }
    const p = normalizeProductProposal(data.fields, source);
    setProposal(p); setForm(f => ({ ...proposalToForm(p, me), sales_owner_id: f.sales_owner_id, production_owner_id: f.production_owner_id })); setStep('form');
  };

  const save = async () => {
    setBusy(true);
    const { error } = await db.rpc('cat_product_create', { p_id: newId, p_fields: formFields(form) });
    setBusy(false);
    if (error) return toast.error(productError(error.message));
    toast.success('Tuote tallennettu luonnoksena. Sitä ei ole julkaistu.');
    onCreated(newId); onOpenChange(false); reset();
  };

  return <Dialog open={open} onOpenChange={o => { onOpenChange(o); if (!o && !busy) reset(); }}>
    <DialogContent className="ws-dialog ws-area-content max-h-[90dvh] w-[calc(100vw-1rem)] max-w-3xl overflow-y-auto p-4 sm:p-6">
      <DialogHeader>
        <DialogTitle>Lisää tuote</DialogTitle>
        <DialogDescription>{step === 'source'
          ? 'Tuo tuotteen tiedot tekstinä, tiedostona tai sanelemalla, niin tekoäly ehdottaa kentät. Voit myös täyttää tiedot itse. Lähdetekstiä tai ääntä ei tallenneta.'
          : 'Tarkista ja korjaa tiedot. Tuote tallentuu luonnoksena: sitä ei julkaista, sille ei tehdä hintaversiota eikä verkkosivuja muuteta.'}</DialogDescription>
      </DialogHeader>
      {step === 'source' ? <div className="space-y-4">
        <CallNotesRecorder disabled={busy} onTranscript={append} />
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileRef} type="file" accept={DOCUMENT_ACCEPT} className="sr-only" aria-label="Lataa tiedosto" onChange={e => void onFile(e.target.files?.[0])} />
          <Button type="button" variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}><FileUp className="mr-2 h-4 w-4" />Lataa tiedosto (PDF, Word)</Button>
          {fileName && <span className="min-w-0 break-all text-xs text-muted-foreground">Luettu: {fileName}</span>}
        </div>
        <div className="space-y-1">
          <Label htmlFor="tuote-lahde">Tuotteen tiedot tekstinä</Label>
          <Textarea id="tuote-lahde" rows={8} value={text} onChange={e => setText(e.target.value)} placeholder="Kirjoita tai liitä esitteen, tarjouksen tai verkkosivun teksti. Tiedoston ja sanelun teksti tulee myös tähän, ja voit korjata sitä." />
          <p className="text-xs text-muted-foreground">{source.length.toLocaleString('fi-FI')} / 60 000 merkkiä</p>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="ghost" disabled={busy} onClick={() => { setProposal(null); setStep('form'); }}><PenLine className="mr-2 h-4 w-4" />Täytä tiedot itse</Button>
          <Button type="button" disabled={busy} onClick={extract}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}Poimi tiedot tekoälyllä</Button>
        </DialogFooter>
      </div> : <div className="space-y-4">
        {proposal && <p className="rounded-md border bg-muted/40 p-2 text-sm">Kentät ovat tekoälyn ehdotuksia. Jokaisen alla näkyy lainaus, johon ehdotus perustuu. Keltaisella merkityt tarkista erityisen huolella.</p>}
        <ProductFields form={form} set={patch => setForm(f => ({ ...f, ...patch }))} team={team} proposal={proposal} disabled={busy} />
        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <Button type="button" variant="ghost" disabled={busy} onClick={() => setStep('source')}>Takaisin lähteeseen</Button>
          <StepButton missing={gapsOf(form)} busy={busy} onRun={save}>Tallenna luonnoksena</StepButton>
        </DialogFooter>
      </div>}
    </DialogContent>
  </Dialog>;
}

/** Confirms that a person checked the product against the current offering; stores who and when. */
export function ReviewDialog({ product, onClose, act }: { product: Product | null; onClose: () => void; act: CatalogAct }) {
  const [note, setNote] = useState('');
  useEffect(() => { setNote(''); }, [product?.id]);
  if (!product) return null;
  const run = () => act.mutate(() => db.rpc('cat_product_mark_reviewed', { p_id: product.id, p_note: note }), { onSuccess: () => { toast.success('Merkitty tarkistetuksi.'); onClose(); } });
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="ws-dialog ws-area-content w-[calc(100vw-1rem)] max-w-lg p-4 sm:p-6">
      <DialogHeader>
        <DialogTitle>Merkitse tarkistetuksi</DialogTitle>
        <DialogDescription>Vahvistat, että tuotteen ”{product.name}” nimi, kuvaus, hintatieto ja verkkosivun sisältö vastaavat nykyistä tarjontaa. Nimesi ja tämä päivä tallentuvat. Seuraava tarkistus {product.review_interval_months} kuukauden päästä.</DialogDescription>
      </DialogHeader>
      <div className="space-y-1">
        <Label htmlFor="tuote-tarkistus-huomio">Huomio (valinnainen)</Label>
        <Textarea id="tuote-tarkistus-huomio" rows={3} maxLength={500} value={note} onChange={e => setNote(e.target.value)} placeholder="Esim. hinta muuttuu 1.1." />
      </div>
      <DialogFooter className="gap-2"><Button variant="ghost" onClick={onClose}>Peruuta</Button><Button onClick={run} disabled={act.isPending}><CheckCircle2 className="mr-2 h-4 w-4" />Merkitse tarkistetuksi</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}

/** Product card: currency of the information, editable details and, for workspace products, publication, prices and offerings. */
export function ProductCardDialog({ product, d, team, act, now, onClose, onReview }: { product: Product; d: CatalogData; team: TeamMember[]; act: CatalogAct; now: Date; onClose: () => void; onReview: () => void }) {
  const [form, setForm] = useState<ProductForm>(() => formOf(product));
  useEffect(() => { setForm(formOf(product)); }, [product.id, product.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps
  const archived = isArchived(product);
  const dirty = JSON.stringify(form) !== JSON.stringify(formOf(product));
  const state = reviewState(product, now); const due = reviewDue(product);
  const prices = d.prices.filter(v => v.product_id === product.id).sort((a, b) => b.version_no - a.version_no);
  const save = () => act.mutate(() => db.rpc('cat_product_update', { p_id: product.id, p_expected_updated_at: product.updated_at, p_fields: formFields(form) }), { onSuccess: () => toast.success('Tiedot tallennettu.') });
  const external = product.public_path?.startsWith('https://');
  return <Dialog open onOpenChange={o => { if (!o) onClose(); }}>
    <DialogContent className="ws-dialog ws-area-content max-h-[90dvh] w-[calc(100vw-1rem)] max-w-3xl overflow-y-auto p-4 sm:p-6">
      <DialogHeader>
        <DialogTitle className="break-words pr-6">{product.name}</DialogTitle>
        <DialogDescription asChild><div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant="outline" className={product.product_code ? 'font-mono' : 'border-amber-300 bg-amber-50 text-amber-900'}>{product.product_code ?? NO_PRODUCT_CODE_TEXT}</Badge>
          <Badge variant="secondary">{areaLabel(product.service_key)}</Badge>
          <Badge variant="outline">{publicationLabel(product)}</Badge>
          <ReviewBadge product={product} now={now} />
          {product.public_path && (external
            ? <a className="inline-flex items-center gap-1 underline" href={product.public_path} target="_blank" rel="noreferrer">Avaa verkkosivu<ExternalLink className="h-3 w-3" aria-hidden /></a>
            : <Link className="inline-flex items-center gap-1 underline" to={product.public_path} target="_blank" rel="noreferrer">Avaa verkkosivu<ExternalLink className="h-3 w-3" aria-hidden /></Link>)}
        </div></DialogDescription>
      </DialogHeader>

      {!archived && <NetvisorProductPanel productId={product.id} key={`${product.id}-${product.product_code ?? ''}`} />}

      <section aria-labelledby="tuote-ajantasaisuus" className="space-y-2 rounded-lg border p-3">
        <h3 id="tuote-ajantasaisuus" className="text-sm font-semibold">Ajantasaisuus</h3>
        <p className="text-sm">{product.reviewed_at
          ? <>Tarkistettu {fiDate(product.reviewed_at)} · {personLabel(team, product.reviewed_by)}{due && <> · seuraava tarkistus {state === 'vanhentunut' ? 'oli' : 'viimeistään'} {fiDate(due.toISOString())}</>}</>
          : 'Kukaan ei ole vielä vahvistanut, että tiedot vastaavat nykyistä tarjontaa.'}</p>
        {product.review_note && <p className="rounded-md bg-muted/50 p-2 text-sm">Huomio: {product.review_note}</p>}
        {archived
          ? <p className="text-sm text-muted-foreground">Tuote on arkistossa{product.archived_at ? ` (${fiDate(product.archived_at)})` : ''}. Palauta se rivin valikosta, jos haluat muokata tai tarkistaa sen.</p>
          : <Button size="sm" variant={state === 'ajan_tasalla' ? 'outline' : 'default'} onClick={onReview}><CheckCircle2 className="mr-2 h-4 w-4" />Merkitse tarkistetuksi</Button>}
      </section>

      <section aria-labelledby="tuote-tiedot" className="space-y-3 rounded-lg border p-3">
        <h3 id="tuote-tiedot" className="text-sm font-semibold">Tuotteen tiedot</h3>
        {product.listing_kind === 'catalog' && product.status === 'julkaistu' && <p className="text-xs text-muted-foreground">Tuote on julkaistu: nimen ja kuvauksen muutos näkyy heti kurssisivulla.</p>}
        {product.listing_kind === 'site_page' && <p className="text-xs text-muted-foreground">Tämä rivi kuvaa verkkosivun tuotetta. Tietojen muuttaminen täällä ei muuta verkkosivua; sivun päivitys tehdään erikseen.</p>}
        <ProductFields form={form} set={patch => setForm(f => ({ ...f, ...patch }))} team={team} disabled={archived || act.isPending} />
        {!archived && <div className="flex flex-wrap items-center gap-2">
          <StepButton missing={gapsOf(form)} busy={act.isPending || !dirty} onRun={save}>Tallenna muutokset</StepButton>
          {dirty && <Button variant="ghost" onClick={() => setForm(formOf(product))}>Peru muutokset</Button>}
          {!dirty && <span className="text-xs text-muted-foreground">Ei tallentamattomia muutoksia</span>}
        </div>}
        {product.copied_from_id && <p className="text-xs text-muted-foreground">Kopioitu tuotteesta: {d.products.find(x => x.id === product.copied_from_id)?.name ?? 'poistettu tuote'}</p>}
      </section>

      <section aria-labelledby="tuote-tarjottu" className="space-y-2 rounded-lg border p-3">
        <h3 id="tuote-tarjottu" className="text-sm font-semibold">Tarjottu aiemmin</h3>
        <p className="text-xs text-muted-foreground">Tarjoukset, joihin tämä tuote on liitetty myyntikortilla. Hinnat ovat tarjousten hintoja ilman arvonlisäveroa.</p>
        <OfferHistoryList productId={product.id} detailed />
      </section>

      {product.listing_kind === 'catalog' ? <>
        <section aria-labelledby="tuote-julkaisu" className="space-y-2 rounded-lg border p-3">
          <h3 id="tuote-julkaisu" className="text-sm font-semibold">Julkaisu kurssisivulla</h3>
          {archived ? <p className="text-sm text-muted-foreground">Arkistoitu tuote ei näy kurssisivulla.</p> : <div className="grid items-end gap-2 sm:grid-cols-[12rem_1fr]">
            <Choice label="Julkaisutila" value={product.status} onChange={v => { act.mutate(() => db.from('cat_products').update({ status: v }).eq('id', product.id)); }} options={PRODUCT_STATUS.filter(([k]) => k !== 'arkistoitu')} />
            <a className="text-sm underline" href={`${catalogPath(product.slug)}${product.status === 'julkaistu' ? '' : '?esikatselu=1'}`} target="_blank" rel="noreferrer">{product.status === 'julkaistu' ? catalogPath(product.slug) : 'Esikatsele kurssisivua'}</a>
          </div>}
          <p className="text-xs text-muted-foreground">Hintaversiot: {prices.map(v => `v${v.version_no} ${money(v.unit_price)}${v.locked_at ? ' (lukittu)' : ''}`).join(', ') || 'ei vielä – hinta syntyy ensimmäisestä koulutuskerrasta'}</p>
        </section>
        <section aria-labelledby="tuote-toteutukset" className="space-y-2 rounded-lg border p-3">
          <h3 id="tuote-toteutukset" className="text-sm font-semibold">Koulutuskerrat</h3>
          <CatalogOfferings d={d} act={act} productId={product.id} />
        </section>
      </> : <p className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">Verkkosivun tuotteelle ei tehdä hintaversioita tai koulutuskertoja. Jos haluat tälle ilmoittautumisen ja kurssisivun, kopioi tuote rivin valikosta uudeksi luonnokseksi.</p>}
    </DialogContent>
  </Dialog>;
}
