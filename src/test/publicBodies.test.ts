import { describe, expect, it } from 'vitest';
import { parsePtv, parseVies, ptvForm } from '../../supabase/functions/ytj-lookup/publicBodies';

describe('business IDs outside the trade register', () => {
  it('reads a city from the VAT register with street, postcode and city split', () => {
    const c = parseVies({ isValid: true, name: 'Keravan kaupunki', address: 'PL 123\n04201 KERAVA' }, '0127485-5');
    expect(c).toMatchObject({ businessId: '0127485-5', name: 'Keravan kaupunki', street: 'PL 123', postalCode: '04201', city: 'Kerava', active: true });
  });
  it('gives no organisation for an ID that is not VAT registered', () => {
    expect(parseVies({ isValid: false, name: '---', address: '---' }, '0202283-5')).toBeNull();
  });
  it('names the organisation form only when every public-sector unit with the ID shares it', () => {
    expect(ptvForm([{ organizationType: 'Municipality' }])).toBe('Kunta');
    expect(ptvForm([{ organizationType: 'State' }, { organizationType: 'Company' }])).toBeNull();
  });
  it('does not pick one agency when several share the business ID', () => {
    const unit = (n: string) => ({ businessCode: '0245872-8', organizationType: 'State', organizationNames: [{ language: 'fi', type: 'Name', value: n }] });
    expect(parsePtv([unit('Taiteen edistämiskeskus'), unit('Opetus- ja kulttuuriministeriö')], '0245872-8')).toBeNull();
    expect(parsePtv([unit('Opetus- ja kulttuuriministeriö')], '0245872-8')?.name).toBe('Opetus- ja kulttuuriministeriö');
  });
});
