import { describe, expect, it } from 'vitest';
import { prepTasks } from './prepTasks';
import { readiness, startGaps, EMPTY_PRODUCTION, type Task } from './productionCenter';
import { boardRow } from './productionBoard';

const now = new Date('2027-01-10T10:00:00Z');
const task = (id: string, o: Partial<Task> = {}): Task => ({ id, delivery_id: 'd1', code: id, title: id, scope: 'specific', owner_role: 'production', owner_id: 'u1', due_at: null, blocks_start: false, completed_at: null, ...o });

describe('prepTasks', () => {
  it('puts open tasks that block the start first, by due date, and keeps done tasks apart', () => {
    const p = prepTasks([
      task('kutsu', { due_at: '2027-01-05T10:00:00Z' }),
      task('paikka', { blocks_start: true, due_at: '2027-01-21T10:00:00Z' }),
      task('sisalto', { blocks_start: true, due_at: '2027-01-14T10:00:00Z' }),
      task('viesti', { blocks_start: true, completed_at: '2027-01-02T10:00:00Z' }),
    ], now);
    expect(p.blocking.map(t => t.id)).toEqual(['sisalto', 'paikka']);
    expect(p.other.map(t => t.id)).toEqual(['kutsu']);
    expect(p.done.map(t => t.id)).toEqual(['viesti']);
    expect(p.next?.id).toBe('sisalto');
    expect([p.blockingDone, p.blockingTotal]).toEqual([1, 3]);
  });
  it('marks only open tasks past their due date as late', () => {
    const p = prepTasks([task('a', { due_at: '2027-01-05T10:00:00Z' }), task('b', { due_at: '2027-01-05T10:00:00Z', completed_at: '2027-01-06T10:00:00Z' }), task('c')], now);
    expect([...p.late]).toEqual(['a']);
  });
  it('continues with the other tasks once nothing blocks the start', () => {
    expect(prepTasks([task('a'), task('b', { blocks_start: true, completed_at: '2027-01-02T10:00:00Z' })], now).next?.id).toBe('a');
    expect(prepTasks([], now).next).toBeNull();
  });
});

describe('startGaps', () => {
  const base = { ...EMPTY_PRODUCTION, deliveries: [{ id: 'd1', order_id: 'o1', template_key: 'A', title: 'T', production_status: 'suunnittelu', production_owner_id: 'u1', sales_owner_id: 'u2', created_at: '2026-12-01T10:00:00Z' }],
    sessions: [{ id: 's1', delivery_id: 'd1', seq: 1, title: 'S', starts_at: '2027-01-28T11:00:00Z', ends_at: '2027-01-28T13:00:00Z' }] };
  it('names where each open start condition is fixed and matches the readiness list', () => {
    const d = { ...base, tasks: [task('t1', { title: 'Vahvista kouluttaja ja ilmoita asiakkaalle', blocks_start: true })], blockers: [{ id: 'b1', delivery_id: 'd1', description: 'x', owner_id: 'u1', resolved_at: null }] };
    const gaps = startGaps(d, 'd1');
    expect(gaps.map(g => g.kind)).toEqual(['trainer', 'task', 'blocker']);
    expect(gaps[1].taskId).toBe('t1');
    expect(readiness(d, 'd1').missing).toEqual(gaps.map(g => g.label));
  });
  it('sends a task about the trainer to the task list, not to the schedule', () => {
    const d = { ...base, bookings: [{ id: 'k1', session_id: 's1', trainer_id: 'tr', status: 'varattu' }], tasks: [task('t1', { title: 'Vahvista kouluttaja ja ilmoita asiakkaalle', blocks_start: true })] };
    expect(boardRow(d, 'd1', now).tab).toBe('tehtavat');
    expect(boardRow({ ...d, bookings: [] }, 'd1', now).tab).toBe('aikataulu');
  });
});
