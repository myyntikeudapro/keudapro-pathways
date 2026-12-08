import { describe, expect, it } from 'vitest';
import { approvalNoteProposal, programmeProposal } from './programmeDefaults';

const order = { content: ' Palvelu: SF6\nKesto: 1 päivä ', starts_on: '2026-11-28', ends_on: '2026-11-28' };
describe('programme defaults from the confirmed order', () => {
  it('proposes the approved content and the order dates', () => {
    expect(programmeProposal(order)).toEqual({ text: 'Palvelu: SF6\nKesto: 1 päivä', start: '2026-11-28T09:00', end: '2026-11-28T16:00', fromOrder: { text: true, dates: true } });
  });
  it('proposes nothing without an order or with broken dates', () => {
    expect(programmeProposal(null)).toMatchObject({ text: '', start: '', end: '' });
    expect(programmeProposal({ ...order, ends_on: '2026-11-01' })).toMatchObject({ start: '', end: '', fromOrder: { dates: false } });
  });
  it('offers a check note only while the programme equals the approved order', () => {
    const p = programmeProposal(order);
    expect(approvalNoteProposal(order, { text: p.text, start: '2026-11-28T08:30', end: '2026-11-28T12:00' })).not.toBe('');
    expect(approvalNoteProposal(order, { text: p.text + '\nLisäys', start: p.start, end: p.end })).toBe('');
    expect(approvalNoteProposal(order, { text: p.text, start: '2026-12-05T09:00', end: '2026-12-05T16:00' })).toBe('');
  });
});
