// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCOUNT_OWNER_ID } from './customerActions';
import { buildPreview, checkBusinessId, cleanText, importSummary, isInternalCard, matchOwner, parseCsv, parseTable, toDecision, unitDeleteBlock, type ImportContext, type ImportRow, type RawRow } from './customerImport';

// Invented business IDs with valid check digits; no real company is meant.
const A = '9900001-8', B = '9900002-6', C = '9900003-4', EXISTING = '0000001-9';
const staff = [{ user_id: 'u-heikki', display_name: 'TESTI Heikki Myyjä', email: 'h@example.com' }, { user_id: 'u-satu', display_name: 'TESTI Satu Tuottaja', email: 's@example.com' }];
const ctx: ImportContext = { staff, units: [], orgs: [{ id: 'org-1', name: 'TESTI Hoiva Oy', business_id: EXISTING, owner_id: 'u-heikki' }] };
const row = (rowNo: number, patch: Partial<RawRow>): ImportRow => ({ rowNo, raw: { name: `TESTI-Yritys ${rowNo} Oy`, customer_no: String(1000 + rowNo), street: 'Koekatu 1', postal_code: '00100', city: 'HELSINKI', business_id: A, owner: 'TESTI Heikki Myyjä', open_projects: '', ...patch } });
const one = (patch: Partial<RawRow>, c = ctx) => buildPreview([row(2, patch)], c)[0];

describe('Y-tunnuksen tarkistus', () => {
  it('accepts only the exact form with a valid check digit as such', () => {
    expect(checkBusinessId(A)).toMatchObject({ status: 'ok', value: A });
    expect(checkBusinessId('9900001-3').status).toBe('virheellinen');
    expect(checkBusinessId(' ').status).toBe('puuttuu');
  });
  it('proposes, never silently applies, a normalised form', () => {
    expect(checkBusinessId('9900001–8')).toMatchObject({ status: 'normalisoitava', value: A });
    expect(checkBusinessId('FI99000018')).toMatchObject({ status: 'normalisoitava', value: A });
    expect(checkBusinessId('99000018')).toMatchObject({ status: 'normalisoitava', value: A });
    expect(checkBusinessId('0933845')).toMatchObject({ status: 'virheellinen', value: null });
    expect(one({ business_id: '9900001–8' }).status).toBe('tarkista');
    expect(buildPreview([row(2, { business_id: '9900001–8' })], ctx, { 2: { confirmNormalized: true } })[0]).toMatchObject({ status: 'valmis', businessId: A });
  });
});

describe('Rivien jäsennys', () => {
  it('cleans invisible characters and extra spaces from names', () => {
    expect(cleanText('\u200b\u200bTESTI-Kaupunki  /  elinvoima ')).toBe('TESTI-Kaupunki / elinvoima');
  });
  it('reads the Severa columns by header and requires the key ones', () => {
    const t = parseTable([['Asiakkaan nimi', 'Asiakasnumero', 'Osoite', 'Postinumero', 'Kotipaikka', 'Y-tunnus', 'Asiakasvastaava', 'Avoimet projektit'], ['TESTI-A Oy', '7', 'Katu 1', '00100', 'HELSINKI', A, 'TESTI Satu Tuottaja', '1'], ['', '', '', '', '', '', '', '']]);
    expect(t.error).toBeNull(); expect(t.rows).toEqual([{ rowNo: 2, raw: { name: 'TESTI-A Oy', customer_no: '7', street: 'Katu 1', postal_code: '00100', city: 'HELSINKI', business_id: A, owner: 'TESTI Satu Tuottaja', open_projects: '1' } }]);
    expect(parseTable([['Nimi', 'Numero'], ['x', '1']]).error).toContain('Asiakkaan nimi');
  });
  it('parses semicolon CSV with quotes', () => {
    expect(parseCsv('\uFEFFAsiakkaan nimi;Asiakasnumero\r\n"TESTI; ""A"" Oy";7\r\n')).toEqual([['Asiakkaan nimi', 'Asiakasnumero'], ['TESTI; "A" Oy', '7']]);
  });
});

describe('Asiakasvastaavan täsmäytys', () => {
  it('matches only an exact, unique workspace user name', () => {
    expect(matchOwner(' testi  heikki myyjä ', staff)).toEqual({ id: 'u-heikki', status: 'loytyi' });
    expect(matchOwner('TESTI Heidi Poissa', staff)).toEqual({ id: null, status: 'ei_kayttajaa' });
    expect(matchOwner('Heikki', staff).id).toBeNull();
    expect(matchOwner('TESTI Heikki Myyjä', [...staff, { ...staff[0], user_id: 'u-2' }])).toEqual({ id: null, status: 'moniselitteinen' });
    expect(matchOwner('', staff).status).toBe('tyhja');
  });
  it('keeps an unmatched unit owner empty but defaults the customer to Heikki', () => {
    const p = one({ owner: 'TESTI Heidi Poissa' });
    expect(p).toMatchObject({ status: 'valmis', ownerId: null, orgOwnerId: DEFAULT_ACCOUNT_OWNER_ID }); expect(p.flags).toContain('vastaava_puuttuu');
  });
});

