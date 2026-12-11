// Pure helpers for "Tuo tarjous tai keskustelu". The AI proposal is advisory:
// nothing here can mark a sale won, approve an offer version or confirm an order.

import { withCarried } from "./offerCapture";

export const IMPORT_FIELDS = [
  "organization_name", "business_id", "contact_name", "contact_role", "contact_email", "contact_phone",
  "service", "implementations", "duration", "delivery", "unit_price", "vat_rate", "billing_mode", "payment_terms", "terms",
  "preferred_timing", "starts_on", "ends_on", "schedule", "participants", "target_group", "location", "trainer_wish",
  "content", "goals", "other_requests", "approved", "approval_evidence",
] as const;
export type ImportFieldKey = (typeof IMPORT_FIELDS)[number];
export type Confidence = "varma" | "epavarma";
export interface ImportField { value: string | null; confidence: Confidence; quote: string | null; }
export type ImportFields = Record<ImportFieldKey, ImportField>;
export type BillingMode = "start" | "installments" | "end";

export const FIELD_LABELS: Record<ImportFieldKey, string> = {
  organization_name: "Yritys", business_id: "Y-tunnus", contact_name: "Yhteyshenkilö", contact_role: "Rooli",
  contact_email: "Sähköposti", contact_phone: "Puhelin", service: "Palvelu", implementations: "Toteutusten määrä",
  duration: "Kesto", delivery: "Toteutustapa", unit_price: "Hinta / toteutus (€, alv 0 %)", vat_rate: "Alv %",
  billing_mode: "Laskutustapa", preferred_timing: "Toivottu ajankohta", approved: "Hyväksynyt tarjouksen (ehdotus)",
  approval_evidence: "Hyväksynnän todiste",
  payment_terms: "Maksuehto", terms: "Sopimus- ja peruutusehdot", starts_on: "Koulutus alkaa", ends_on: "Koulutus päättyy",
  schedule: "Päivät ja kellonajat", participants: "Osallistujamäärä", target_group: "Kohderyhmä", location: "Paikka ja tilatoiveet",
  trainer_wish: "Kouluttajatoive", content: "Sisältö ja ohjelma", goals: "Tarve ja tavoite", other_requests: "Muut toiveet toteutukseen",
};
/** Review form sections: the offer itself and what the delivery will need. */
export const FIELD_GROUPS: { title: string; keys: ImportFieldKey[] }[] = [
  { title: "Asiakas", keys: ["organization_name", "business_id", "contact_name", "contact_role", "contact_email", "contact_phone"] },
  { title: "Tarjous", keys: ["service", "implementations", "duration", "delivery", "unit_price", "vat_rate", "billing_mode", "payment_terms", "terms"] },
  { title: "Toteutus", keys: ["preferred_timing", "starts_on", "ends_on", "schedule", "participants", "target_group", "location", "trainer_wish"] },
  { title: "Sisältö ja toiveet", keys: ["content", "goals", "other_requests"] },
  { title: "Hyväksyntä", keys: ["approved", "approval_evidence"] },
];
/** Multi-line fields and their length limits (the database enforces the same limits). */
export const LONG_FIELDS: Partial<Record<ImportFieldKey, number>> = { content: 4000, terms: 2000, goals: 1000, other_requests: 1000, schedule: 1000, location: 1000 };
export const DATE_FIELDS: ImportFieldKey[] = ["starts_on", "ends_on"];
/** Delivery details saved with the offer draft; sent only when filled, so earlier replay hashes stay identical. */
export const DETAIL_FIELDS = ["starts_on", "ends_on", "schedule", "participants", "target_group", "location", "trainer_wish", "content", "goals", "other_requests", "terms", "payment_terms"] as const;
const maxLength = (k: ImportFieldKey) => LONG_FIELDS[k] ?? 500;

/** "2027-01-12" or "12.1.2027" → ISO day; anything else → null. */
export function parseDay(input: string | null | undefined): string | null {
  const s = String(input ?? "").trim();
  const fi = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s);
  const iso = fi ? `${fi[3]}-${fi[2].padStart(2, "0")}-${fi[1].padStart(2, "0")}` : s;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}
