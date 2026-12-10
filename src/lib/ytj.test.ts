import { describe, expect, it } from 'vitest';
import { registryLookupTerm } from './ytj';

describe('registryLookupTerm', () => {
  it('searches by a valid business ID even when a name is given', () => {
    expect(registryLookupTerm('Cleodia Group Oy', '0112038-9')).toBe('0112038-9');
  });
  it('falls back to the name when the business ID is missing or invalid', () => {
    expect(registryLookupTerm('  Cleodia Group Oy ', '')).toBe('Cleodia Group Oy');
    expect(registryLookupTerm('Cleodia Group Oy', '1234567-8')).toBe('Cleodia Group Oy');
  });
  it('gives nothing to search with for a name shorter than three characters', () => {
    expect(registryLookupTerm('Oy', '')).toBe('');
  });
});
