import { describe, expect, it } from 'vitest';
import { handoffSteps, handoffStepGaps, participantGaps } from './handoffSteps';

const id = (k: string) => `f-${k}`;
const keys = (i: Parameters<typeof handoffSteps>[0]) => { const f = handoffSteps(i); return f.steps[f.current]?.key; };

describe('handoffSteps', () => {
  it('starts with receiving the handoff', () => {
    expect(keys({ state: 'submitted', trainerId: 't', missing: [] })).toBe('receive');
  });
  it('a deferred handoff without a trainer continues with naming the trainer after receipt', () => {
    expect(keys({ state: 'accepted', trainerId: null, missing: ['capacity_shape', 'capacity_unapproved'], notifyTask: { done: false } })).toBe('trainer');
  });
  it('then capacity, and capacity is never done without a trainer', () => {
    expect(keys({ state: 'accepted', trainerId: 't', missing: ['capacity_shape', 'capacity_unapproved'], notifyTask: { done: false } })).toBe('capacity');
    expect(handoffSteps({ state: 'accepted', trainerId: null, missing: [] }).steps.find(s => s.key === 'capacity')?.done).toBe(false);
  });
  it('then the customer notice, which exists only for deferred handoffs', () => {
    expect(keys({ state: 'accepted', trainerId: 't', missing: ['preparation_tasks_open'], notifyTask: { done: false } })).toBe('notify');
    expect(handoffSteps({ state: 'accepted', trainerId: 't', missing: [] }).steps.map(s => s.key)).toEqual(['receive', 'trainer', 'sessions', 'capacity', 'prepare']);
  });
  it('sessions are agreed after the trainer and before capacity', () => {
    expect(keys({ state: 'accepted', trainerId: 't', missing: ['sessions_unscheduled', 'capacity_unapproved'] })).toBe('sessions');
    expect(keys({ state: 'accepted', trainerId: 't', missing: ['capacity_unapproved'] })).toBe('capacity');
  });
  it('ends at preparation when everything is done', () => {
    expect(keys({ state: 'accepted', trainerId: 't', missing: [], notifyTask: { done: true } })).toBe('prepare');
  });
  it('names every earlier open step when a later step is tried too early', () => {
    const { steps } = handoffSteps({ state: 'submitted', trainerId: null, missing: ['capacity_unapproved'], notifyTask: { done: false } });
    expect(handoffStepGaps(steps, 'notify', id)).toEqual([
      { label: 'Vaihe 1: Vastaanota luovutus', focus: 'f-receive' },
      { label: 'Vaihe 2: Nimeä kouluttaja', focus: 'f-trainer' },
      { label: 'Vaihe 4: Aseta osallistujamäärä ja hyväksy kapasiteetti', focus: 'f-capacity' },
    ]);
    expect(handoffStepGaps(steps, 'receive', id)).toEqual([]);
  });
});

describe('participantGaps', () => {
  it('requires 1–500 participants', () => {
    expect(participantGaps(0, 'p')).toEqual([{ label: 'Osallistujamäärä – anna vähintään 1 (arvio riittää)', focus: 'p' }]);
    expect(participantGaps(501, 'p')[0].label).toContain('enintään 500');
    expect(participantGaps(20, 'p')).toEqual([]);
  });
});
