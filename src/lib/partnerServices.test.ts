import { describe, expect, it } from 'vitest';
import { addPartnerService, partnerServiceOptions } from './partnerServices';

describe('partner services', () => {
  it('offers a service without a published service card', () => {
    expect(partnerServiceOptions([], [])).toContain('Noste');
  });
  it('includes draft card names and preserves previous selections', () => {
    expect(partnerServiceOptions(['Nuorten valmennus'], ['Vanha palvelu'])).toEqual(expect.arrayContaining(['Nuorten valmennus', 'Vanha palvelu']));
  });
  it('allows a service not yet in the register', () => {
    expect(addPartnerService(['Noste'], '  Uusi valmennus  ')).toEqual(['Noste', 'Uusi valmennus']);
  });
  it('does not add an empty or duplicate service', () => {
    expect(addPartnerService(['Noste'], 'noste')).toEqual(['Noste']);
    expect(addPartnerService(['Noste'], ' ')).toEqual(['Noste']);
  });
});