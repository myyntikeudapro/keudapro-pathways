import { describe, expect, it } from 'vitest';
import { legacyMarketingRedirect } from './workspaceRoutes';

describe('legacyMarketingRedirect', () => {
  it('ohjaa myynnin välilehdet myyntisivulle parametreineen', () => {
    expect(legacyMarketingRedirect('?tab=leads&asiakas=l1&tehtava=offers&tarjous=o1')).toBe('/admin/myynti?tab=leads&asiakas=l1&tehtava=offers&tarjous=o1');
    expect(legacyMarketingRedirect('?tab=daily')).toBe('/admin/myynti?tab=daily');
  });
  it('tavoitteet avautuvat myynnin tuloksiin ja käyttäjät asetuksiin', () => {
    expect(legacyMarketingRedirect('?tab=goals&palvelu=aly')).toBe('/admin/myynti?tab=sales&palvelu=aly');
    expect(legacyMarketingRedirect('?tab=users')).toBe('/admin/asetukset?tab=users');
  });
  it('markkinoinnin välilehdet ja tyhjä osoite jäävät paikalleen', () => {
    expect(legacyMarketingRedirect('?tab=overview')).toBeNull();
    expect(legacyMarketingRedirect('?palvelu=muutosturva')).toBeNull();
  });
});