export const BILLING_LABELS: Record<BillingMode, string> = { start: "Koulutuksen alkaessa", installments: "Osissa", end: "Koulutuksen päätyttyä" };

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Finnish business ID with checksum, same rule as crm_normalize_business_id. */
export function normalizeBusinessId(input: string | null | undefined): string | null {
  let s = (input ?? "").replace(/\s/g, "");
  if (/^\d{8}$/.test(s)) s = `${s.slice(0, 7)}-${s.slice(7)}`;
  if (!/^\d{7}-\d$/.test(s)) return null;
  const w = [7, 9, 10, 5, 8, 4, 2];
  const r = w.reduce((t, k, i) => t + k * Number(s[i]), 0) % 11;
  if (r === 1) return null;
  const c = r === 0 ? 0 : 11 - r;
  return Number(s[8]) === c ? s : null;
}

/** "900 €", "1 200,50" → 900 / 1200.5; anything ambiguous → null. */
export function parseAmount(input: string | null | undefined): number | null {
  if (input == null) return null;
  const s = String(input).replace(/[€%]|eur(oa)?/gi, "").replace(/[\s\u00a0]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parseVat(input: string | null | undefined): number | null {
  if (input == null) return null;
  const s = String(input).replace(/%|alv/gi, "").replace(/[\s\u00a0]/g, "").replace(",", ".");
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n >= 0 && n <= 100 ? n : null;
}

export function parseCount(input: string | null | undefined): number | null {
  const m = /^\s*(\d{1,4})\s*$/.exec(String(input ?? ""));
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 ? n : null;
}

export function parseBillingMode(input: string | null | undefined): BillingMode | null {
  const s = squash(String(input ?? ""));
  if (!s) return null;
  if (["start", "installments", "end"].includes(s)) return s as BillingMode;
  if (/osissa|erissä|erinä|osamaks/.test(s)) return "installments";
  if (/jälkeen|päätty|lopussa|jälkikäteen/.test(s)) return "end";
  if (/alkaessa|ennakko|etukäteen|alussa/.test(s)) return "start";
  return null;
}

export function parseApproval(input: string | null | undefined): boolean | null {
  const s = squash(String(input ?? ""));
  if (["kyllä", "kylla", "true", "yes"].includes(s)) return true;
  if (["ei", "false", "no"].includes(s)) return false;
  return null;
}

/** True when the quote occurs in the source text (whitespace/case-insensitive). */
export function quoteInSource(quote: string | null, source: string): boolean {
  if (!quote) return false;
  return squash(source).includes(squash(quote));
}

const empty = (): ImportField => ({ value: null, confidence: "epavarma", quote: null });

/**
 * Normalises a raw model proposal: missing/invalid fields become null, values
 * whose quote is not found in the source text are marked uncertain, and
 * structured values are canonicalised.
 */
export function normalizeExtraction(raw: unknown, source: string): ImportFields {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = {} as ImportFields;
  for (const key of IMPORT_FIELDS) {
    const r = obj[key] as Partial<ImportField> | undefined;
    if (!r || typeof r !== "object") { out[key] = empty(); continue; }
    let value = typeof r.value === "string" && r.value.trim() ? r.value.trim().slice(0, maxLength(key)) : null;
    const quote = typeof r.quote === "string" && r.quote.trim() ? r.quote.trim().slice(0, 300) : null;
    let confidence: Confidence = r.confidence === "varma" ? "varma" : "epavarma";
    if (value !== null) {
      const canon =
        key === "business_id" ? normalizeBusinessId(value)
        : key === "unit_price" ? (parseAmount(value)?.toString() ?? null)
        : key === "vat_rate" ? (parseVat(value)?.toString() ?? null)
        : key === "implementations" ? (parseCount(value)?.toString() ?? null)
        : key === "billing_mode" ? parseBillingMode(value)
        : key === "approved" ? (() => { const a = parseApproval(value); return a === null ? null : a ? "kyllä" : "ei"; })()
        : key === "contact_email" ? (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) ? value.toLowerCase() : null)
        : key === "starts_on" || key === "ends_on" ? parseDay(value)
        : value;
      if (canon === null) { value = null; confidence = "epavarma"; }
      else value = canon;
    }
    if (value !== null && !quoteInSource(quote, source)) confidence = "epavarma";
    if (value === null) confidence = "epavarma";
    out[key] = { value, confidence, quote: value === null ? quote : quote };
  }
  return out;
}

export interface ImportForm {
  leadId: string | null;
  values: Record<ImportFieldKey, string>;
  expectedClose: string;
  serviceKey: string | null;
  sourceText: string;
  /** Card-started import: the database rejects it unless the card's linked customer has this business ID. */
  lockedToLead?: boolean;
}

export type ImportCheck = { ok: boolean; errors: string[] };

export function validateForm(f: ImportForm): ImportCheck {
  const e: string[] = [];
  const v = f.values;
  if (!v.organization_name.trim()) e.push("Yrityksen nimi puuttuu");
  if (!normalizeBusinessId(v.business_id)) e.push("Y-tunnus puuttuu tai on virheellinen – asiakas tunnistetaan Y-tunnuksella");
  if (!v.service.trim()) e.push("Palvelu puuttuu");
  if (!parseCount(v.implementations)) e.push("Toteutusten määrä puuttuu");
  if (parseAmount(v.unit_price) === null) e.push("Hinta puuttuu tai on virheellinen");
  if (v.vat_rate.trim() && parseVat(v.vat_rate) === null) e.push("Alv % on virheellinen");
  if (v.billing_mode.trim() && !parseBillingMode(v.billing_mode)) e.push("Laskutustapa on virheellinen");
  if (v.billing_mode === "installments") e.push("Osissa laskutettavat erät kirjataan tilauksen vahvistuksen jälkeen – valitse tässä alkaessa tai päätyttyä, tai jätä tyhjäksi");
  if (v.contact_email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.contact_email.trim())) e.push("Sähköposti on virheellinen");
  if (v.contact_email.trim() && !v.contact_name.trim()) e.push("Yhteyshenkilön nimi puuttuu");
  const start = parseDay(v.starts_on), end = parseDay(v.ends_on);
  if (v.starts_on.trim() && !start) e.push("Koulutuksen alkamispäivä on virheellinen");
  if (v.ends_on.trim() && !end) e.push("Koulutuksen päättymispäivä on virheellinen");
  if (end && !start) e.push("Anna myös koulutuksen alkamispäivä");
  if (start && end && end < start) e.push("Koulutus ei voi päättyä ennen alkamista");
  for (const k of IMPORT_FIELDS) if (v[k].trim().length > maxLength(k)) e.push(`${FIELD_LABELS[k]} on liian pitkä (enintään ${maxLength(k)} merkkiä)`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.expectedClose)) e.push("Arvioitu päätöspäivä puuttuu");
  if (!f.sourceText.trim()) e.push("Alkuperäinen teksti puuttuu");
  return { ok: e.length === 0, errors: e };
}

