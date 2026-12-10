import { describe, expect, it } from 'vitest';
import { canEditProject, editAccess } from './responsibility';

describe('project responsibility', () => {
  it('lets the responsible person edit without a question', () => {
    expect(editAccess('satu', 'satu', false)).toBe('owner');
    expect(canEditProject('owner')).toBe(true);
  });
  it('asks anyone else before they can change the project', () => {
    expect(editAccess('satu', 'heikki', false)).toBe('ask');
    expect(canEditProject('ask')).toBe(false);
  });
  it('lets another person edit while the responsibility stays with the current owner', () => {
    expect(editAccess('satu', 'heikki', true)).toBe('acting');
    expect(canEditProject('acting')).toBe(true);
  });
  it('asks also when nobody is responsible yet or the user is unknown', () => {
    expect(editAccess('satu', null, false)).toBe('ask');
    expect(editAccess(undefined, undefined, true)).toBe('ask');
  });
});
