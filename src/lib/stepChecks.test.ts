import { describe, expect, it } from 'vitest';
import { attachGaps, capacityPending, deferredHandoffGaps, handoffGaps, programmeApproveGaps, programmeSaveGaps } from './stepChecks';

const labels = (g: { label: string }[]) => g.map(x => x.label);
const full = { text: 'Ohjelma', start: '2027-01-28T13:00', end: '2027-01-28T15:00', receiver: 'r', trainer: 't' };

describe('step buttons name what is missing', () => {
  it('saving the programme lists every empty field', () => {
    expect(programmeSaveGaps(full)).toEqual([]);
    expect(labels(programmeSaveGaps({ text: ' ', start: '', end: '', receiver: '', trainer: '' })))
      .toEqual(['Tuotantovastaava', 'Alkamisaika', 'Päättymisaika', 'Ohjelman sisältö']);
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
  it('the trainer may be left open when the programme is saved', () => expect(programmeSaveGaps({ ...full, trainer: '' })).toEqual([]));
  it('deferred handoff skips capacity but needs programme approval, the attached order and a written reason', () => {
    const missing = ['capacity_unapproved', 'capacity_window_identity'];
    expect(deferredHandoffGaps({ approved: true, attached: true, missing, reason: 'Kouluttaja varmistuu viikolla 2' })).toEqual([]);
    expect(labels(deferredHandoffGaps({ approved: true, attached: true, missing, reason: '  ' }))).toEqual(['Perustelu – kirjoita, miksi luovutat ennen kapasiteetin hyväksyntää']);
    expect(deferredHandoffGaps({ approved: false, attached: false, missing: ['programme_unapproved'], reason: 'x' })).toHaveLength(2);
    expect(handoffGaps({ approved: true, attached: true, missing })).not.toEqual([]);
    expect(capacityPending(missing)).toBe(true); expect(capacityPending(['preparation_tasks_open'])).toBe(false);
  });
  it('handoff needs programme approval, capacity approval and the attached order', () => {
    expect(handoffGaps({ approved: true, attached: true, missing: ['handoff_not_accepted'] })).toEqual([]);
    expect(handoffGaps({ approved: false, attached: false, missing: ['programme_unapproved', 'capacity_unapproved'] })).toHaveLength(3);
  });
});
