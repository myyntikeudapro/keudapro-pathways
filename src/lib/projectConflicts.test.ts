// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { projectConflictCandidates } from './projectConflicts';
const leads = [
  { id: 'a', organization_id: null, project_number: 2000 },
  { id: 'b', organization_id: 'test-org', project_number: 2003 },
  { id: 'c', organization_id: 'test-other', project_number: 2006 },
];
describe('Possible Severa and workspace duplicates', () => {
  it('keeps the three unresolved mapped pairs visible, including the unlinked customer', () => {
    for (const [no, id] of [['1539', 'a'], ['1537', 'b'], ['1497', 'c']])
      expect(projectConflictCandidates({ source_project_no: no, organization_id: null }, leads).map(l => l.id)).toEqual([id]);
  });
  it('flags a shared customer as a candidate only', () => {
    expect(projectConflictCandidates({ source_project_no: 'test-1', organization_id: 'test-org' }, leads).map(l => l.id)).toEqual(['b']);
  });
  it('never matches missing customer ids or another customer', () => {
    expect(projectConflictCandidates({ source_project_no: 'test-1', organization_id: null }, leads)).toEqual([]);
    expect(projectConflictCandidates({ source_project_no: 'test-1', organization_id: 'unrelated' }, leads)).toEqual([]);
  });
  it('does not flag an explicitly linked project or personal cases', () => {
    expect(projectConflictCandidates({ source_project_no: '1539', organization_id: null, lead_id: 'a' }, leads)).toEqual([]);
    expect(projectConflictCandidates({ source_project_no: '1539', organization_id: null }, [{ ...leads[0], mt_personal: true }])).toEqual([]);
  });
});