describe('Rivien luokittelu', () => {
  it('proposes a new customer with one unit for a new business ID', () => {
    const p = one({});
    expect(p).toMatchObject({ status: 'valmis', action: 'uusi_asiakas', orgName: 'TESTI-Yritys 2 Oy', unitName: 'TESTI-Yritys 2 Oy', ownerId: 'u-heikki', orgOwnerId: 'u-heikki' });
    expect(toDecision(p, false)).toMatchObject({ decision: 'hyvaksy', business_id: A, organization_id: null, with_address: false });
  });
  it('adds a unit to an existing customer and never proposes changing it', () => {
    const p = one({ business_id: EXISTING, owner: 'TESTI Satu Tuottaja' });
    expect(p).toMatchObject({ status: 'valmis', action: 'lisaa_yksikko', ownerId: 'u-satu' }); expect(p.targetOrg?.id).toBe('org-1');
    expect(p.flags).toContain('olemassa_oleva'); expect(p.notes.join(' ')).toContain('Asiakkaan vastaavaa ei muuteta');
  });
  it('groups several cards of one business ID as units of one customer', () => {
    const ps = buildPreview([row(2, { name: 'TESTI-Kaupunki / elinvoimapalvelut', business_id: B }), row(3, { name: 'TESTI-Kaupunki', business_id: B, owner: 'TESTI Satu Tuottaja' }), row(4, { name: 'TESTI-Kaupunki / sivistys', business_id: B })], ctx);
    expect(ps.every(p => p.flags.includes('monta_korttia') && p.orgName === 'TESTI-Kaupunki' && p.orgOwnerId === DEFAULT_ACCOUNT_OWNER_ID)).toBe(true);
    expect(ps.map(p => p.unitName)).toEqual(['TESTI-Kaupunki / elinvoimapalvelut', 'TESTI-Kaupunki', 'TESTI-Kaupunki / sivistys']);
    expect(importSummary(ps)).toMatchObject({ newCustomers: 1, units: 3, existingCustomers: 0 });
  });
  it('never imports internal cards', () => {
    expect(isInternalCard('Keuda koulutuspalvelut – Avoimet koulutukset')).toBe(true); expect(isInternalCard('Keuda projektipohjat')).toBe(true); expect(isInternalCard('TESTI-Keuda Oy')).toBe(false);
    const p = one({ name: 'Keuda projektipohjat' });
    expect(p.status).toBe('sisainen'); expect(toDecision(p, false)).toBeNull();
  });
  it('blocks rows that cannot be imported safely', () => {
    expect(one({ business_id: '' }).status).toBe('estetty');
    expect(one({ business_id: '0933845' }).status).toBe('estetty');
    expect(one({ customer_no: '' }).status).toBe('estetty');
    const dup = buildPreview([row(2, { customer_no: '55' }), row(3, { customer_no: '55', business_id: B })], ctx);
    expect(dup.map(p => p.status)).toEqual(['estetty', 'estetty']); expect(dup[0].flags).toContain('paallekkaisyys');
  });
  it('flags the same name under different business IDs', () => {
    const ps = buildPreview([row(2, { name: 'TESTI-Sama Oy' }), row(3, { name: 'TESTI-Sama Oy', business_id: C })], ctx);
    expect(ps.every(p => p.flags.includes('paallekkaisyys') && p.status === 'valmis')).toBe(true);
  });
});

