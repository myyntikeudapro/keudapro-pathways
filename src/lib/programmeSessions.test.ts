import { describe, expect, it } from 'vitest';
import { addSession, openSessions, plannedSessions, readSessions, repeatSession, sessionFromWindow, sessionGaps, sessionScheduleGaps, sessionsFromOffer, sessionSummary } from './programmeSessions';

const focus = (i: number, f: string) => `x-${i}-${f}`;
describe('session rows of a company training', () => {
  it('reads every day and group time the customer was told in the offer', () => {
    const c = 'Toteutuksia: 4\nPäivät ja kellonajat: Jes, lukitaan nämä; 19.5.2026 ryhmä 1 klo 8-11 ja ryhmä 2 klo 12-15; 10.6.2026 ryhmä 1 klo 8-11 ja ryhmä 2 klo 12-15; -Sanna\nPaikka ja tilat: Asiakkaan tilat Järvenpäässä';
    const { rows, dated } = sessionsFromOffer(c);
    expect(dated).toBe(true);
    expect(rows.map(r => [r.date, r.start, r.end, r.title])).toEqual([
      ['2026-05-19', '08:00', '11:00', 'Ryhmä 1'], ['2026-05-19', '12:00', '15:00', 'Ryhmä 2'],
      ['2026-06-10', '08:00', '11:00', 'Ryhmä 1'], ['2026-06-10', '12:00', '15:00', 'Ryhmä 2']]);
    expect(rows[0].location).toBe('Asiakkaan tilat Järvenpäässä');
    expect(new Set(rows.map(r => r.id)).size).toBe(4);
  });
  it('gives the offered number of open rows when no exact day is known', () => {
    const { rows, dated } = sessionsFromOffer('Toteutuksia: 12\nToivottu ajankohta: Startti keväällä, jatko syksyllä');
    expect(dated).toBe(false);
    expect(rows).toHaveLength(12);
    expect(openSessions(rows)).toBe(12);
    expect(rows[0].note).toBe('Startti keväällä, jatko syksyllä');
    expect(plannedSessions('Toteutuksia: 12')).toBe(12);
    expect(plannedSessions('Toteutuksia: useita')).toBeNull();
    expect(sessionsFromOffer('Palvelu: x').rows).toEqual([]);
  });
  it('keeps a day without times open and ignores impossible dates', () => {
    const { rows } = sessionsFromOffer('Päivät ja kellonajat: 12.1.2027; 31.2.2027 klo 9-11');
    expect(rows.map(r => [r.date, r.start])).toEqual([['2027-01-12', null]]);
  });
  it('an open row may be saved, a contradictory one may not, and starting needs every row agreed', () => {
    const rows = addSession(addSession([], { date: '2026-05-19', start: '08:00', end: '11:00' }), {});
    expect(sessionGaps(rows, focus)).toEqual([]);
    expect(sessionScheduleGaps(rows, focus)).toEqual([{ label: 'Koulutuskerta 2: päivä puuttuu', focus: 'x-1-date' }]);
    expect(sessionGaps(addSession([], { date: '2026-05-19', start: '12:00', end: '11:00' }), focus)[0].label).toContain('päättymisajan');
    expect(sessionGaps(addSession([], { date: '2026-03-29', start: '03:30', end: '05:00' }), focus)[0].label).toContain('kesä- tai talviaikaan');
    expect(sessionScheduleGaps([], focus)[0].label).toContain('Vähintään yksi');
    expect(sessionSummary(rows)).toBe('2 koulutuskertaa, joista 1 sopimatta');
  });
  it('repeats a row one week later with a new id and turns a one-day programme into one row', () => {
    const rows = repeatSession(addSession([], { date: '2026-12-29', start: '09:00', end: '12:00', title: 'Ryhmä 1' }), 0);
    expect(rows.map(r => [r.id, r.date, r.start, r.title])).toEqual([['s1', '2026-12-29', '09:00', 'Ryhmä 1'], ['s2', '2027-01-05', '09:00', 'Ryhmä 1']]);
    expect(sessionFromWindow('2027-01-28T13:00', '2027-01-28T15:00').map(r => [r.date, r.start, r.end])).toEqual([['2027-01-28', '13:00', '15:00']]);
    expect(sessionFromWindow('2026-05-19T00:00', '2026-09-16T23:59')).toEqual([]);
    expect(readSessions(undefined)).toBeNull();
    expect(readSessions([{ id: 's1', date: null, start: null, end: null }])).toEqual([{ id: 's1', date: null, start: null, end: null, title: '', location: '', note: '' }]);
  });
});
