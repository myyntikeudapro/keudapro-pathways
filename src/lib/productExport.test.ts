// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import ExcelJS from 'exceljs';
import { EMPTY_LISTS } from './productClassification';
import { exportProducts, EXPORT_HEADERS, makeProductExport, productCsv, productExportTable, readExportRows } from './productExport';
import type { Product } from './productRegister';
const now = new Date('2026-12-21T14:00:00Z');
const product = (id: string, patch: Partial<Product> = {}) => ({ id, name: `Tuote ${id}`, service_key: 'aly', status: 'luonnos', listing_kind: 'catalog', description: 'Älykäs koulutus', product_code: '602', review_interval_months: 6, reviewed_at: null, ...patch } as Product);
const products = [product('a', { category_id: 'c', focus_area_id: 'f' }), product('b', { service_key: 'noste' }), product('c', { status: 'arkistoitu' })];
describe('Tuoteluettelon vienti', () => {
  it('exports all products, including archived, ignoring filters', () => {
    expect(exportProducts(products, 'all', { q: 'ei löydy', area: 'noste' }, now).map(p => p.id)).toEqual(['a', 'b', 'c']);
  });
  it('uses all current criteria together and excludes archives in the active view', () => {
    expect(exportProducts(products, 'filtered', { q: 'Tuote a', area: 'aly', category: 'c', focus: 'f', state: 'luonnokset' }, now).map(p => p.id)).toEqual(['a']);
    expect(exportProducts(products, 'filtered', { archived: true }, now).map(p => p.id)).toEqual(['c']);
    expect(exportProducts(products, 'filtered', { category: 'puuttuu', focus: 'puuttuu' }, now).map(p => p.id)).toEqual(['b']);
  });
  it('reads to an empty page even when server cap is lower than requested', async () => {
    const starts: number[] = [];
    expect(await readExportRows(async from => { starts.push(from); return { data: [1, 2, 3, 4, 5].slice(from, from + 2), error: null }; })).toEqual([1, 2, 3, 4, 5]);
    expect(starts).toEqual([0, 2, 4, 5]);
  });
  it('rejects a failed page rather than returning a partial export', async () => {
    await expect(readExportRows(async from => ({ data: from === 0 ? [1] : null, error: from ? new Error('failed') : null }))).rejects.toThrow('failed');
  });
  it('uses the single product code and resolved classification names', () => {
    const table = productExportTable(products, { ...EMPTY_LISTS, categories: [{ id: 'c', name: 'Kategoria', active: true, sort_order: 0 }], focusAreas: [{ id: 'f', name: 'Äly', year: 2027, active: true, sort_order: 0 }] }, now);
    expect(table[0].slice(0, 5)).toEqual(['602', 'Tuote a', 'Äly', 'Kategoria', 'Äly (2027)']);
    expect(table[0]).toHaveLength(EXPORT_HEADERS.length);
  });
  it('CSV preserves Finnish, quoted delimiters and newlines and blocks formulas', () => {
    const text = productCsv([['Äly; "nimi"\nuusi', '=SUM(A1)', '  +cmd', '@cmd', '-cmd', '\tcmd']]);
    expect(text).toContain('"Äly; ""nimi""\nuusi"');
    expect(text).toContain('"\'=SUM(A1)"'); expect(text).toContain('"\'  +cmd"');
    expect(text).toContain('"\'@cmd"'); expect(text).toContain('"\'-cmd"'); expect(text).toContain('"\'\tcmd"');
    expect(text.charCodeAt(0)).toBe(0xfeff);
  });
  it('creates an actual Excel workbook with text cells, not formulas', async () => {
    const table = productExportTable([product('a', { name: '=SUM(A1)' })], EMPTY_LISTS, now);
    const blob = await makeProductExport('xlsx', table, 'Kaikki tuotteet', now);
    const book = new ExcelJS.Workbook(); await book.xlsx.load(await blob.arrayBuffer());
    expect(book.getWorksheet('Tuotteet')!.getCell('B2').value).toBe('=SUM(A1)');
    expect(book.getWorksheet('Tuotteet')!.rowCount).toBe(2);
    expect(book.getWorksheet('Viennin tiedot')!.getCell('B3').value).toBe('Kaikki tuotteet');
  });
  it('creates a multipage PDF with long descriptions without losing the remaining products', async () => {
    const table = productExportTable([product('a', { description: 'Älykäs pitkä kuvaus. '.repeat(300) }), product('b')], EMPTY_LISTS, now);
    const blob = await makeProductExport('pdf', table, 'Kaikki tuotteet', now);
    const doc = await PDFDocument.load(await blob.arrayBuffer());
    expect(doc.getPageCount()).toBeGreaterThan(1); expect(doc.getTitle()).toBe('KeudaPRO – Tuoteluettelo');
  });
  it('does not create empty files for a zero-match selection', async () => {
    await expect(makeProductExport('csv', [], '', now)).rejects.toThrow('Valintaan ei kuulu tuotteita');
  });
});
