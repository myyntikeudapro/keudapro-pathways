import { describe, expect, it } from 'vitest';
import { salesKpis, filterByOwner } from './salesKpis';

const now = new Date('2026-12-15T10:00:00Z');
const lead = (id: string, o: Partial<{ status: string; owner_id: string | null; deal_value: number | null; sale_closed_at: string | null }> = {}) =>
  ({ id, status: 'uusi', owner_id: 'u1', deal_value: null, sale_closed_at: null, ...o });
const offer = (lead_id: string, o: Partial<{ status: string; amount: number; probability: number; expected_close: string | null }> = {}) =>
  ({ lead_id, status: 'sent', amount: 1000, probability: 50, expected_close: '2026-12-20', ...o });

describe('salesKpis', () => {
  it('avoin myynti laskee vain avoimet ja kertoo puuttuvat arvot', () => {
    const r = salesKpis({ now, tasks: [], offers: [], leads: [lead('a', { deal_value: 900 }), lead('b'), lead('c', { status: 'koulutukseen', deal_value: 5000 }), lead('d', { status: 'ei jatkoon', deal_value: 100 })] });
    expect(r.open).toEqual({ count: 2, value: 900, missingValues: 1, outside: 0 });
  });
  it('ennuste painottaa vain tämän kuun avoimet tarjoukset todennäköisyydellä', () => {
    const r = salesKpis({ now, tasks: [], leads: [lead('a'), lead('z', { status: 'ei jatkoon' })], offers: [
      offer('a'), offer('a', { status: 'draft', amount: 2000, probability: 25 }), offer('a', { status: 'accepted' }), offer('a', { expected_close: '2027-01-05' }), offer('z'),
    ] });
    expect(r.forecast).toEqual({ count: 2, total: 3000, weighted: 1000 });
  });
  it('voitettu tässä kuussa käyttää päätöspäivää Helsingin ajassa eikä päättele puuttuvia arvoja', () => {
    const r = salesKpis({ now, tasks: [], offers: [], leads: [
      lead('a', { status: 'koulutukseen', deal_value: 1200, sale_closed_at: '2026-11-30T22:30:00Z' }),
      lead('b', { status: 'koulutukseen', deal_value: null, sale_closed_at: '2026-12-02T08:00:00Z' }),
      lead('c', { status: 'koulutukseen', deal_value: 700, sale_closed_at: '2026-11-30T21:30:00Z' }),
      lead('d', { status: 'koulutukseen', deal_value: 400, sale_closed_at: null }),
    ] });
    expect(r.won).toEqual({ count: 2, revenue: 1200, missingValues: 1 });
  });
  it('huomiota vaativat: erääntyneet tehtävät, vastuuttomat ja ristiriidat vain avoimilta', () => {
    const r = salesKpis({ now, offers: [], conflictLeadIds: ['a', 'c'], leads: [lead('a', { owner_id: null }), lead('b'), lead('c', { status: 'koulutukseen' })], tasks: [
      { lead_id: 'b', due_at: '2026-12-14T10:00:00Z', completed_at: null },
      { lead_id: 'b', due_at: '2026-12-16T10:00:00Z', completed_at: null },
      { lead_id: 'b', due_at: '2026-12-01T10:00:00Z', completed_at: '2026-12-02T10:00:00Z' },
      { lead_id: 'c', due_at: '2026-12-01T10:00:00Z', completed_at: null },
    ] });
    expect(r.attention).toEqual({ overdueTasks: 1, unassigned: 1, conflicts: 1, awaitingHandoff: 0, total: 3 });
  });
});

describe('filterByOwner', () => {
  const rows = [{ owner_id: 'me' }, { owner_id: 'x' }, { owner_id: null }];
  it('suodattaa myyjän mukaan', () => {
    expect(filterByOwner(rows, 'all', 'me')).toHaveLength(3);
    expect(filterByOwner(rows, 'mine', 'me')).toEqual([{ owner_id: 'me' }]);
    expect(filterByOwner(rows, 'none', 'me')).toEqual([{ owner_id: null }]);
    expect(filterByOwner(rows, 'x', 'me')).toEqual([{ owner_id: 'x' }]);
  });
  it('huomiota vaativat: voitettu kauppa lasketaan, kunnes luovutus on tuotannolla', () => {
    const o = (lead_id: string, handoff_state: string | null) => ({ lead_id, total_net: 1, cancelled_at: null, handoff_state });
    const leads = [lead('w1', { status: 'koulutukseen' }), lead('w2', { status: 'koulutukseen' }), lead('w3', { status: 'koulutukseen' }), lead('lost', { status: 'ei jatkoon' })];
    const r = salesKpis({ now, offers: [], tasks: [], leads, orders: [o('w1', null), o('w2', 'accepted')] });
    expect(r.attention.awaitingHandoff).toBe(2);
    expect(r.attention.total).toBe(2);
    expect(salesKpis({ now, offers: [], tasks: [], leads }).attention.awaitingHandoff).toBe(0);
  });
  it('huomiota vaativat: myöhässä olevat asiakkuustehtävät lasketaan erääntyneisiin, tulevat ja valmiit eivät', () => {
    const r = salesKpis({ now, offers: [], tasks: [], leads: [], customerTasks: [{ due_at: '2026-12-14T10:00:00Z', completed_at: null }, { due_at: '2026-12-16T10:00:00Z', completed_at: null }, { due_at: '2026-12-01T10:00:00Z', completed_at: '2026-12-02T10:00:00Z' }] });
    expect(r.attention.overdueTasks).toBe(1);
    expect(r.attention.total).toBe(1);
  });
  it('leaves sales work invoiced by Keuda kuntayhtymä out of the open-sales sum but keeps it in the count', () => {
    const r = salesKpis({ now, tasks: [], offers: [], outsideLeadIds: new Set(['b']), leads: [lead('a', { deal_value: 900 }), lead('b', { deal_value: 5000 }), lead('c')] });
    expect(r.open).toEqual({ count: 3, value: 900, missingValues: 1, outside: 1 });
  });
});
