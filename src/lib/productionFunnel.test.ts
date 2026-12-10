import { describe, it, expect } from 'vitest';
import { boardRows } from './productionBoard';
import { EMPTY_PRODUCTION, withoutArchived, type ProductionData } from './productionCenter';
import { archiveGaps, funnelColumns, openHandoff, splitHandoffs, type HandoffSource } from './productionFunnel';

const now = new Date('2027-01-10T10:00:00Z');
const del = (id: string, extra = {}) => ({ id, order_id: `o-${id}`, template_key: 'x', title: id.toUpperCase(), production_status: 'suunnittelu', production_owner_id: 'satu', sales_owner_id: 'heikki', created_at: '2026-12-01', ...extra });
const sess = (d: string, starts: string, ends: string) => ({ id: `s-${d}`, delivery_id: d, seq: 1, title: 'S', starts_at: starts, ends_at: ends });
const held = (d: string) => ({ id: `a-${d}`, session_id: `s-${d}`, held: true });
const data = (p: Partial<ProductionData>): ProductionData => ({ ...EMPTY_PRODUCTION, ...p });
const cols = (d: ProductionData, handoffs = [] as ReturnType<typeof openHandoff>[]) => Object.fromEntries(funnelColumns(boardRows(d, now, undefined, true), handoffs.filter(Boolean) as never).map(c => [c.key, c.cards.map(x => x.title)]));
const handoff = (p: Partial<HandoffSource['row']> = {}, snap: any = { responsible_trainer_id: null, readiness: { missing: [] } }, tasks: HandoffSource['tasks'] = []): HandoffSource => ({ row: { id: 'h', order_id: 'o-luov', production_owner_id: 'satu', company_state: 'submitted', ...p }, snap, delivery: { id: 'luov', title: 'LUOV' }, tasks });

describe('production funnel', () => {
  const all = data({
    deliveries: [del('uusi'), del('tuleva'), del('kaynnissa'), del('kirjaamatta'), del('valmis'), del('peruttu', { production_status: 'peruttu' })],
    sessions: [sess('tuleva', '2027-03-01T07:00:00Z', '2027-03-01T09:00:00Z'), sess('kaynnissa', '2027-01-10T07:00:00Z', '2027-01-10T13:00:00Z'), sess('kirjaamatta', '2027-01-05T07:00:00Z', '2027-01-05T09:00:00Z'), sess('valmis', '2027-01-05T07:00:00Z', '2027-01-05T09:00:00Z')],
    actuals: [held('valmis')],
  });
  it('places each training in the column of its real stage and leaves cancelled out', () => {
    expect(cols(all)).toEqual({ luovutus: [], valmistelu: expect.arrayContaining(['UUSI', 'TULEVA']), toteutus: expect.arrayContaining(['KAYNNISSA', 'KIRJAAMATTA']), paattyneet: ['VALMIS'] });
    expect(cols(all).valmistelu).toHaveLength(2); expect(cols(all).toteutus).toHaveLength(2);
  });
  it('keeps a training in Luovutuksessa while its handoff checklist is open', () => {
    const d = data({ deliveries: [del('luov')] });
    const open = openHandoff(handoff());
    expect(open?.reason).toBe('Odottaa vastaanottoa');
    expect(cols(d, [open])).toMatchObject({ luovutus: ['LUOV'], valmistelu: [] });
  });
  it('names the next open handoff step and releases the training once only preparation is left', () => {
    expect(openHandoff(handoff({ company_state: 'accepted' }))?.action).toBe('Nimeä kouluttaja');
    expect(openHandoff(handoff({ company_state: 'accepted' }, { responsible_trainer_id: 't', readiness: { missing: [] } }, [{ code: 'kouluttaja_asiakasviesti', completed_at: null }]))?.reason).toBe('Asiakkaalle ilmoittamatta');
    const done = openHandoff(handoff({ company_state: 'accepted' }, { responsible_trainer_id: 't', readiness: { missing: [] } }));
    expect(done).toBeNull();
    expect(cols(data({ deliveries: [del('luov')] }), [done])).toMatchObject({ luovutus: [], valmistelu: ['LUOV'] });
  });
  it('ignores cancelled handoffs and shows a handoff without a training yet', () => {
    expect(openHandoff(handoff({ cancelled_at: '2027-01-01' }))).toBeNull();
    const open = openHandoff({ ...handoff(), delivery: null, snap: { programme: { customer: 'Asiakas Oy' }, responsible_trainer_id: null, readiness: { missing: [] } } });
    expect(cols(data({}), [open]).luovutus).toEqual(['Asiakas Oy']);
  });
});

