import { describe, expect, it } from 'vitest';
import { emptyPricing, pricingValue, pricingCalculation as calc, pricingErrors, pricingForm, type PricingEstimate } from './productPricing';
const p = (patch: Partial<PricingEstimate> = {}): PricingEstimate => ({ unit_cents: 10000, unit: 'participant', tax: 'taxable', vat_bps: 2550, tax_reason: '', fixed_cents: 90000, variable_cents: 1000, planned_count: 10, max_count: null, target_bps: null, note: '', ...patch });
describe('Tuotteen kannattavuuden säännöt', () => {
 it('100 euron ALV 25,5 % on 25,50 euroa', () => { expect(calc(p()).vat).toBe(2550); expect(calc(p()).gross).toBe(12550); });
 it('nollakatteen raja on 10: 9 tuottaa -90 €, 10 tuottaa 0 €, 11 tuottaa 90 €', () => { expect(calc(p()).minimum).toBe(10); expect([9,10,11].map(n => calc(p({ planned_count:n })).margin)).toEqual([-9000,0,9000]); });
 it('20 prosentin tavoite vaatii 13 osallistujaa', () => { expect(calc(p({ target_bps:2000 })).targetMinimum).toBe(13); expect(calc(p({ planned_count:12 })).percent).toBeLessThan(20); expect(calc(p({ planned_count:13 })).percent).toBeGreaterThanOrEqual(20); });
 it('8 paikan kapasiteetti ei riitä 10 osallistujan nollakatteeseen', () => { expect(calc(p({ max_count:8 })).warnings.length).toBeGreaterThan(0); });
 it('ryhmähinnan kate pienenee lisäosallistujista', () => { const x = p({ unit:'group', unit_cents:90000, fixed_cents:70000 }); expect(calc(x).margin).toBe(10000); expect(calc({ ...x, planned_count:11 }).margin).toBe(9000); expect(calc(x).minimum).toBeNull(); expect(calc(x).maximum).toBe(20); });
 it('tyhjä kustannus ei ole nolla', () => { expect(pricingValue(emptyPricing()).fixed_cents).toBeNull(); expect(calc(p({ fixed_cents:null })).minimum).toBeNull(); expect(calc(p({ fixed_cents:0, variable_cents:0 })).minimum).toBe(1); });
 it('negatiivinen osallistujakate ei saavuta nollakatetta', () => expect(calc(p({ variable_cents:11000 })).impossible).toBe(true));
 it('nollakate ilman kiinteitä kustannuksia saavutetaan yhdellä', () => expect(calc(p({ variable_cents:10000, fixed_cents:0 })).minimum).toBe(1));
 it('nollamyynnillä ei ole kateprosenttia', () => expect(calc(p({ unit_cents:0, fixed_cents:0, variable_cents:0 })).percent).toBeNull());
 it('veroton toiminta ja nollaverokanta erottuvat mutta molempien vero on nolla', () => { expect(calc(p({ tax:'exempt', vat_bps:null })).vat).toBe(0); expect(calc(p({ tax:'zero', vat_bps:null })).vat).toBe(0); });
 it('puuttuva verokohtelu ei näytä verollista hintaa', () => expect(calc(p({ tax:null })).gross).toBeNull());
 it('sentit ja suomalaiset desimaalit säilyvät muunnoksissa', () => { const x = p({ unit_cents:12345 }); expect(pricingValue(pricingForm(x))).toEqual(x); });
 it('virheelliset luvut estävät tallennuksen', () => { expect(pricingErrors({ ...emptyPricing(), fixed_cents:'-1', planned_count:'1,5', target_bps:'100' })).toHaveLength(3); });
 it('pyöristää puolen sentin veron ylöspäin', () => expect(calc(p({ unit_cents:1, vat_bps:5000 })).vat).toBe(1));
});