/** The only database call an import makes. Order confirmation is a separate human action. */
export const IMPORT_RPC = "crm_import_offer" as const;
export const IMPORT_FORBIDDEN_RPCS = ["crm_confirm_company_order", "crm_confirm_order", "crm_save_billing_plan"] as const;

export function buildImportCommand(f: ImportForm, opKey: string) {
  // Days and a trainer written in the schedule text also fill their own still empty fields.
  const v = withCarried(f.values);
  const p = {
    lead_id: f.leadId,
    organization_name: v.organization_name.trim(),
    business_id: normalizeBusinessId(v.business_id),
    contact_name: v.contact_name.trim() || null,
    contact_role: v.contact_role.trim() || null,
    contact_email: v.contact_email.trim().toLowerCase() || null,
    contact_phone: v.contact_phone.trim() || null,
    service_title: v.service.trim(),
    service_key: f.serviceKey,
    implementations: parseCount(v.implementations),
    duration: v.duration.trim() || null,
    delivery: v.delivery.trim() || null,
    unit_price: parseAmount(v.unit_price),
    vat_rate: parseVat(v.vat_rate),
    billing_mode: parseBillingMode(v.billing_mode),
    billing_installments: [] as { amount: number; due_on: string }[],
    preferred_timing: v.preferred_timing.trim() || null,
    expected_close: f.expectedClose,
    // Advisory only: stored as a history note, never as an approval.
    approval_suggested: parseApproval(v.approved) === true,
    approval_evidence: v.approval_evidence.trim() || null,
    source_text: f.sourceText,
    // Only present when true, so earlier replay hashes stay identical.
    ...(f.lockedToLead ? { locked_to_lead: true } : {}),
    ...Object.fromEntries(DETAIL_FIELDS.map((k) => [k, k === "starts_on" || k === "ends_on" ? parseDay(v[k]) : v[k].trim()] as const).filter(([, val]) => !!val)),
  };
  return { rpc: IMPORT_RPC, args: { p, p_op_key: opKey } };
}

