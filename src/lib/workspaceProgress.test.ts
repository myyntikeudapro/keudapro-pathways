import { describe, expect, it } from 'vitest';
import { caseNextStep, productionNextStep, type CaseStepInput } from './workspaceNextStep';
import type { BoardRow } from './productionBoard';

const ordered: CaseStepInput = { leadId: 'l', company: true, offers: [{ id: 'o', status: 'accepted' }], orders: [{ id: 'order', offerId: 'o' }] };
const programmed: CaseStepInput = { ...ordered, programme: { id: 'p', approved: true, missing: ['capacity_unapproved'] } };
describe('progress follows the existing next-task resolver', () => {
  it('does not claim a selected process when customer selection is required', () => {
    const step = caseNextStep({ ...ordered, orders: [], customer: { organization: false, contact: false } });
    expect(step.progress).toBeUndefined();
    expect(step.action?.href).toContain('korjaa=customer-link');
  });
  it('accepted offer waits at order confirmation, not production', () => {
    const p = caseNextStep({ ...ordered, orders: [] }).progress;
    expect(p?.current).toBe(1); expect(p?.steps.map(s => s.done)).toEqual([true, false, false, false, false]);
  });
  it('after programme approval the next sales step is the handoff, not capacity', () => {
    const step = caseNextStep(programmed);
    expect(step.progress?.current).toBe(3); expect(step.progress?.steps.map(s => s.label)).toEqual(['Tarjous', 'Tilaus', 'Ohjelma', 'Luovutus', 'Vastaanotto']);
    expect(step.action?.href).toContain('tehtava=handoff');
  });
  it('returned handoff highlights correction without claiming reception', () => {
    const step = caseNextStep({ ...programmed, handoff: { id: 'h', state: 'returned' } });
    expect(step.progress?.current).toBe(2); expect(step.progress?.steps[4].done).toBe(false);
    expect(step.action?.href).toContain('tehtava=programme');
  });
  it('submitted handoff highlights reception, not completed reception', () => {
    const step = caseNextStep({ ...programmed, handoff: { id: 'h', state: 'submitted' } });
    expect(step.progress?.current).toBe(4); expect(step.progress?.steps[4].done).toBe(false);
  });
  it('received training finishes the sales chain but only opens preparation', () => {
    const step = caseNextStep({ ...programmed, programme: { id: 'p', approved: true, missing: [] }, handoff: { id: 'h', state: 'accepted' }, delivery: { id: 'd' } });
    expect(step.progress?.current).toBe(-1); expect(step.progress?.steps.every(s => s.done)).toBe(true);
    expect(step.action?.href).toContain('valilehti=aikataulu');
  });
  it('ambiguous offers and personal cases do not get a company milestone chain', () => {
    expect(caseNextStep({ ...ordered, offers: [...ordered.offers, { id: 'other', status: 'accepted' }] }).progress).toBeUndefined();
    expect(caseNextStep({ ...ordered, personal: true }).progress).toBeUndefined();
  });
  it('production in progress is not marked delivered or billed', () => {
    const row = { id: 'd', stage: 'kaynnissa', ownerId: 'p', reason: '', tab: 'toteumat' } as BoardRow;
    const step = productionNextStep(row);
    expect(step.progress?.current).toBe(2); expect(step.progress?.steps.map(s => s.done)).toEqual([true, true, false, false]);
    expect(step.progress?.steps.map(s => s.key)).toEqual(['schedule', 'prepare', 'delivery', 'actuals']);
  });
  it('cancelled training is not displayed as a completed production chain', () => {
    expect(productionNextStep({ id: 'd', stage: 'peruttu', reason: '' } as BoardRow).progress).toBeUndefined();
  });
});