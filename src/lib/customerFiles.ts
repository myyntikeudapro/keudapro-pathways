// Customer files: one collection per customer, optionally linked to a sales work or a training.
// Pure rules shared by the upload dialog and the lists; the crm_file_* functions and the
// crm-files bucket limits stay the authority.

export const FILE_GROUPS = [
  ['tarjoukset', 'Tarjoukset ja sopimukset'],
  ['ohjelma', 'Koulutusohjelma ja materiaalit'],
  ['osallistujat', 'Osallistujat ja läsnäolot'],
  ['palaute', 'Palaute ja raportit'],
  ['muut', 'Muut'],
] as const;
export type FileGroup = typeof FILE_GROUPS[number][0];
export const groupLabel = (key: string) => FILE_GROUPS.find(g => g[0] === key)?.[1] ?? 'Muut';

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** Extension → content type the bucket accepts. */
export const FILE_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif',
  txt: 'text/plain', csv: 'text/csv', rtf: 'application/rtf',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', odp: 'application/vnd.oasis.opendocument.presentation',
  zip: 'application/zip',
};
/** One sentence for the form and for refusals, so the list is stated once. */
export const FILE_TYPES_TEXT = 'PDF, Word, Excel, PowerPoint, OpenDocument, kuvat (PNG, JPG, WebP, GIF, HEIC), TXT, CSV, RTF ja ZIP';
export const ACCEPT = Object.keys(FILE_TYPES).map(e => `.${e}`).join(',');
export const extension = (name: string) => { const i = name.lastIndexOf('.'); return i > 0 ? name.slice(i + 1).toLowerCase() : ''; };
/** The content type is decided by the extension, never by what the browser reports. */
export const contentType = (name: string) => FILE_TYPES[extension(name)] ?? null;

/** null = the file can be added, text = why not. */
export function fileProblem(f: { name: string; size: number }): string | null {
  if (!contentType(f.name)) return `Tiedostotyyppiä ei tueta. Sallittuja ovat ${FILE_TYPES_TEXT}.`;
  if (f.size <= 0) return 'Tiedosto on tyhjä.';
  if (f.size > MAX_FILE_BYTES) return 'Tiedosto on yli 25 Mt.';
  return null;
}

/** Storage-safe object name; the readable name is kept separately on the row. */
export function storageName(name: string): string {
  const ext = extension(name);
  const base = (ext ? name.slice(0, -(ext.length + 1)) : name).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'tiedosto';
  return ext ? `${base}.${ext}` : base;
}
export const storagePath = (id: string, name: string) => `${id}/${storageName(name)}`;

export function fileSize(bytes: number | null | undefined): string {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} t`;
  const fmt = (n: number) => new Intl.NumberFormat('fi-FI', { maximumFractionDigits: 1 }).format(n);
  return b < 1024 * 1024 ? `${fmt(b / 1024)} kt` : `${fmt(b / 1024 / 1024)} Mt`;
}

export type ListedFile = { id: string; category: string; name: string; created_at: string; lead_id: string | null; delivery_id: string | null; organization_id: string | null };
/** Fixed group order, newest first inside a group; unknown groups fall under Muut. Empty groups are kept so the structure is always the same. */
export function groupFiles<T extends ListedFile>(files: T[]): { key: FileGroup; label: string; files: T[] }[] {
  return FILE_GROUPS.map(([key, label]) => ({ key, label, files: files.filter(f => (FILE_GROUPS.some(g => g[0] === f.category) ? f.category : 'muut') === key).sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id)) }));
}

export type FileScope = { organizationId: string | null; leadId?: string | null; deliveryId?: string | null };
/** On a sales or training card: its own files first, the customer's other files separately. The customer card owns everything. */
export function splitByScope<T extends ListedFile>(files: T[], scope: FileScope): { own: T[]; others: T[] } {
  if (!scope.leadId && !scope.deliveryId) return { own: files, others: [] };
  const mine = (f: T) => (!!scope.leadId && f.lead_id === scope.leadId) || (!!scope.deliveryId && f.delivery_id === scope.deliveryId);
  return { own: files.filter(mine), others: files.filter(f => !mine(f)) };
}

const ERRORS: Record<string, string> = {
  FILE_DENIED: 'Sinulla ei ole oikeutta käsitellä tiedostoja.',
  FILE_PERSONAL_CASE: 'Henkilökohtaiseen muutosturvatapaukseen ei voi liittää tiedostoja.',
  FILE_LINK_MISMATCH: 'Valittu myyntityö tai koulutus kuuluu toiselle asiakkaalle.',
  FILE_PARENT_MISSING: 'Asiakasta, myyntityötä tai koulutusta ei löytynyt.',
  FILE_NAME_INVALID: 'Anna tiedostolle nimi (enintään 200 merkkiä).',
  FILE_CATEGORY_INVALID: 'Valitse ryhmä.',
  FILE_MISSING: 'Tiedoston lataus ei onnistunut. Yritä uudelleen.',
  FILE_NOT_FOUND: 'Tiedostoa ei enää löydy. Päivitä näkymä.',
};
export function fileErrorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e);
  const code = Object.keys(ERRORS).find(k => msg.includes(k));
  if (code) return ERRORS[code];
  if (/mime|type.*not supported/i.test(msg)) return 'Tiedostotyyppiä ei tueta.';
  if (/exceeded|too large|maximum allowed size/i.test(msg)) return 'Tiedosto on yli 25 Mt.';
  if (/row-level security|42501|Unauthorized/i.test(msg)) return ERRORS.FILE_DENIED;
  return 'Tiedoston käsittely epäonnistui. Yritä uudelleen.';
}

/** Picked files must be read out of the input before it is cleared; the same file picked twice is listed once. */
export function mergePicked<T extends { name: string; size: number; lastModified?: number }>(current: T[], picked: T[]): T[] {
  const key = (f: T) => `${f.name}|${f.size}|${f.lastModified ?? ''}`;
  const seen = new Set(current.map(key));
  return [...current, ...picked.filter(f => !seen.has(key(f)) && !!seen.add(key(f)))];
}
export const saveLabel = (n: number) => n > 1 ? `Tallenna ${n} tiedostoa` : 'Tallenna tiedosto';