export function fieldsToValues(fields: ImportFields): Record<ImportFieldKey, string> {
  return Object.fromEntries(IMPORT_FIELDS.map((k) => [k, fields[k].value ?? ""])) as Record<ImportFieldKey, string>;
}

export const IMPORT_ERRORS: Record<string, string> = {
  INVALID_BUSINESS_ID: "Y-tunnus on virheellinen.",
  LEAD_LINKED_ELSEWHERE: "Valittu yhteydenotto on jo liitetty toiseen organisaatioon.",
  PERSONAL_CASE: "Henkilökohtaisia muutosturvatapauksia ei voi tuoda tällä toiminnolla.",
  CONTACT_EXISTS: "Yhteyshenkilö on jo olemassa.",
  ORGANIZATION_EXISTS: "Organisaatio luotiin juuri toisaalla – yritä uudelleen.",
  OP_KEY_REUSED: "Tuonti on jo tehty eri tiedoilla. Avaa ikkuna uudelleen.",
  SOURCE_FILE_MISSING: "Alkuperäistä PDF-tiedostoa ei löytynyt tallennuksesta. Mitään ei kirjattu.",
  SOURCE_FILE_INVALID: "PDF-tiedoston tallennuspaikka on virheellinen. Mitään ei kirjattu.",
  SOURCES_INVALID: "Lähdeaineisto on puutteellinen. Mitään ei kirjattu.",
  BILLING_TOTAL_MISMATCH: "Laskutuserien summa ei vastaa kokonaishintaa.",
  CONFIRMED_BUYER_CONFLICT: "Yhteydenotolla on jo vahvistettu tilaus toiselle ostajalle.",
  LEAD_NOT_LINKED: "Korttia ei ole liitetty asiakkaaseen. Valitse asiakas ensin.",
  LEAD_LOCK_INVALID: "Kortin tietoja ei löytynyt. Mitään ei kirjattu.",
  CALL_INVALID: "Puhelun yhteenveto tai jatkotoimet ovat puutteellisia. Mitään ei kirjattu.",
  DATES_INVALID: "Koulutuksen päivät ovat virheelliset. Mitään ei kirjattu.",
  DETAILS_TOO_LONG: "Jokin toteutuksen tiedoista on liian pitkä. Mitään ei kirjattu.",
};
export function importErrorMessage(message: string | undefined): string {
  const key = Object.keys(IMPORT_ERRORS).find((k) => message?.includes(k));
  return key ? IMPORT_ERRORS[key] : "Kirjaus epäonnistui. Tietoja ei tallennettu.";
}

/** Import with separately stored sources; wraps crm_import_offer in the same transaction. */
export const SOURCE_RPC = "crm_import_offer_with_sources" as const;
export type SourceDocInput = { kind: "pdf" | "email" | "call" | "attachment"; name: string | null; text: string; storage_path: string | null };
export type AttachmentText = { name: string; text: string };
/** Other attachments are kept as read text only, in one source with a heading per file. */
export const attachmentsText = (files: AttachmentText[]) => files.filter(f => f.text.trim()).map(f => `--- Liite (${f.name}) ---\n${f.text.trim()}`).join("\n\n");
/** Private storage path, deterministic per import so a retried upload cannot create a second file. */
export const sourceFilePath = (opKey: string) => `${opKey}/tarjous.pdf`;
/** PDF and email are separate sources; the email text is kept exactly as entered (only outer whitespace trimmed). */
export function buildSourceDocs(input: { pdf: { name: string; text: string; storagePath: string | null } | null; email: string; call?: string; attachments?: AttachmentText[] }): SourceDocInput[] {
  const out: SourceDocInput[] = [];
  if (input.pdf && input.pdf.text.trim()) out.push({ kind: "pdf", name: input.pdf.name.slice(0, 255), text: input.pdf.text, storage_path: input.pdf.storagePath });
  if (input.email.trim()) out.push({ kind: "email", name: null, text: input.email.trim(), storage_path: null });
  // The dictated call is stored as reviewed text only; audio is never stored.
  if (input.call?.trim()) out.push({ kind: "call", name: null, text: input.call.trim(), storage_path: null });
  const extra = attachmentsText(input.attachments ?? []);
  if (extra) out.push({ kind: "attachment", name: (input.attachments ?? []).filter(f => f.text.trim()).map(f => f.name).join(", ").slice(0, 255), text: extra, storage_path: null });
  return out;
}

