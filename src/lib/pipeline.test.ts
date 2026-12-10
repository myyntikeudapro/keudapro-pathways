import { describe, it, expect } from 'vitest';
import { pipelineColumns } from './crm';
import type { Lead } from './crm';
const l = (status: string, deal_value: number | null, id = status) => ({ id, status, deal_value } as Lead);
describe('pipelineColumns', () => {
  const order = (lead_id: string, handoff_state: string | null, cancelled_at: string | null = null) => ({ lead_id, total_net: 1, cancelled_at, handoff_state });
  const keyOf = (cols: ReturnType<typeof pipelineColumns>, id: string) => cols.find(c => c.items.some(x => x.id === id))?.key;
  it('keeps a won deal waiting until its handoff is with production', () => {
    const leads = [l('koulutukseen', 1, 'noorder'), l('koulutukseen', 1, 'confirmed'), l('koulutukseen', 1, 'returned'), l('koulutukseen', 1, 'cancelled'), l('koulutukseen', 1, 'submitted'), l('koulutukseen', 1, 'accepted')];
    const cols = pipelineColumns(leads, [], [order('confirmed', null), order('returned', 'returned'), order('cancelled', 'accepted', '2026-12-01'), order('submitted', 'submitted'), order('accepted', 'accepted')]);
    expect(cols.find(c => c.key === 'voitettu')?.items.map(x => x.id).sort()).toEqual(['cancelled', 'confirmed', 'noorder', 'returned']);
    expect(cols.find(c => c.key === 'tuotannossa')?.items.map(x => x.id).sort()).toEqual(['accepted', 'submitted']);
  });
  it('leaves lost deals off the board unless asked for', () => {
    const leads = [l('ei jatkoon', null, 'lost'), l('uusi', 500, 'new')];
    expect(keyOf(pipelineColumns(leads), 'lost')).toBeUndefined();
    expect(pipelineColumns(leads).some(c => c.key === 'ei jatkoon')).toBe(false);
    expect(keyOf(pipelineColumns(leads, [], [], true), 'lost')).toBe('ei jatkoon');
    expect(keyOf(pipelineColumns(leads), 'new')).toBe('uusi');
  });
  it('sums deal values per column, missing values as zero', () => {
    const cols = pipelineColumns([l('yhteydessä', 1200), l('yhteydessä', null), l('yhteydessä', 300)]);
    expect(cols.find(c => c.key === 'yhteydessä')?.total).toBe(1500);
  });
  it('moves a new lead with an accepted offer to the offer column without closing it', () => {
    const cols = pipelineColumns([l('uusi', null, 'a')], [{ lead_id: 'a', status: 'accepted' }]);
    expect(cols.find(c => c.key === 'kartoitus tehty')?.count).toBe(1);
    expect(cols.find(c => c.key === 'voitettu')?.count).toBe(0);
  });
  it('ignores rejected offers', () => {
    const cols = pipelineColumns([l('uusi', null, 'a')], [{ lead_id: 'a', status: 'rejected' }]);
    expect(cols.find(c => c.key === 'uusi')?.count).toBe(1);
  });
  it('lists closed deals newest first', () => {
    const cols = pipelineColumns([{ ...l('koulutukseen', 1, 'old'), sale_closed_at: '2026-11-01T10:00:00Z' }, { ...l('koulutukseen', 1, 'new'), sale_closed_at: '2026-12-08T10:00:00Z' }] as Lead[]);
    expect(cols.find(c => c.key === 'voitettu')?.items.map(x => x.id)).toEqual(['new', 'old']);
  });
});
