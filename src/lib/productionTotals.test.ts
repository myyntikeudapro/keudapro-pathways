import { describe, expect, it } from 'vitest';
import { EMPTY_PRODUCTION, withoutArchived, type ProductionData } from './productionCenter';
import { productionTotals } from './productionTotals';

const now = new Date('2026-12-04T10:00:00Z');
const del = (id: string, status = 'suunnittelu', archived_at: string | null = null) => ({ id, order_id: `o-${id}`, template_key: 't', title: id, production_status: status, production_owner_id: 'u1', sales_owner_id: 'u2', created_at: '2026-01-01T00:00:00Z', archived_at });
const ses = (id: string, delivery_id: string, starts_at: string) => ({ id, delivery_id, seq: 1, title: id, starts_at, ends_at: new Date(Date.parse(starts_at) + 7_200_000).toISOString() });
const book = (session_id: string) => ({ id: `b-${session_id}`, session_id, trainer_id: 'tr', status: 'vahvistettu' });
const totals = (all: ProductionData) => productionTotals(withoutArchived(all), all, now);

describe('productionTotals', () => {
  it('counts trainings starting within 30 days and how many of them are ready', () => {
    const all = { ...EMPTY_PRODUCTION, deliveries: [del('soon-ready'), del('soon-missing'), del('later'), del('unscheduled')],
      sessions: [ses('s1', 'soon-ready', '2026-12-20T08:00:00Z'), ses('s2', 'soon-missing', '2027-01-02T08:00:00Z'), ses('s3', 'later', '2027-01-28T08:00:00Z')],
      bookings: [book('s1'), book('s3')] };
    expect(totals(all)).toMatchObject({ upcoming: 2, upcomingReady: 1 });
  });
  it('counts trainings held this Helsinki year from recorded actuals, archived included, cancelled and other years excluded', () => {
    const all = { ...EMPTY_PRODUCTION,
      deliveries: [del('a', 'päättynyt'), del('arch', 'päättynyt', '2026-11-01T00:00:00Z'), del('cancelled', 'peruttu'), del('last-year', 'päättynyt'), del('no-actual', 'päättynyt')],
      sessions: [ses('a1', 'a', '2026-03-01T08:00:00Z'), ses('a2', 'a', '2026-03-02T08:00:00Z'), ses('r1', 'arch', '2026-05-01T08:00:00Z'), ses('c1', 'cancelled', '2026-06-01T08:00:00Z'), ses('l1', 'last-year', '2025-12-31T21:00:00Z'), ses('n1', 'no-actual', '2026-07-01T08:00:00Z'), ses('ny', 'a', '2025-12-31T22:30:00Z')],
      bookings: ['a1', 'a2', 'r1', 'c1', 'l1', 'n1', 'ny'].map(book),
      actuals: [{ id: '1', session_id: 'a1', held: true }, { id: '2', session_id: 'a2', held: true }, { id: '3', session_id: 'r1', held: true }, { id: '4', session_id: 'c1', held: true }, { id: '5', session_id: 'l1', held: true }, { id: '6', session_id: 'n1', held: false }, { id: '7', session_id: 'ny', held: true }] };
    // 'ny' starts 31.12.2025 22:30 UTC = 1.1.2026 00:30 in Helsinki, so it belongs to 2026.
    expect(totals(all)).toMatchObject({ year: '2026', heldTrainings: 2, heldSessions: 4 });
  });
  it('counts each training needing attention once and leaves archived ones out', () => {
    const all = { ...EMPTY_PRODUCTION, deliveries: [del('x'), del('ok'), del('arch', 'päättynyt', '2026-11-01T00:00:00Z')],
      sessions: [ses('x1', 'x', '2026-12-06T08:00:00Z'), ses('x2', 'x', '2026-12-07T08:00:00Z'), ses('k1', 'ok', '2026-12-08T08:00:00Z'), ses('r1', 'arch', '2026-10-01T08:00:00Z')],
      bookings: [book('k1'), book('r1')] };
    expect(totals(all)).toMatchObject({ attention: 1, openExceptions: 2 });
  });
});
