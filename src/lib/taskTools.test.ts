import { describe, expect, it } from 'vitest';
import { dueDay, dueIso, salesTaskGate, skipReasonError, taskFormErrors, taskTools } from './taskTools';

const template = { manual: false, completed_at: null, code: 'yk_paikka' };
const own = { manual: true, completed_at: null, code: 'oma_1' };

describe('taskTools', () => {
  it('lets a self-added open task be renamed and removed, but not skipped', () => {
    const t = taskTools(own);
    expect(t.edit).toBeNull(); expect(t.rename).toBeNull(); expect(t.remove).toBeNull(); expect(t.skip).toBeTruthy();
  });
  it('never removes or renames a template task; it can be marked not needed instead', () => {
    const t = taskTools(template);
    expect(t.remove).toBeTruthy(); expect(t.rename).toBeTruthy(); expect(t.edit).toBeNull(); expect(t.skip).toBeNull();
  });
  it('never lets the customer notice be skipped', () => {
    expect(taskTools({ ...template, code: 'kouluttaja_asiakasviesti' }).skip).toBeTruthy();
  });
  it('blocks every change on a done task and on an archived training', () => {
    const done = taskTools({ ...own, completed_at: '2026-12-01T10:00:00Z' });
    expect(done.edit).toBeTruthy(); expect(done.remove).toBeTruthy();
    const arch = taskTools(own, true);
    expect([arch.edit, arch.rename, arch.remove, arch.skip].every(Boolean)).toBe(true);
  });
});

describe('task form', () => {
  const ok = { deliveryId: 'd', title: 'Tilaa kahvit', ownerId: '', due: '', blocksStart: false };
  it('requires a training and a 2–200 character name', () => {
    expect(taskFormErrors(ok)).toEqual([]);
    expect(taskFormErrors({ ...ok, deliveryId: '' })).toHaveLength(1);
    expect(taskFormErrors({ ...ok, title: ' a ' })).toHaveLength(1);
    expect(taskFormErrors({ ...ok, title: 'a'.repeat(201) })).toHaveLength(1);
  });
  it('requires a written reason of at least 10 characters to skip', () => {
    expect(skipReasonError('ei')).toBeTruthy();
    expect(skipReasonError('Asiakas hoitaa tilan itse')).toBeNull();
  });
  it('stores the due date as a Helsinki calendar day', () => {
    expect(dueIso('')).toBeNull();
    expect(dueDay(dueIso('2027-01-28'))).toBe('2027-01-28');
    expect(dueDay(dueIso('2027-07-01'))).toBe('2027-07-01');
  });
});

describe('sales task', () => {
  it('can be edited or deleted only while open', () => {
    expect(salesTaskGate({ completed_at: null })).toBeNull();
    expect(salesTaskGate({ completed_at: '2026-12-01T10:00:00Z' })).toBeTruthy();
  });
});
