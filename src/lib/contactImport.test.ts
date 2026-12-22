import { describe, expect, it, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { buildContactPreview, contactSummary, parseContactTable, pickPhone, toContactDecision, type ContactContext, type ContactFileRow, type ContactRaw } from './contactImport';

const HEAD = ['Etunimi', 'Sukunimi', 'Sähköposti', 'Kaikki puhelinnumerot', 'Asiakkaan nimi', 'Osoite', 'Postinumero', 'Kaupunki', 'Maa', 'Asiakasnumero', 'Asiakkaan tila', 'Asiakkaan toimiala', 'Matkapuhelin', 'Y-tunnus', 'Avoimet projektit', 'Viimeisin päivitys', 'Puhelin'];
const line = (first: string, last: string, email: string, no: string, bid = '', mobile = '') => [first, last, email, '', 'TESTI', '', '', '', '', no, 'Aktiivinen', '', mobile, bid, '', '', ''];
const parse = (...lines: string[][]): ContactFileRow[] => parseContactTable([HEAD, ...lines]).rows;
const ctx = (over: Partial<ContactContext> = {}): ContactContext => ({
  units: [{ id: 'u1', organization_id: 'o1', name: 'TESTI Kaupunki', source_system: 'Severa', source_customer_no: '9001' }, { id: 'u2', organization_id: 'o1', name: 'TESTI Kaupunki, sivistys', source_system: 'Severa', source_customer_no: '9002' }, { id: 'u3', organization_id: 'o2', name: 'TESTI Oy', source_system: 'Severa', source_customer_no: '9003' }],
  orgs: [{ id: 'o1', name: 'TESTI Kaupunki', business_id: '1234567-1' }, { id: 'o2', name: 'TESTI Oy', business_id: '7654321-2' }],
  contacts: [], affiliations: [], contactUnits: [], ...over });

describe('Severan yhteyshenkilötiedosto', () => {
  it('lukee otsikot ja vaatii asiakasnumeron', () => {
    expect(parse(line('TESTI Aino', 'Esimerkki', 'aino@testi.example', '9001'))[0].raw).toMatchObject({ first_name: 'TESTI Aino', customer_no: '9001', job_title: '', source_contact_id: '' });
    expect(parseContactTable([['Etunimi', 'Sukunimi', 'Sähköposti']]).error).toContain('Asiakasnumero');
  });
  it('lukee nimikkeen vain, jos sarake on tiedostossa', () => {
    expect(parseContactTable([[...HEAD, 'Tehtävänimike'], [...line('TESTI A', 'B', '', '9001'), 'Koulutuspäällikkö']]).rows[0].raw.job_title).toBe('Koulutuspäällikkö');
  });
  it('valitsee puhelimeksi matkapuhelimen, sitten puhelimen, sitten ensimmäisen kaikista', () => {
    expect(pickPhone({ mobile: '040 1', phone: '09 2', phones_all: '050 3, 09 2' })).toBe('040 1');
    expect(pickPhone({ mobile: '', phone: '09 2', phones_all: '050 3' })).toBe('09 2');
    expect(pickPhone({ mobile: '', phone: '', phones_all: '050 3; 09 2' })).toBe('050 3');
  });
});

describe('yhteyshenkilöiden esikatselu', () => {
  it('liittää asiakkaaseen vain Severa-asiakasnumerolla, ei nimellä', () => {
    const [ok, missing] = buildContactPreview(parse(line('TESTI Aino', 'Esimerkki', 'aino@testi.example', '9001'), [...line('TESTI Olli', 'Esimerkki', 'olli@testi.example', '7777').slice(0, 4), 'TESTI Kaupunki', ...line('', '', '', '7777').slice(5)]), ctx());
    expect(ok).toMatchObject({ status: 'valmis', action: 'luo', groups: ['uudet'] }); expect(ok.org?.id).toBe('o1');
    expect(missing).toMatchObject({ status: 'estetty', groups: ['asiakas_puuttuu'], org: null });
    expect(toContactDecision(missing)).toBeNull();
  });
  it('tuo sähköpostittoman henkilön ja merkitsee hänet', () => {
    const [p] = buildContactPreview(parse(line('TESTI Eino', 'Puhelin', '', '9001', '', '040 000 0000')), ctx());
    expect(p).toMatchObject({ status: 'valmis', action: 'luo', email: '', phone: '040 000 0000' }); expect(p.groups).toContain('ilman_sahkopostia');
    expect(toContactDecision(p)).toEqual({ row_no: 2, decision: 'hyvaksy' });
  });
  it('virheellinen sähköposti vaatii päätöksen: korjaus tai tuonti ilman osoitetta', () => {
    const rows = parse(line('TESTI Vika', 'Osoite', 'vika(at)testi', '9001'));
    expect(buildContactPreview(rows, ctx())[0]).toMatchObject({ status: 'tarkista', needs: ['email'] });
    const fixed = buildContactPreview(rows, ctx(), { 2: { email: '' } })[0];
    expect(fixed.status).toBe('valmis'); expect(toContactDecision(fixed, { email: '' })).toMatchObject({ decision: 'muuta', email: '' });
  });
  it('sama henkilö saman asiakkaan toisella yksiköllä tallennetaan kerran', () => {
    const [a, b] = buildContactPreview(parse(line('TESTI Aino', 'Esimerkki', 'aino@testi.example', '9001'), line('TESTI Aino', 'Esimerkki', 'AINO@testi.example', '9002')), ctx());
    expect(a.action).toBe('luo'); expect(b).toMatchObject({ status: 'valmis', action: 'liita', groups: ['toinen_yksikko'] });
    expect(contactSummary([a, b], ctx()).created).toBe(1);
  });
  it('sama henkilö usealla asiakkaalla on yksi henkilö', () => {
    const [a, b] = buildContactPreview(parse(line('TESTI Aino', 'Esimerkki', 'aino@testi.example', '9001'), line('TESTI Aino', 'Esimerkki', 'aino@testi.example', '9003')), ctx());
    expect(a.groups).toEqual(['uudet', 'usea_asiakas']); expect(b).toMatchObject({ action: 'liita', groups: ['usea_asiakas'] });
    const existing = ctx({ contacts: [{ id: 'c1', organization_id: 'o1', name: 'TESTI Aino Esimerkki', email: 'aino@testi.example', phone: '1' }] });
    expect(buildContactPreview(parse(line('TESTI Aino', 'Esimerkki', 'aino@testi.example', '9003')), existing)[0]).toMatchObject({ status: 'valmis', action: 'liita', groups: ['usea_asiakas'] });
  });
  it('sama sähköposti eri nimellä menee tarkistettaviin', () => {
    const rows = parse(line('TESTI Aino', 'Esimerkki', 'yhteinen@testi.example', '9001'), line('TESTI Olli', 'Toinen', 'yhteinen@testi.example', '9003'));
    expect(buildContactPreview(rows, ctx()).map(p => [p.status, p.needs])).toEqual([['tarkista', ['same_email']], ['tarkista', ['same_email']]]);
    const existing = ctx({ contacts: [{ id: 'c1', organization_id: 'o1', name: 'TESTI Muu Nimi', email: 'aino@testi.example', phone: null }] });
    const p = buildContactPreview(parse(line('TESTI Aino', 'Esimerkki', 'aino@testi.example', '9001')), existing)[0];
    expect(p.status).toBe('tarkista'); expect(toContactDecision(p)).toBeNull();
  });
  it('ei yhdistä eri henkilöitä pelkän nimen perusteella', () => {
    const rows = parse(line('TESTI Aino', 'Esimerkki', 'aino1@testi.example', '9001'), line('TESTI Aino', 'Esimerkki', 'aino2@testi.example', '9001'));
    const p = buildContactPreview(rows, ctx()); expect(p.map(x => x.needs)).toEqual([['same_name'], ['same_name']]);
    const decided = buildContactPreview(rows, ctx(), { 2: { distinct: true }, 3: { distinct: true } });
    expect(decided.map(x => [x.status, x.action])).toEqual([['valmis', 'luo'], ['valmis', 'luo']]);
  });
  it('täydennys täyttää vain tyhjän puhelimen eikä koskaan korvaa arvoa', () => {
    const rows = parse(line('TESTI Aino', 'Esimerkki', 'aino@testi.example', '9001', '', '040 111'));
    const empty = ctx({ contacts: [{ id: 'c1', organization_id: 'o1', name: 'TESTI Aino Esimerkki', email: 'aino@testi.example', phone: null }] });
    expect(buildContactPreview(rows, empty)[0]).toMatchObject({ action: 'tayta', groups: ['taydennettavat'] });
    const filled = ctx({ contacts: [{ id: 'c1', organization_id: 'o1', name: 'TESTI Aino Esimerkki', email: 'aino@testi.example', phone: '050 999' }] });
    expect(buildContactPreview(rows, filled)[0]).toMatchObject({ action: 'ei_muutosta', groups: ['jo_tyotilassa'] });
  });
  it('Y-tunnusristiriita pysäyttää rivin, kunnes asiakas vahvistetaan', () => {
    const rows = parse(line('TESTI Aino', 'Esimerkki', 'aino@testi.example', '9001', '1111111-1'));
    expect(buildContactPreview(rows, ctx())[0]).toMatchObject({ status: 'tarkista', needs: ['business_id'] });
    expect(buildContactPreview(rows, ctx(), { 2: { confirmCustomer: true } })[0].status).toBe('valmis');
    expect(buildContactPreview(parse(line('TESTI Aino', 'Esimerkki', 'aino@testi.example', '9001', '12345671')), ctx())[0].status).toBe('valmis');
  });
  it('sama tiedosto uudelleen ei luo kaksoiskappaleita', () => {
    const rows = parse(line('TESTI Aino', 'Esimerkki', 'aino@testi.example', '9001'));
    expect(buildContactPreview(rows, ctx(), {}, { 2: { row_no: 2, outcome: 'luotu_yhteyshenkilo', error: null, organization_id: 'o1', contact_id: 'c1' } })[0]).toMatchObject({ status: 'tuotu', groups: ['jo_tuotu'], importedContactId: 'c1' });
    const imported = ctx({ contacts: [{ id: 'c1', organization_id: 'o1', name: 'TESTI Aino Esimerkki', email: 'aino@testi.example', phone: null }], contactUnits: [{ contact_id: 'c1', unit_id: 'u1' }] });
    const again = buildContactPreview(rows, imported)[0];
    expect(again.status).toBe('tuotu'); expect(toContactDecision(again)).toBeNull();
  });
  it('yhteenveto arvioi, monelta asiakkaalta yhteyshenkilöpuute korjaantuu', () => {
    const rows = parse(line('TESTI Aino', 'Esimerkki', 'aino@testi.example', '9001'), line('TESTI Olli', 'Toinen', 'olli@testi.example', '9003'), line('TESTI Ei', 'Asiakasta', 'ei@testi.example', '7777'));
    const c = ctx({ contacts: [{ id: 'c9', organization_id: 'o2', name: 'TESTI Vanha', email: 'vanha@testi.example', phone: null }] });
    const s = contactSummary(buildContactPreview(rows, c), c);
    expect(s).toMatchObject({ total: 3, created: 2, noCustomer: 1, gapFixed: 1 }); expect(s.customers.map(x => x.id)).toEqual(['o1', 'o2']);
  });
});
export type { ContactRaw };
