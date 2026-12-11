import { describe, expect, it } from 'vitest';
import { backfill, cardContact, carryOver, contactNote, daysInText, missingLater, trainerInText, withCarried, type CaptureValues } from './offerCapture';
import { IMPORT_FIELDS, normalizeExtraction, type ImportFields } from './offerImport';
import { prefillCheck } from './offerCheck';

const values = (p: Partial<CaptureValues>) => ({ ...Object.fromEntries(IMPORT_FIELDS.map(k => [k, ''])), ...p }) as CaptureValues;
const fields = (p: Record<string, string>): ImportFields => normalizeExtraction(Object.fromEntries(Object.entries(p).map(([k, value]) => [k, { value, confidence: 'varma', quote: value }])), Object.values(p).join('\n'));
const KERAVA = '21.–22.10.2026 8.30-15.30 kouluttaja Ritva Räisänen. Koulutukset Kirkkotiellä Tuusulan Keudassa luokassa 112/113. Yhteyshenkilö Janita Aulin.';

describe('days written in free text', () => {
  it('reads a day range that shares month and year', () => {
    expect(daysInText(KERAVA)).toEqual(['2026-10-21', '2026-10-22']);
  });
  it('reads a range across months, a list and single days, without taking clock times as days', () => {
    expect(daysInText('21.10.–3.11.2026 klo 8.30–15.30')).toEqual(['2026-10-21', '2026-11-03']);
    expect(daysInText('12., 13. ja 14.1.2027')).toEqual(['2027-01-12', '2027-01-13', '2027-01-14']);
    expect(daysInText('klo 8.30-15.30 ensi viikolla')).toEqual([]);
  });
});

describe('information written once is carried to the field that needs it', () => {
  it('takes start day, end day and trainer from the schedule text', () => {
    const c = carryOver(values({ schedule: KERAVA }));
    expect(c.starts_on?.value).toBe('2026-10-21');
    expect(c.ends_on?.value).toBe('2026-10-22');
    expect(c.trainer_wish?.value).toBe('Ritva Räisänen');
    expect(withCarried(values({ schedule: KERAVA })).starts_on).toBe('2026-10-21');
  });
  it('never overwrites what a person already gave', () => {
    const c = carryOver(values({ schedule: KERAVA, starts_on: '2026-10-20', trainer_wish: 'Kokenut ensiapukouluttaja' }));
    expect(c.starts_on).toBeUndefined();
    expect(c.trainer_wish).toBeUndefined();
  });
  it('finds a trainer only when a name follows the word', () => {
    expect(trainerInText('kouluttajana: Matti Meikäläinen')).toBe('Matti Meikäläinen');
    expect(trainerInText('kouluttaja sovitaan myöhemmin')).toBeNull();
  });
});

describe('an uncertain proposal beats an empty field', () => {
  it('proposes the only customer email and business ID in the source as uncertain', () => {
    const f = backfill(fields({ contact_name: 'Sirpa Laakso' }), 'Sirpa Laakso, sirpa.laakso@kerava.fi\nKeravan kaupunki 0127485-5\nKeuda Koulutuspalvelut Oy Y-tunnus 2764396-2 satu.vainio@keuda.fi');
    expect(f.contact_email).toMatchObject({ value: 'sirpa.laakso@kerava.fi', confidence: 'epavarma' });
    expect(f.business_id).toMatchObject({ value: '0127485-5', confidence: 'epavarma' });
  });
  it('leaves the email empty when the source has several customer addresses', () => {
    expect(backfill(fields({}), 'a@kerava.fi ja b@kerava.fi').contact_email.value).toBeNull();
  });
  it('uses the sales card contact when the source names the same person without an email', () => {
    const f = cardContact(fields({ contact_name: 'Sirpa Laakso' }), { name: 'Sirpa Laakso', email: 'sirpa.laakso@kerava.fi' });
    expect(f.contact_email).toMatchObject({ value: 'sirpa.laakso@kerava.fi', confidence: 'epavarma' });
    expect(cardContact(fields({ contact_name: 'Joku Muu' }), { name: 'Sirpa Laakso', email: 'sirpa.laakso@kerava.fi' }).contact_email.value).toBeNull();
  });
});

describe('what later steps will ask', () => {
  it('lists the still missing answers and counts carried days as answered', () => {
    const missing = missingLater(values({ schedule: KERAVA, contact_name: 'Sirpa Laakso' })).map(m => m.key);
    expect(missing).toContain('contact_email');
    expect(missing).not.toContain('starts_on');
    expect(missing).not.toContain('contact_name');
  });
  it('warns that a contact without an email is not stored', () => {
    expect(contactNote(values({ contact_name: 'Sirpa Laakso' }))).toContain('sähköposti puuttuu');
    expect(contactNote(values({ contact_name: 'Sirpa Laakso', contact_email: 's@kerava.fi' }))).toBeNull();
  });
});

describe('offer check prefill', () => {
  it('proposes the training days from the schedule line of an imported offer', () => {
    const { draft, marks } = prefillCheck({ amount: 1955, vat_basis: 'normal', vat_rate: 25.5, vat_reason: null, lines: [], starts_on: null, ends_on: null, terms: null, payment_terms: null, billing_mode: null, billing_installments: [],
      content: `Palvelu: EA1\nToivottu ajankohta: Ajankohdat sovitaan erikseen yhdessä\nPäivät ja kellonajat: ${KERAVA}\nOsallistujia: 20` } as never);
    expect(draft).toMatchObject({ startsOn: '2026-10-21', endsOn: '2026-10-22' });
    expect(marks.startsOn?.origin).toBe('tarjous');
  });
});
