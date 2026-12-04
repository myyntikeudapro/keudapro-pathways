import { describe, expect, it } from 'vitest';
import { copySessionPlan, programmeSources, trainingNameFromOffer, validName } from './copyTools';
import { helsinkiLocal } from './helsinkiTime';

describe('copySessionPlan', () => {
  const source = [
    { title: 'Osa 2', starts_at: '2027-02-04T11:00:00Z', ends_at: '2027-02-04T13:00:00Z', location: 'Teams' },
    { title: 'Osa 1', starts_at: '2027-01-28T11:00:00Z', ends_at: '2027-01-28T13:00:00Z', location: null },
  ];
  it('keeps names, lengths and day spacing from the new first start, without the old dates', () => {
    const plan = copySessionPlan(source, '2027-05-10T09:00');
    expect(plan.map(s => [s.title, helsinkiLocal(s.starts_at), helsinkiLocal(s.ends_at), s.location])).toEqual([
      ['Osa 1', '2027-05-10T09:00', '2027-05-10T11:00', null],
      ['Osa 2', '2027-05-17T09:00', '2027-05-17T11:00', 'Teams'],
    ]);
  });
  it('keeps the clock time when the copy crosses the change to summer time', () => {
    const plan = copySessionPlan(source, '2027-03-25T13:00');
    expect(plan.map(s => helsinkiLocal(s.starts_at))).toEqual(['2027-03-25T13:00', '2027-04-01T13:00']);
  });
  it('needs a start time and copies nothing from an empty training', () => {
    expect(() => copySessionPlan(source, '')).toThrow();
    expect(copySessionPlan([], '2027-05-10T09:00')).toEqual([]);
  });
});

describe('programmeSources', () => {
  it('offers the latest revision of other cases only', () => {
    const rows = [
      { id: 'a1', case_lead_id: 'a', revision: 1, programme: { text: 'vanha' } },
      { id: 'a2', case_lead_id: 'a', revision: 2, programme: { text: 'uusi' } },
      { id: 'b1', case_lead_id: 'b', revision: 3, programme: { text: 'oma' } },
      { id: 'c1', case_lead_id: 'c', revision: 1, programme: { text: ' ' } },
    ];
    expect(programmeSources(rows, 'b').map(r => r.id)).toEqual(['a2']);
  });
});

describe('training name', () => {
  it('suggests customer and offer name without repeating the customer', () => {
    expect(trainingNameFromOffer('Attendo Oy', 'Aseptiikka hoitotyössä')).toBe('Attendo Oy · Aseptiikka hoitotyössä');
    expect(trainingNameFromOffer('Attendo Oy', 'Aseptiikka – Attendo Oy')).toBe('Aseptiikka – Attendo Oy');
    expect(trainingNameFromOffer('Attendo Oy', ' ')).toBeNull();
  });
  it('a name must have 2–200 characters', () => {
    expect(validName(' A ')).toBeNull();
    expect(validName(' Aseptiikka ')).toBe('Aseptiikka');
    expect(validName('x'.repeat(201))).toBeNull();
  });
});
