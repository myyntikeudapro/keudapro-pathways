import { describe, expect, it } from 'vitest';
import { roleChangeCall, resourceGap, resourceScope, splitTeam, trainerAddChoices, type TeamRow } from './trainingTeam';
import { handoffSteps } from './handoffSteps';
import { companyErrorText } from './companyTrainingWorkflow';

const row = (p: Partial<TeamRow>): TeamRow => ({ id: 'r', case_lead_id: 'c', kind: 'kouluttaja', trainer_ref: null, label: 'x', all_sessions: true, session_note: null, note: null, ...p });

describe('training team', () => {
  it('a training has one responsible trainer and any number of other trainers, each only once', () => {
    const options = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(trainerAddChoices(options, 'a', [row({ trainer_ref: 'b' })])).toEqual([{ id: 'c' }]);
    expect(trainerAddChoices(options, null, [])).toHaveLength(3);
  });
  it('a listed trainer can be made the responsible trainer or an assistant; an unchanged role does nothing', () => {
    const r = row({ id: '1', trainer_ref: 'a', kind: 'kouluttaja' });
    expect(roleChangeCall(r, 'vastuukouluttaja')).toEqual({ name: 'company_trainer_promote', args: { p_resource: '1' } });
    expect(roleChangeCall(r, 'apukouluttaja')).toEqual({ name: 'company_trainer_set_role', args: { p_resource: '1', p_role: 'apukouluttaja' } });
    expect(roleChangeCall(r, 'kouluttaja')).toBeNull();
    expect(roleChangeCall(r, 'tila')).toBeNull();
  });
  it('trainers and extra resources are separate lists', () => {
    const t = splitTeam([row({ id: '1', trainer_ref: 'a', kind: 'apukouluttaja' }), row({ id: '2', kind: 'tila' })]);
    expect(t.trainers.map(r => r.id)).toEqual(['1']);
    expect(t.resources.map(r => r.id)).toEqual(['2']);
  });
  it('an extra resource needs a type and a description, and its training occasions when not all', () => {
    const ok = { kind: 'tila', label: 'Luokka B12', all: true, sessions: '', note: '' };
    expect(resourceGap(ok)).toBeNull();
    expect(resourceGap({ ...ok, label: '  ' })).toBeTruthy();
    expect(resourceGap({ ...ok, kind: 'kouluttaja' })).toBeTruthy();
    expect(resourceGap({ ...ok, all: false })).toBeTruthy();
    expect(resourceGap({ ...ok, all: false, sessions: '19.5. ja 10.6.' })).toBeNull();
    expect(resourceScope(row({ all_sessions: false, session_note: '19.5.' }))).toBe('19.5.');
  });
  it('other trainers never change the trainer step: only the responsible trainer completes it', () => {
    const open = handoffSteps({ state: 'accepted', trainerId: null, missing: [], notifyTask: null });
    const done = handoffSteps({ state: 'accepted', trainerId: 't', missing: [], notifyTask: null });
    expect(open.steps.find(s => s.key === 'trainer')?.done).toBe(false);
    expect(done.steps.find(s => s.key === 'trainer')?.done).toBe(true);
  });
  it('server refusals are explained in plain language', () => {
    for (const code of ['COMPANY_TRAINER_DUPLICATE', 'COMPANY_TEAM_OWNER_REQUIRED', 'COMPANY_RESOURCE_NOT_FOUND']) expect(companyErrorText(new Error(code))).not.toContain('eikä mitään vahvistettu');
  });
});