describe('Muutokset ja toistoturvallisuus', () => {
  it('applies the admin edits and records them as a change', () => {
    const p = buildPreview([row(2, { business_id: '' })], ctx, { 2: { organizationId: 'org-1', unitName: 'TESTI-Yksikkö', ownerId: null } })[0];
    expect(p).toMatchObject({ status: 'valmis', action: 'lisaa_yksikko', unitName: 'TESTI-Yksikkö', ownerId: null, edited: true });
    expect(toDecision(p, true)).toMatchObject({ decision: 'muuta', organization_id: 'org-1', business_id: null, owner_id: null, with_address: true });
    expect(buildPreview([row(2, { business_id: '0933845' })], ctx, { 2: { businessId: C } })[0]).toMatchObject({ status: 'valmis', businessId: C });
  });
  it('shows a row whose Severa number already exists as imported', () => {
    const c = { ...ctx, units: [{ id: 'unit-1', organization_id: 'org-1', source_system: 'Severa', source_customer_no: '1002' }] };
    const p = one({}, c);
    expect(p).toMatchObject({ status: 'tuotu', action: null, importedOrgId: 'org-1' }); expect(toDecision(p, false)).toBeNull(); expect(importSummary([p]).units).toBe(0);
  });
  it('treats a new customer created earlier in the same file as existing on the next preview', () => {
    const c = { ...ctx, orgs: [...ctx.orgs, { id: 'org-2', name: 'TESTI-Kaupunki', business_id: B, owner_id: null }], units: [{ id: 'unit-1', organization_id: 'org-2', source_system: 'Severa', source_customer_no: '1002' }] };
    const ps = buildPreview([row(2, { business_id: B }), row(3, { business_id: B })], c);
    expect(ps.map(p => p.status)).toEqual(['tuotu', 'valmis']); expect(importSummary(ps)).toMatchObject({ newCustomers: 0, units: 1, existingCustomers: 1 });
  });
  it('keeps a skipped row skipped until it is reopened, and shows a stored error', () => {
    const stored = { 2: { row_no: 2, outcome: 'ohitettu', error: null, organization_id: null } };
    expect(buildPreview([row(2, {})], ctx, {}, stored)[0].status).toBe('ohitettu');
    expect(buildPreview([row(2, {})], ctx, { 2: { reopened: true } }, stored)[0].status).toBe('valmis');
    expect(buildPreview([row(2, {})], ctx, {}, { 2: { row_no: 2, outcome: 'virhe', error: 'INVALID_BUSINESS_ID', organization_id: null } })[0]).toMatchObject({ status: 'valmis', error: 'INVALID_BUSINESS_ID' });
  });
  it('archives instead of deleting a unit that carries a Severa number', () => {
    expect(unitDeleteBlock({ source_customer_no: '12', import_batch_id: 'b' })).toBeTruthy(); expect(unitDeleteBlock({ source_customer_no: null, import_batch_id: null })).toBeNull();
  });
});

describe('Missing customer owner defaults to Heikki (22.12.2026)', () => {
  it('defaults an empty Severa customer owner and carries it into the decision', () => {
    const p = one({ owner: '' });
    expect(p.orgOwnerId).toBe(DEFAULT_ACCOUNT_OWNER_ID);
    expect(toDecision(p, true)?.org_owner_id).toBe(DEFAULT_ACCOUNT_OWNER_ID);
    expect(p.ownerId).toBeNull();
    expect(p.notes.join(' ')).toContain('Heikki Kallunki');
  });
  it('preserves a named customer owner and never replaces an existing customer in the import', () => {
    expect(one({ owner: 'TESTI Satu Tuottaja' }).orgOwnerId).toBe('u-satu');
    const p = one({ business_id: EXISTING, owner: '' });
    expect(p.targetOrg?.owner_id).toBe('u-heikki');
    expect(toDecision(p, true)?.business_id).toBe(EXISTING); // Existing customer is resolved server-side by this exact business ID.
  });
});

describe('Omistajan päätökset 21.12.2026', () => {
  const hk = [...staff, { user_id: 'u-hk', display_name: 'Heikki Kallunki', email: 'hk@example.com' }];
  it('replaces Heidi Leskinen and Teemu Pohjonen with Heikki Kallunki', () => {
    expect(matchOwner('Heidi Leskinen', hk)).toEqual({ id: 'u-hk', status: 'loytyi', replacedBy: 'Heikki Kallunki' });
    expect(matchOwner(' teemu  pohjonen', hk).id).toBe('u-hk');
    expect(matchOwner('Heidi Leskinen', staff)).toEqual({ id: null, status: 'ei_kayttajaa' });
    const p = one({ owner: 'Teemu Pohjonen' }, { ...ctx, staff: hk });
    expect(p.ownerId).toBe('u-hk'); expect(p.notes.join(' ')).toContain('korvataan: Heikki Kallunki');
  });
  it('proposes dropping an extra leading zero but only hints at a missing check digit', () => {
    expect(checkBusinessId('09900001-8')).toMatchObject({ status: 'normalisoitava', value: A });
    expect(checkBusinessId('9900001')).toMatchObject({ status: 'virheellinen', value: null });
    expect(checkBusinessId('9900001').note).toContain(A);
  });
  it('puts rows with a missing or unprovable business ID in Epäselvät and never imports them as such', () => {
    for (const business_id of ['', '9900001-3', '9900001', '7725258666']) {
      const p = one({ business_id });
      expect(p.flags).toContain('epaselva'); expect(toDecision(p, true)).toBeNull();
    }
    expect(one({ business_id: '9900001–8' }).flags).not.toContain('epaselva');
    expect(one({}).flags).not.toContain('epaselva');
  });
});
