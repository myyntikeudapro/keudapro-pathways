import { describe, expect, it } from 'vitest';
import { exportFileName, listCsv, makeListExport } from './listExport';

const now = new Date('2026-12-22T10:00:00Z');
const table = { title: 'Organisaatiot', headers: ['Nimi', 'Y-tunnus', 'Arvo'], rows: [['Äänekosken "Testi" Oy', '1234567-8', '1 700,00 €'], ['=SUMMA(A1)', '', '-5']] };

describe('workspace list export', () => {
  it('writes every row with headers, Finnish characters and a semicolon delimiter', () => {
    const csv = listCsv(table.headers, table.rows);
    expect(csv.startsWith('\uFEFF"Nimi";"Y-tunnus";"Arvo"\r\n')).toBe(true);
    expect(csv).toContain('"Äänekosken ""Testi"" Oy";"1234567-8";"1 700,00 €"');
    expect(csv.split('\r\n')).toHaveLength(3);
  });
  it('never lets a cell run as a spreadsheet formula', () => {
    const csv = listCsv(table.headers, table.rows);
    expect(csv).toContain(`"'=SUMMA(A1)"`);
    expect(csv).toContain(`"'-5"`);
  });
  it('pads short rows so columns stay aligned', () => expect(listCsv(['A', 'B'], [['x']])).toContain('"x";""'));
  it('refuses to produce an empty file', async () => {
    await expect(makeListExport('csv', { ...table, rows: [] }, now)).rejects.toThrow('EMPTY_LIST');
  });
  it('produces all three formats from the same rows', async () => {
    const [csv, xlsx, pdf] = await Promise.all((['csv', 'xlsx', 'pdf'] as const).map(f => makeListExport(f, table, now)));
    expect(csv.type).toContain('text/csv');
    expect(xlsx.type).toContain('spreadsheetml');
    expect(pdf.type).toBe('application/pdf');
    expect(xlsx.size).toBeGreaterThan(1000); expect(pdf.size).toBeGreaterThan(500);
  });
  it('names the file by list, date and format', () => expect(exportFileName('Liitettävät yhteydenotot', 'xlsx', now)).toBe('keudapro-liitettavat-yhteydenotot-22-12-2026.xlsx'));
});
