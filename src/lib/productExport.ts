import { areaLabel, filterProducts, publicationLabel, REVIEW_LABEL, reviewState, fiDate, type Product, type ProductFilter } from './productRegister';
import { choiceLabel, DELIVERY_TYPES, PRODUCTION_MODELS, INVOICERS, focusLabel, type ProductLists } from './productClassification';

export type ExportFormat = 'xlsx' | 'csv' | 'pdf';
export type ExportScope = 'filtered' | 'all';
export const EXPORT_HEADERS = ['Tuotekoodi', 'Nimi', 'Palvelualue', 'Kategoria', 'Kärki', 'Toteutustyyppi', 'Tuotantomalli', 'Laskuttaja', 'Julkaisutila', 'Ajantasaisuus', 'Kohderyhmä', 'Kesto', 'Toteutustapa', 'Hintatieto', 'Kuvaus', 'Verkkosivun osoite', 'Tarkistettu', 'Tarkistusväli (kk)', 'Tarkistuksen huomio'];

/** Read to an empty page; even a lower server response cap must not truncate an export. */
export async function readExportRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + 499);
    if (error) throw error;
    if (!data?.length) return rows;
    rows.push(...data);
  }
}
export function exportProducts(products: Product[], scope: ExportScope, filter: ProductFilter, now: Date) {
  return scope === 'all' ? [...products].sort((a, b) => a.name.localeCompare(b.name, 'fi') || a.id.localeCompare(b.id)) : filterProducts(products, filter, now);
}
export function productExportTable(products: Product[], lists: ProductLists, now: Date): string[][] {
  return products.map(p => {
    const focus = lists.focusAreas.find(x => x.id === p.focus_area_id);
    return [p.product_code ?? '', p.name, areaLabel(p.service_key), lists.categories.find(x => x.id === p.category_id)?.name ?? '', focus ? focusLabel(focus) : '',
      choiceLabel(DELIVERY_TYPES, p.delivery_type), choiceLabel(PRODUCTION_MODELS, p.production_model), choiceLabel(INVOICERS, p.invoicer), publicationLabel(p), REVIEW_LABEL[reviewState(p, now)],
      p.target_group ?? '', p.duration_text ?? '', p.delivery_mode ?? '', p.price_text ?? '', p.description ?? '', p.public_path ?? '', p.reviewed_at ? fiDate(p.reviewed_at) : '', String(p.review_interval_months), p.review_note ?? ''];
  });
}
/** Prevent spreadsheet formula execution, preserve quotes, delimiters, newlines and Finnish characters. */
export function productCsv(table: string[][]): string {
  const cell = (value: string) => '"' + (/^[\s]*[=+@-]/.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value).replace(/"/g, '""') + '"';
  return '\uFEFF' + [EXPORT_HEADERS, ...table].map(row => row.map(cell).join(';')).join('\r\n');
}

export async function makeProductExport(format: ExportFormat, table: string[][], criteria: string, now: Date): Promise<Blob> {
  if (!table.length) throw new Error('Valintaan ei kuulu tuotteita.');
  if (format === 'csv') return new Blob([productCsv(table)], { type: 'text/csv;charset=utf-8' });
  if (format === 'xlsx') {
    const { default: ExcelJS } = await import('exceljs');
    const book = new ExcelJS.Workbook(); book.creator = 'KeudaPRO'; book.created = now;
    const sheet = book.addWorksheet('Tuotteet', { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.addRow(EXPORT_HEADERS); table.forEach(row => sheet.addRow(row));
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: table.length + 1, column: EXPORT_HEADERS.length } };
    sheet.columns.forEach((column, i) => { column.width = i === 1 || i === 14 ? 55 : 25; });
    sheet.eachRow((row, i) => {
      row.font = { name: 'Arial', size: 11, ...(i === 1 ? { bold: true, color: { argb: 'FFFFFFFF' } } : {}) };
      row.alignment = { vertical: 'top', wrapText: true };
      if (i === 1) { row.height = 30; row.eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF004C97' } }; }); }
    });
    const info = book.addWorksheet('Viennin tiedot');
    info.addRows([['KeudaPRO – Tuoteluettelo'], ['Päiväys', fiDate(now.toISOString())], ['Rajaus', criteria], ['Tuotteita', table.length], ['Lähde', 'Työtilan tuoteluettelo. Vienti ei muuta tuotteita.']]);
    info.columns = [{ width: 22 }, { width: 90 }]; info.eachRow(row => { row.font = { name: 'Arial', size: 11 }; row.alignment = { wrapText: true }; });
    const bytes = await book.xlsx.writeBuffer();
    return new Blob([new Uint8Array(bytes)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create(); doc.setTitle('KeudaPRO – Tuoteluettelo'); doc.setAuthor('KeudaPRO');
  const font = await doc.embedFont(StandardFonts.Helvetica); const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  // Standard PDF fonts cover Finnish; replace unsupported symbols rather than failing the download.
  const safe = (s: string) => Array.from(s.replace(/\t/g, '  ')).map(c => { if (c === '\n' || c === '\r') return c; try { font.encodeText(c); return c; } catch { return '?'; } }).join('');
  const wrap = (s: string, size: number, width: number) => {
    const lines: string[] = [];
    for (const paragraph of safe(s).split(/\r?\n/)) {
      let line = '';
      for (const c of paragraph) { if (line && font.widthOfTextAtSize(line + c, size) > width) { lines.push(line); line = ''; } line += c; }
      lines.push(line);
    }
    return lines;
  };
  let page = doc.addPage([595.28, 841.89]); let y = 788;
  const newPage = () => { page = doc.addPage([595.28, 841.89]); y = 788; };
  const draw = (text: string, size = 10, strong = false) => {
    for (const line of wrap(text, size, 507)) {
      if (y < 58) newPage();
      page.drawText(line, { x: 44, y, size, font: strong ? bold : font, color: strong ? rgb(0, 0.25, 0.5) : rgb(0.12, 0.12, 0.12) }); y -= size + 4;
    }
  };
  draw('KeudaPRO – Tuoteluettelo', 20, true); y -= 6;
  draw(`${fiDate(now.toISOString())} · ${table.length} tuotetta`); draw(criteria); y -= 16;
  for (const row of table) {
    if (y < 180) newPage();
    draw(`${row[0] ? '#' + row[0] + ' · ' : ''}${row[1]}`, 13, true);
    EXPORT_HEADERS.forEach((label, i) => { if (i > 1 && row[i]) draw(`${label}: ${row[i]}`); });
    y -= 18;
  }
  doc.getPages().forEach((p, i, pages) => p.drawText(`KeudaPRO · ${i + 1} / ${pages.length}`, { x: 44, y: 28, size: 9, font, color: rgb(0.4, 0.4, 0.4) }));
  return new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' });
}

/** Called synchronously by a separate download click, retaining iOS user activation. */
export async function downloadProductExport(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: blob.type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; }
    catch (e) { if ((e as DOMException).name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