/** Card-locked import: a business ID in the source that differs from the card's customer blocks saving. */
export function lockedBusinessIdConflict(lockedBusinessId: string, extracted: string | null | undefined): string | null {
  const locked = normalizeBusinessId(lockedBusinessId);
  const found = (extracted ?? "").trim();
  if (!found) return null;
  const norm = normalizeBusinessId(found);
  if (norm && norm === locked) return null;
  return `Lähteessä on eri Y-tunnus (${found}) kuin kortin asiakkaalla (${lockedBusinessId}). Tietoja ei voi kirjata tälle kortille.`;
}

// ---- Dictated call notes: summary and agreed next steps (advisory until the seller confirms) ----
export type CallSummary = { value: string | null; confidence: Confidence; quote: string | null };
export type CallStep = { title: string; due_on: string | null; quote: string; include: boolean };
export type CallExtras = { summary: CallSummary; next_steps: CallStep[] };
export const MAX_CALL_STEPS = 10;
export const MAX_CALL_SUMMARY = 1800;

const isIsoDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T12:00:00Z`)) && new Date(`${s}T12:00:00Z`).toISOString().slice(0, 10) === s;

/**
 * Normalises the model's call proposal. A next step whose quote is not found in the
 * transcript is dropped (no invented tasks); a summary without a matching quote is uncertain.
 */
export function normalizeCallExtras(raw: unknown, source: string): CallExtras {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const rs = (obj.call_summary && typeof obj.call_summary === "object" ? obj.call_summary : {}) as Partial<CallSummary>;
  const value = typeof rs.value === "string" && rs.value.trim() ? rs.value.trim().slice(0, MAX_CALL_SUMMARY) : null;
  const quote = typeof rs.quote === "string" && rs.quote.trim() ? rs.quote.trim().slice(0, 300) : null;
  const confidence: Confidence = value !== null && rs.confidence === "varma" && quoteInSource(quote, source) ? "varma" : "epavarma";
  const steps: CallStep[] = [];
  for (const r of Array.isArray(obj.next_steps) ? obj.next_steps : []) {
    if (steps.length >= MAX_CALL_STEPS || !r || typeof r !== "object") continue;
    const step = r as Record<string, unknown>;
    const title = typeof step.title === "string" ? step.title.trim().slice(0, 200) : "";
    const q = typeof step.quote === "string" ? step.quote.trim().slice(0, 300) : "";
    if (!title || !quoteInSource(q, source)) continue;
    steps.push({ title, due_on: isIsoDate(step.due_date) ? step.due_date : null, quote: q, include: true });
  }
  return { summary: { value, confidence, quote }, next_steps: steps };
}

/** Builds the call extras the database stores; included steps need a title and a date. */
export function buildCallPayload(summary: string, includeSummary: boolean, steps: CallStep[]): { ok: true; payload: { summary: string | null; next_steps: { title: string; due_on: string }[] } } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const s = includeSummary ? summary.trim() : "";
  if (s.length > MAX_CALL_SUMMARY) errors.push(`Puhelun yhteenveto on liian pitkä (enintään ${MAX_CALL_SUMMARY} merkkiä)`);
  const chosen = steps.filter((x) => x.include);
  if (chosen.length > MAX_CALL_STEPS) errors.push(`Jatkotoimia voi kirjata enintään ${MAX_CALL_STEPS}`);
  chosen.forEach((x, i) => {
    if (!x.title.trim() || x.title.trim().length > 200) errors.push(`Jatkotoimi ${i + 1}: otsikko puuttuu tai on liian pitkä`);
    if (!isIsoDate(x.due_on)) errors.push(`Jatkotoimi ${i + 1}: päivämäärä puuttuu`);
  });
  if (errors.length) return { ok: false, errors };
  return { ok: true, payload: { summary: s || null, next_steps: chosen.map((x) => ({ title: x.title.trim(), due_on: x.due_on as string })) } };
}

/** The extraction text for a dictated call, marked so the card can show it as its own source. */
export const callSourceText = (transcript: string) => `--- Puhelun muistiinpanot ---\n${transcript.trim()}`;
