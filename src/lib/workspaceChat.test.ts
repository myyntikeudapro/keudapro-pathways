import { describe, expect, it } from 'vitest';
import { groupByDay, unreadCount, type ChatMessage } from './workspaceChat';

const msg = (id: string, author_id: string, created_at: string): ChatMessage => ({ id, author_id, body: id, created_at });
const list = [msg('a', 'satu', '2026-12-06T10:00:00Z'), msg('b', 'heikki', '2026-12-07T07:00:00Z'), msg('c', 'satu', '2026-12-07T08:00:00Z')];

describe('workspace chat', () => {
  it('counts only other people\'s messages newer than the read mark', () => {
    expect(unreadCount(list, '2026-12-06T12:00:00Z', 'heikki')).toBe(1);
    expect(unreadCount(list, null, 'heikki')).toBe(2);
    expect(unreadCount(list, '2026-12-07T08:00:00Z', 'heikki')).toBe(0);
  });
  it('groups by Helsinki calendar day, oldest first', () => {
    const groups = groupByDay([msg('late', 'satu', '2026-12-06T22:30:00Z'), ...list], new Date('2026-12-07T09:00:00Z'));
    expect(groups.map(g => g.items.map(m => m.id))).toEqual([['a'], ['late', 'b', 'c']]);
    expect(groups[1].label).toBe('Tänään');
  });
});
