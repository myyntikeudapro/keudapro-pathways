import { describe, expect, it } from 'vitest';
import { audienceError, audienceExportRow, cleanAudienceSearch, contactGroups, validAudienceEmail, type AudienceContact } from '@/lib/marketingAudiences';

const audiences = [{ audience_id: 'a', name: 'Päättäjät' }, { audience_id: 'b', name: 'Turvallisuuskoulutukset' }];
const contact: AudienceContact = { id: '1', email: 'x@example.fi', first_name: 'Aino', last_name: null, phone: null, organization: null, marketing_status: 'unverified', status_note: null,
  groups: [{ audience_id: 'b', source_lists: ['TurPa 56', 'Turvallisuuspäällikön valmennusohjelma 2023 (ryhmä 3)'] }, { audience_id: 'a', source_lists: ['Päättäjät'] }] };

describe('markkinoinnin kohderyhmät', () => {
  it('näyttää ryhmät listan järjestyksessä ja alkuperäiset listat kerran', () => {
    const g = contactGroups(contact, audiences);
    expect(g.names).toEqual(['Päättäjät', 'Turvallisuuskoulutukset']);
    expect(g.sources).toEqual(['Päättäjät', 'TurPa 56', 'Turvallisuuspäällikön valmennusohjelma 2023 (ryhmä 3)']);
  });
  it('vie listalla olon ilman markkinointilupaa tilassa Ei varmennettu', () => {
    expect(audienceExportRow(contact, audiences)[7]).toBe('Ei varmennettu');
  });
  it('poistaa hausta suodatinmerkit', () => {
    expect(cleanAudienceSearch(' a,b(c)%*@keuda.fi ')).toBe('abc@keuda.fi');
  });
  it('tarkistaa sähköpostin ja selittää virheet', () => {
    expect(validAudienceEmail('a@b.fi')).toBe(true); expect(validAudienceEmail('a@b')).toBe(false);
    expect(audienceError('MKT_AUDIENCE_BASIS_REQUIRED')).toBe('Kirjaa, mihin markkinointilupa perustuu.');
    expect(audienceError('muu')).toBe('Tallennus ei onnistunut. Yritä uudelleen.');
  });
});
