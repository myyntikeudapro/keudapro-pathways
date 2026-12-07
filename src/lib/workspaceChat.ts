/** Työtilan yhteisen keskustelun näyttösäännöt: lukemattomat ja päiväotsikot. */
export type ChatMessage = { id: string; author_id: string; body: string; created_at: string };

export const CHAT_MAX_LENGTH = 2000;

/** Lukemattomia ovat vain muiden kirjoittamat viestit, jotka ovat lukumerkkiä uudempia. */
export function unreadCount(messages: ChatMessage[], readAt: string | null | undefined, me: string | undefined): number {
  const mark = readAt ? Date.parse(readAt) : -Infinity;
  return messages.filter(m => m.author_id !== me && Date.parse(m.created_at) > mark).length;
}

const dayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki' });
const dayText = new Intl.DateTimeFormat('fi-FI', { timeZone: 'Europe/Helsinki', weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' });
const timeText = new Intl.DateTimeFormat('fi-FI', { timeZone: 'Europe/Helsinki', hour: '2-digit', minute: '2-digit' });

export function chatTime(iso: string): string { return timeText.format(new Date(iso)); }

/** Ryhmittelee viestit Helsingin kalenteripäivän mukaan vanhimmasta uusimpaan. */
export function groupByDay(messages: ChatMessage[], now = new Date()): { key: string; label: string; items: ChatMessage[] }[] {
  const today = dayKey.format(now);
  const groups: { key: string; label: string; items: ChatMessage[] }[] = [];
  for (const m of [...messages].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))) {
    const key = dayKey.format(new Date(m.created_at));
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(m);
    else groups.push({ key, label: key === today ? 'Tänään' : dayText.format(new Date(m.created_at)), items: [m] });
  }
  return groups;
}
