import { describe, expect, it } from 'vitest';
import { attachGaps, handoffGaps, programmeApproveGaps, programmeSaveGaps } from './stepChecks';

const labels = (g: { label: string }[]) => g.map(x => x.label);
const full = { text: 'Ohjelma', start: '2027-01-28T13:00', end: '2027-01-28T15:00', receiver: 'r', trainer: 't' };

describe('step buttons name what is missing', () => {
  it('saving the programme lists every empty field', () => {
    expect(programmeSaveGaps(full)).toEqual([]);
    expect(labels(programmeSaveGaps({ text: ' ', start: '', end: '', receiver: '', trainer: '' })))
      .toEqual(['Vastuukouluttaja', 'Tuotantovastaava', 'Alkamisaika', 'Päättymisaika', 'Ohjelman sisältö']);
    expect(labels(programmeSaveGaps({ ...full, end: full.start }))).toEqual(['Päättymisajan on oltava alkamisajan jälkeen']);
  });
  it('approving needs a review note, saved changes and no programme defects', () => {
    expect(programmeApproveGaps({ note: 'Tarkistettu', unsaved: false, missing: ['programme_unapproved', 'capacity_unapproved'] })).toEqual([]);
    const gaps = labels(programmeApproveGaps({ note: '', unsaved: true, missing: ['old_year'] }));
    expect(gaps).toHaveLength(3);
    expect(gaps[1]).toBe('Ohjelman tekstissä on eri vuoden päivämäärä kuin koulutuksen alkamisvuosi');
    expect(gaps[2]).toContain('Tarkistusmerkintä');
  });
  it('attaching needs a confirmed order and a template', () => {
    expect(attachGaps({ orderCount: 1, order: 'o', template: 't' })).toEqual([]);
    expect(labels(attachGaps({ orderCount: 1, order: '', template: '' }))).toEqual(['Vahvistettu tilaus', 'Toteutuspohja']);
    expect(attachGaps({ orderCount: 0, order: '', template: 't' })).toHaveLength(1);
  });
  it('handoff needs programme approval, capacity approval and the attached order', () => {
    expect(handoffGaps({ approved: true, attached: true, missing: ['handoff_not_accepted'] })).toEqual([]);
    expect(handoffGaps({ approved: false, attached: false, missing: ['programme_unapproved', 'capacity_unapproved'] })).toHaveLength(3);
  });
});
