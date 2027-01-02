import { describe, expect, it } from 'vitest';
import { orderBacklog } from './orderBacklog';
import { EMPTY_PRODUCTION, type ProductionData } from './productionCenter';

const now = new Date('2027-01-15T10:00:00Z');
const order = (id: string, total_net: unknown, extra: object = {}) => ({ id, total_net, starts_on: null, ends_on: null, ...extra }) as any;
const delivery = (id: string, order_id: string, production_status = 'suunnittelu', extra: object = {}) => ({ id, order_id, template_key: 't', title: id, production_status, production_owner_id: 'p', sales_owner_id: 's', created_at: '2026-12-01T00:00:00Z', ...extra });
const session = (id: string, delivery_id: string, day: string) => ({ id, delivery_id, seq: 1, title: id, starts_at: `${day}T08:00:00Z`, ends_at: `${day}T14:00:00Z` });
const data = (d: Partial<ProductionData>): ProductionData => ({ ...EMPTY_PRODUCTION, ...d });
const ids = (rows: { orderId: string }[]) => rows.map(r => r.orderId);

describe('Avoin tilauskanta', () => {
  it('counts a confirmed order and leaves a cancelled one out', () => {
    const b = orderBacklog(data({ orders: [order('a', 1000), order('b', 500, { cancelled_at: '2027-01-02T00:00:00Z' })] }), now);
    expect(b.total).toBe(1000); expect(ids(b.open)).toEqual(['a']);
  });
  it('drops finished work even when uninvoiced and keeps unfinished work invoiced in advance', () => {
    const b = orderBacklog(data({
      orders: [order('done', 1400), order('prepaid', 5200)],
      deliveries: [delivery('d1', 'done', 'päättynyt'), delivery('d2', 'prepaid')],
      sessions: [session('s2', 'd2', '2027-02-01')],
      billing: [{ delivery_id: 'd1', billing_ready: true, payment_status: 'ei_laskutettu' }, { delivery_id: 'd2', billing_ready: false, payment_status: 'laskutettu' }],
      billingInstallments: [{ order_id: 'prepaid', payment_status: 'laskutettu' } as any],
    }), now);
    expect(b.total).toBe(5200); expect(ids(b.open)).toEqual(['prepaid']);
  });
  it('treats held sessions with recorded actuals and archived trainings as delivered', () => {
    const b = orderBacklog(data({
      orders: [order('held', 900), order('arch', 700)],
      deliveries: [delivery('d1', 'held'), delivery('d2', 'arch', 'suunnittelu', { archived_at: '2027-01-10T00:00:00Z' })],
      sessions: [session('s1', 'd1', '2027-01-05')], actuals: [{ id: 'a1', session_id: 's1', held: true }],
    }), now);
    expect(b.total).toBe(0); expect(b.open).toEqual([]); expect(b.partial).toEqual([]);
  });
  it('counts one order once across several trainings', () => {
    const b = orderBacklog(data({ orders: [order('a', 3000)], deliveries: [delivery('d1', 'a'), delivery('d2', 'a')], sessions: [session('s1', 'd1', '2027-03-01'), session('s2', 'd2', '2027-04-01')] }), now);
    expect(b.total).toBe(3000); expect(b.open).toHaveLength(1); expect(b.open[0].deliveryIds).toEqual(['d1', 'd2']);
  });
  it('includes a confirmed order that has no training in production yet', () => {
    const b = orderBacklog(data({ orders: [order('a', 2400)] }), now);
    expect(b.total).toBe(2400); expect(b.open[0].detail).toBe('Ei vielä koulutusta tuotannossa');
  });
  it('reports a missing value separately instead of adding zero', () => {
    const b = orderBacklog(data({ orders: [order('a', 0), order('b', null), order('c', 800)] }), now);
    expect(b.total).toBe(800); expect(ids(b.missing)).toEqual(['a', 'b']); expect(b.missing[0].value).toBeNull();
  });
  it('keeps a partly delivered order out of the sum and names it', () => {
    const b = orderBacklog(data({
      orders: [order('part', 6000), order('mixed', 4000), order('notheld', 1000)],
      deliveries: [delivery('d1', 'part'), delivery('d2', 'mixed', 'päättynyt'), delivery('d3', 'mixed'), delivery('d4', 'notheld')],
      sessions: [session('s1', 'd1', '2027-01-05'), session('s2', 'd1', '2027-02-05'), session('s3', 'd3', '2027-02-05'), session('s4', 'd4', '2027-01-05'), session('s5', 'd4', '2027-02-05')],
      actuals: [{ id: 'a1', session_id: 's1', held: true }, { id: 'a4', session_id: 's4', held: false }],
    }), now);
    expect(ids(b.partial)).toEqual(['part', 'mixed']); expect(b.total).toBe(1000); expect(ids(b.open)).toEqual(['notheld']);
  });
});