describe('archiving an ended training', () => {
  const base = { deliveries: [del('valmis')], sessions: [sess('valmis', '2027-01-05T07:00:00Z', '2027-01-05T09:00:00Z')], actuals: [held('valmis')] };
  const bill = (payment_status: string) => [{ delivery_id: 'valmis', billing_ready: true, payment_status }];
  const inst = (seq: number, payment_status: 'ei_laskutettu' | 'laskutettu' | 'maksettu') => ({ id: `i${seq}`, order_id: 'o-valmis', seq, amount: 100, due_on: '2027-01-05', payment_status });
  it('is blocked while billing is open', () => {
    expect(archiveGaps(data(base), 'valmis', now)).toEqual(['Laskutus kesken – merkitse laskutetuksi ennen arkistointia']);
    expect(archiveGaps(data({ ...base, billing: bill('ei_laskutettu') }), 'valmis', now)).toHaveLength(1);
    expect(archiveGaps(data({ ...base, billing: bill('maksettu'), billingInstallments: [inst(1, 'laskutettu'), inst(2, 'ei_laskutettu')] }), 'valmis', now)).toEqual(['Laskutus kesken – 1 laskutuserä merkitsemättä laskutetuksi']);
  });
  it('is allowed once billing is marked invoiced or paid', () => {
    expect(archiveGaps(data({ ...base, billing: bill('laskutettu') }), 'valmis', now)).toEqual([]);
    expect(archiveGaps(data({ ...base, billingInstallments: [inst(1, 'laskutettu'), inst(2, 'maksettu')] }), 'valmis', now)).toEqual([]);
  });
  it('is blocked while actuals are missing', () => {
    expect(archiveGaps(data({ ...base, actuals: [], billing: bill('laskutettu') }), 'valmis', now)[0]).toMatch(/^Toteumat kesken/);
  });
  it('hides an archived training from the work views and brings it back when restored', () => {
    const archived = data({ ...base, deliveries: [del('valmis', { archived_at: '2027-01-09T10:00:00Z' }), del('uusi')], tasks: [{ id: 't', delivery_id: 'valmis', code: 'c', title: 'T', scope: 'general', owner_role: 'x', owner_id: null, due_at: null, blocks_start: false, completed_at: null }] });
    const active = withoutArchived(archived);
    expect(active.deliveries.map(d => d.id)).toEqual(['uusi']);
    expect([active.sessions, active.actuals, active.tasks].map(x => x.length)).toEqual([0, 0, 0]);
    expect(cols(active).paattyneet).toEqual([]);
    const restored = withoutArchived({ ...archived, deliveries: archived.deliveries.map(d => ({ ...d, archived_at: null })) });
    expect(cols(restored).paattyneet).toEqual(['VALMIS']);
  });
});

describe('Luovutukset list', () => {
  it('lists a handoff only while its checklist is open; finished and cancelled ones move to the done list', () => {
    const waiting = handoff({ id: 'a' });
    const finished = handoff({ id: 'b', company_state: 'accepted' }, { responsible_trainer_id: 't', readiness: { missing: [] } });
    const cancelled = handoff({ id: 'c', cancelled_at: '2027-01-01' });
    const returned = handoff({ id: 'd', company_state: 'returned' });
    const out = splitHandoffs([waiting, finished, cancelled, returned]);
    expect(out.open.map(i => i.row.id)).toEqual(['a', 'd']);
    expect(out.done.map(i => i.row.id)).toEqual(['b', 'c']);
  });
});
