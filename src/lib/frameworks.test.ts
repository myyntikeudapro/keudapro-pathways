import { describe, expect, it } from 'vitest';
import { activationGaps, endingSoon, frameworkSummary, orderWarnings, parseAmount, priceVersionFor, type Framework, type FrameworkOrder, type FrameworkPrice } from './frameworks';

const f = (over: Partial<Framework> = {}): Framework => ({ id: 'f1', organization_id: 'o1', name: 'Ensiapukoulutukset', contract_ref: null, valid_from: '2026-01-01', valid_to: '2028-12-31', status: 'voimassa', sales_owner_id: 's', production_owner_id: 'p', service_key: 'osaaminen', vat_basis: 'yleinen', vat_rate: 25.5, vat_reason: null, terms: 'Ehdot', payment_terms: '14 pv netto', billing_mode: 'end', model: {}, cap_amount: null, cap_quantity: null, estimated_value: null, note: null, source_offer_version_id: null, updated_at: '', ...over });
const price = (version_no: number, valid_from: string | null, unit_price = 1000): FrameworkPrice => ({ framework_id: 'f1', version_no, valid_from, line_no: 1, description: 'Koulutuspäivä', unit: 'päivä', unit_price });
const order = (id: string, total_net: number, quantity: number, over: Partial<FrameworkOrder> = {}): FrameworkOrder => ({ id, framework_id: 'f1', lead_id: null, total_net, quantity, starts_on: '2026-03-01', ends_on: '2026-03-01', cancelled_at: null, framework_exception: null, framework_price_version: 1, ...over });

describe('framework agreements', () => {
  it('uses the price list in force on the first training day, so earlier orders keep their prices', () => {
    const prices = [price(1, '2026-01-01'), price(2, '2027-01-01', 1100)];
    expect(priceVersionFor(prices, '2026-10-21')).toBe(1);
    expect(priceVersionFor(prices, '2027-01-01')).toBe(2);
    expect(priceVersionFor(prices, '2025-12-01')).toBe(1);
    expect(priceVersionFor([], '2026-01-01')).toBeNull();
  });
  it('sums ordered and delivered work without cancelled orders and shows what is left of the cap', () => {
    const orders = [order('a', 1955, 2), order('b', 1000, 1), order('c', 5000, 5, { cancelled_at: '2026-04-01' }), order('x', 900, 1, { framework_id: 'other' })];
    const s = frameworkSummary(f({ cap_amount: 80000, cap_quantity: 40 }), orders, new Set(['a']));
    expect(s).toMatchObject({ orders: 2, orderedAmount: 2955, orderedQuantity: 3, deliveredAmount: 1955, deliveredOrders: 1, remainingAmount: 77045, remainingQuantity: 37 });
    expect(frameworkSummary(f(), orders).remainingAmount).toBeNull();
  });
  it('asks for a justification when the order goes past the validity or the cap, and not otherwise', () => {
    const fw = f({ cap_amount: 3000, cap_quantity: 3 }); const s = frameworkSummary(fw, [order('a', 2000, 2)]);
    expect(orderWarnings(fw, s, { starts_on: '2026-05-01', ends_on: '2026-05-02', amount: 1000, quantity: 1 })).toEqual([]);
    expect(orderWarnings(fw, s, { starts_on: '2025-12-30', ends_on: '2029-01-02', amount: 1000.01, quantity: 2 })).toHaveLength(4);
  });
  it('lists what is missing before an agreement can be marked as in force', () => {
    expect(activationGaps(f(), [price(1, null)], true)).toEqual([]);
    expect(activationGaps(f({ valid_to: null, terms: ' ', payment_terms: null, vat_basis: 'koulutus_veroton', vat_rate: 0 }), [], false)).toEqual(['Asiakkaalta puuttuu Y-tunnus', 'Voimassaolon alku- ja loppupäivä', 'ALV-käsittelyn peruste', 'Sopimusehdot', 'Maksuehto', 'Vähintään yksi hinnaston rivi']);
  });
  it('reminds 90 days before an agreement in force ends', () => {
    expect(endingSoon(f({ valid_to: '2027-03-01' }), '2026-12-11')).toBe(80);
    expect(endingSoon(f({ valid_to: '2027-06-01' }), '2026-12-11')).toBeNull();
    expect(endingSoon(f({ valid_to: '2027-01-01', status: 'paattynyt' }), '2026-12-11')).toBeNull();
  });
  it('reads Finnish amounts', () => {
    expect(parseAmount('1 250,50')).toBe(1250.5); expect(parseAmount('977.5')).toBe(977.5); expect(parseAmount('abc')).toBeNull(); expect(parseAmount('')).toBeNull();
  });
});

import { pipelineStage, type Lead } from './crm';
describe('sales board and framework agreements', () => {
  const lead = (status: string) => ({ id: 'l1', status } as Lead);
  it('does not leave a deal that became a framework agreement waiting for a handoff', () => {
    const viaFramework = [{ lead_id: 'l1', total_net: null, cancelled_at: null, handoff_state: 'framework' }];
    expect(pipelineStage(lead('koulutukseen'), [], [])).toBe('voitettu');
    expect(pipelineStage(lead('koulutukseen'), [], viaFramework)).toBe('tuotannossa');
    expect(pipelineStage(lead('kartoitus tehty'), [{ lead_id: 'l1', status: 'accepted' }], viaFramework)).toBe('tuotannossa');
    expect(pipelineStage(lead('ei jatkoon'), [], viaFramework)).toBe('ei jatkoon');
  });
});
import { parseSeveraNumbers, severaNumbersGap, frameworkError } from './frameworks';
describe('framework Severa numbers', () => {
  it('one agreement can carry several numbers, written once each', () => {
    expect(parseSeveraNumbers('1452, 1533')).toEqual(['1452', '1533']);
    expect(parseSeveraNumbers(' 1452;1533  1452 ')).toEqual(['1452', '1533']);
    expect(parseSeveraNumbers('  ')).toEqual([]);
  });
  it('names the limits before saving and explains a number taken by another agreement', () => {
    expect(severaNumbersGap('1452, 1533')).toBeNull();
    expect(severaNumbersGap(Array.from({ length: 11 }, (_, i) => String(1000 + i)).join(','))).toBe('Enintään 10 Severa-numeroa');
    expect(frameworkError('FRAMEWORK_SEVERA_TAKEN')).toBe('Severa-numero on jo toisella puitesopimuksella.');
  });
});
