import { downloadProductExport, type ExportFormat } from './productExport';

export type { ExportFormat };
/** One exportable workspace list: the rows are what the list shows with its current filters. */
export type ListExportTable = { title: string; headers: string[]; rows: string[][]; criteria?: string };
export const EXPORT_FORMATS: [ExportFormat, string][] = [['xlsx', 'Excel (.xlsx)'], ['pdf', 'PDF (.pdf)'], ['csv', 'CSV (.csv)']];
const day = (now: Date) => new Intl.DateTimeFormat('fi-FI', { timeZone: 'Europe/Helsinki', day: 'numeric', month: 'numeric', year: 'numeric' }).format(now);
/** Cells are always text; empty and missing values become an empty cell. */
export const cellText = (v: unknown) => v === null || v === undefined ? '' : String(v);
export const exportFileName = (title: string, format: ExportFormat, now: Date) =>
  `keudapro-${title.toLocaleLowerCase('fi').replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/å/g, 'a').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'listaus'}-${day(now).replace(/\./g, '-')}.${format}`;

/** Prevent spreadsheet formula execution, preserve quotes, delimiters, newlines and Finnish characters. */
export function listCsv(headers: string[], rows: string[][]): string {
  const cell = (value: string) => '"' + (/^[\s]*[=+@-]/.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value).replace(/"/g, '""') + '"';
  return '\uFEFF' + [headers, ...rows].map(row => headers.map((_, i) => cell(cellText(row[i]))).join(';')).join('\r\n');
}

/** Never returns an empty file: an empty list is reported instead. */
export async function makeListExport(format: ExportFormat, t: ListExportTable, now: Date): Promise<Blob> {
  if (!t.rows.length) throw new Error('EMPTY_LIST');
  const rows = t.rows.map(r => t.headers.map((_, i) => cellText(r[i])));
  const criteria = t.criteria?.trim() || 'Listan nykyinen rajaus.';
  if (format === 'csv') return new Blob([listCsv(t.headers, rows)], { type: 'text/csv;charset=utf-8' });
  if (format === 'xlsx') {
    const { default: ExcelJS } = await import('exceljs');
    const book = new ExcelJS.Workbook(); book.creator = 'KeudaPRO'; book.created = now;
    const sheet = book.addWorksheet(t.title.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Listaus', { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.addRow(t.headers); rows.forEach(row => sheet.addRow(row));
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: t.headers.length } };
    sheet.columns.forEach((column, i) => { column.width = Math.min(60, Math.max(14, t.headers[i].length + 2, ...rows.slice(0, 200).map(r => Math.min(60, r[i].length + 2)))); });
    sheet.eachRow((row, i) => {
      row.font = { name: 'Arial', size: 11, ...(i === 1 ? { bold: true, color: { argb: 'FFFFFFFF' } } : {}) };
      row.alignment = { vertical: 'top', wrapText: true };
      if (i === 1) { row.height = 30; row.eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF004C97' } }; }); }
    });
    const info = book.addWorksheet('Viennin tiedot');
    info.addRows([[`KeudaPRO – ${t.title}`], ['Päiväys', day(now)], ['Rajaus', criteria], ['Rivejä', rows.length], ['Lähde', 'KeudaPRO Työtila. Vienti ei muuta tietoja.']]);
    info.columns = [{ width: 22 }, { width: 90 }]; info.eachRow(row => { row.font = { name: 'Arial', size: 11 }; row.alignment = { wrapText: true }; });
    return new Blob([new Uint8Array(await book.xlsx.writeBuffer())], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create(); doc.setTitle(`KeudaPRO – ${t.title}`); doc.setAuthor('KeudaPRO');
  const font = await doc.embedFont(StandardFonts.Helvetica); const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  // Standard PDF fonts cover Finnish; normalise spaces and replace unsupported symbols rather than failing the download.
  const safe = (s: string) => Array.from(s.replace(/\t/g, '  ').replace(/[\u00A0\u202F\u2009]/g, ' ').replace(/\u2212/g, '-')).map(c => { if (c === '\n' || c === '\r') return c; try { font.encodeText(c); return c; } catch { return '?'; } }).join('');
  const wrap = (s: string, size: number, width: number) => {
    const lines: string[] = [];
    for (const paragraph of safe(s).split(/\r?\n/)) {
      let line = '';
      for (const word of paragraph.split(/(?<= )/)) {
        if (line && font.widthOfTextAtSize(line + word, size) > width) { lines.push(line); line = ''; }
        for (const c of word) { if (line && font.widthOfTextAtSize(line + c, size) > width) { lines.push(line); line = ''; } line += c; }
      }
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
  draw(`KeudaPRO – ${t.title}`, 20, true); y -= 6;
  draw(`${day(now)} · ${rows.length} riviä`); draw(criteria); y -= 16;
  for (const row of rows) {
    if (y < 120) newPage();
    draw(row[0] || '–', 12, true);
    t.headers.forEach((label, i) => { if (i > 0 && row[i]) draw(`${label}: ${row[i]}`); });
    y -= 12;
  }
  doc.getPages().forEach((p, i, pages) => p.drawText(`KeudaPRO · ${i + 1} / ${pages.length}`, { x: 44, y: 28, size: 9, font, color: rgb(0.4, 0.4, 0.4) }));
  return new Blob([new Uint8Array(await doc.save())], { type: 'application/pdf' });
}
export const downloadListExport = downloadProductExport;
/** Plain statement of which rows the file holds. */
export const scopeText = (shown: number, total: number, noun: string) => shown === total ? `Kaikki rivit: ${total.toLocaleString('fi-FI')} ${noun}.` : `Listan nykyinen haku ja rajaus: ${shown.toLocaleString('fi-FI')} / ${total.toLocaleString('fi-FI')} ${noun}.`;
