import { describe, expect, it } from 'vitest';
import { FILE_GROUPS, MAX_FILE_BYTES, contentType, fileErrorText, fileProblem, fileSize, groupFiles, mergePicked, saveLabel, splitByScope, storagePath } from './customerFiles';

const f = (id: string, over: Partial<{ category: string; created_at: string; lead_id: string | null; delivery_id: string | null }> = {}) => ({ id, name: id, category: 'muut', created_at: '2026-12-01T10:00:00Z', lead_id: null, delivery_id: null, organization_id: 'org', ...over });

describe('asiakkaan tiedostot', () => {
  it('rajaa koon 25 megatavuun', () => {
    expect(fileProblem({ name: 'a.pdf', size: MAX_FILE_BYTES })).toBeNull();
    expect(fileProblem({ name: 'a.pdf', size: MAX_FILE_BYTES + 1 })).toMatch(/25 Mt/);
    expect(fileProblem({ name: 'a.pdf', size: 0 })).toMatch(/tyhjä/);
  });
  it('sallii vain sovitut tiedostotyypit päätteen perusteella', () => {
    for (const n of ['t.pdf', 't.DOCX', 't.xlsx', 't.pptx', 't.png', 't.JPG', 't.txt', 't.csv']) expect(fileProblem({ name: n, size: 10 })).toBeNull();
    for (const n of ['t.gif', 't.HEIC', 't.heif', 't.rtf', 't.odt', 't.ods', 't.odp', 't.zip']) expect(fileProblem({ name: n, size: 10 })).toBeNull();
    for (const n of ['t.exe', 't.svg', 't.html', 'ilmanpaatetta', '.pdf']) expect(fileProblem({ name: n, size: 10 })).toMatch(/tyyppiä/);
    expect(contentType('lista.CSV')).toBe('text/csv');
  });
  it('tekee säilöön kelpaavan polun ja säilyttää päätteen', () => {
    expect(storagePath('id', 'Tarjous Attendo Öljy & Äly (v2).PDF')).toBe('id/Tarjous-Attendo-Oljy-Aly-v2.pdf');
    expect(storagePath('id', '###.pdf')).toBe('id/tiedosto.pdf');
    expect(storagePath('id', `${'a'.repeat(300)}.docx`)).toMatch(/^id\/[A-Za-z0-9._-]{1,120}$/);
  });
  it('ryhmittelee viiteen kiinteään ryhmään, uusin ensin', () => {
    const g = groupFiles([f('a', { category: 'ohjelma' }), f('b', { category: 'ohjelma', created_at: '2026-12-03T10:00:00Z' }), f('c', { category: 'tuntematon' })]);
    expect(g.map(x => x.key)).toEqual(FILE_GROUPS.map(x => x[0]));
    expect(g.find(x => x.key === 'ohjelma')!.files.map(x => x.id)).toEqual(['b', 'a']);
    expect(g.find(x => x.key === 'muut')!.files.map(x => x.id)).toEqual(['c']);
  });
  it('erottaa kortin omat tiedostot asiakkaan muista', () => {
    const files = [f('oma', { lead_id: 'L1' }), f('toinen', { lead_id: 'L2' }), f('yleinen'), f('koulutus', { delivery_id: 'D1' })];
    expect(splitByScope(files, { organizationId: 'org' }).own).toHaveLength(4);
    const lead = splitByScope(files, { organizationId: 'org', leadId: 'L1' });
    expect(lead.own.map(x => x.id)).toEqual(['oma']);
    expect(lead.others.map(x => x.id)).toEqual(['toinen', 'yleinen', 'koulutus']);
    expect(splitByScope(files, { organizationId: 'org', deliveryId: 'D1' }).own.map(x => x.id)).toEqual(['koulutus']);
  });
  it('näyttää koon ja virheet suomeksi', () => {
    expect(fileSize(500)).toBe('500 t');
    expect(fileSize(1536)).toBe('1,5 kt');
    expect(fileSize(5 * 1024 * 1024)).toBe('5 Mt');
    expect(fileErrorText(new Error('FILE_LINK_MISMATCH'))).toMatch(/toiselle asiakkaalle/);
    expect(fileErrorText({ message: 'FILE_PERSONAL_CASE' })).toMatch(/muutosturva/);
    expect(fileErrorText(new Error('boom'))).toMatch(/epäonnistui/);
  });
});

describe('picking files', () => {
  it('every picked file stays on the list, also when files are picked one at a time', () => {
    const a = { name: 'a.pdf', size: 1, lastModified: 1 }, b = { name: 'b.png', size: 2, lastModified: 2 };
    const first = mergePicked([], [a]);
    expect(mergePicked(first, [b]).map(f => f.name)).toEqual(['a.pdf', 'b.png']);
    expect(mergePicked(first, [a])).toHaveLength(1);
    expect(mergePicked([], [a, b, a])).toHaveLength(2);
  });
  it('the save button says what it saves', () => {
    expect(saveLabel(0)).toBe('Tallenna tiedosto');
    expect(saveLabel(1)).toBe('Tallenna tiedosto');
    expect(saveLabel(3)).toBe('Tallenna 3 tiedostoa');
  });
});
