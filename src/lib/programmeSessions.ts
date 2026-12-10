import { helsinkiIso } from './helsinkiTime';
import type { StepGap } from './stepChecks';

// One row per session of a company training. Day and clock times are Helsinki wall time; a row without a day and
// both times is still to be agreed ("Ajankohta sovitaan"). Display and proposal rules only – the server validates.
export type SessionRow = { id: string; date: string | null; start: string | null; end: string | null; title: string; location: string; note: string };
export const MAX_SESSIONS = 60;

export const sessionScheduled = (r: SessionRow) => !!r.date && !!r.start && !!r.end;
export const openSessions = (rows: SessionRow[]) => rows.filter(r => !sessionScheduled(r)).length;

const nextId = (used: Set<string>) => { let n = used.size + 1; while (used.has(`s${n}`)) n++; used.add(`s${n}`); return `s${n}`; };
const row = (used: Set<string>, patch: Partial<SessionRow> = {}): SessionRow => ({ id: nextId(used), date: null, start: null, end: null, title: '', location: '', note: '', ...patch });
export const addSession = (rows: SessionRow[], patch: Partial<SessionRow> = {}) => [...rows, row(new Set(rows.map(r => r.id)), patch)];

/** Reads a stored list; anything that is not a list of rows gives null (a programme saved before session lists). */
export function readSessions(value: unknown): SessionRow[] | null {
  if (!Array.isArray(value)) return null;
  const text = (v: unknown) => typeof v === 'string' ? v : '';
  return value.filter(v => v && typeof v === 'object').map((v: any) => ({ id: text(v.id), date: text(v.date) || null, start: text(v.start) || null, end: text(v.end) || null, title: text(v.title), location: text(v.location), note: text(v.note) }));
}
export const storeSessions = (rows: SessionRow[]) => rows.map(r => ({ id: r.id, date: r.date || null, start: r.start || null, end: r.end || null, title: r.title.trim(), location: r.location.trim(), note: r.note.trim() }));

const line = (content: string | null | undefined, label: string) => (content ?? '').split('\n').find(l => l.trim().toLowerCase().startsWith(`${label.toLowerCase()}:`))?.split(':').slice(1).join(':').trim() ?? '';
const pad = (v: string | number) => String(v).padStart(2, '0');
const validDate = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };

/**
 * Session rows the customer was already told in the offer ("Päivät ja kellonajat": "19.5.2026 ryhmä 1 klo 8-11 ja ryhmä 2
 * klo 12-15; 10.6.2026 …"). Without exact days the offered number of sessions gives that many open rows carrying the wish.
 */
/** The whole days of a programme or order window (inclusive); nothing for a missing, reversed or overlong window. */
function windowDays(w?: { start?: string | null; end?: string | null } | null): string[] {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!w?.start || !w.end || !iso.test(w.start) || !iso.test(w.end) || w.end < w.start) return [];
  const days: string[] = [];
  for (const t = new Date(`${w.start}T12:00:00Z`); days.length <= MAX_SESSIONS; t.setUTCDate(t.getUTCDate() + 1)) {
    const d = t.toISOString().slice(0, 10); if (d > w.end) return days; days.push(d);
  }
  return [];
}

/** The day of a one-day window, so a row added later starts on it; a longer window names no single day. */
export const singleWindowDay = (start?: string | null, end?: string | null) => { const d = windowDays({ start, end }); return d.length === 1 ? d[0] : null; };

/**
 * `window` is the day or days already given earlier (the confirmed order or the saved programme): when the offer has no
 * exact schedule line, a one-day window dates every proposed row and a window with exactly one day per session dates them in order –
 * a day that was already entered is never asked again; clock times stay open.
 */
export function sessionsFromOffer(content: string | null | undefined, window?: { start?: string | null; end?: string | null } | null): { rows: SessionRow[]; dated: boolean } {
  const used = new Set<string>(); const rows: SessionRow[] = [];
  const location = line(content, 'Paikka ja tilat').slice(0, 200);
  for (const part of line(content, 'Päivät ja kellonajat').split(';')) {
    const dates = [...part.matchAll(/(?<!\d)(\d{1,2})\.(\d{1,2})\.(\d{4})(?!\d)/g)].filter(m => validDate(+m[3], +m[2], +m[1]));
    if (!dates.length) continue;
    const times = [...part.matchAll(/klo\s*(\d{1,2})(?:[.:](\d{2}))?\s*[–-]\s*(\d{1,2})(?:[.:](\d{2}))?/gi)]
      .map(m => ({ at: m.index ?? 0, len: m[0].length, start: `${pad(m[1])}:${m[2] ?? '00'}`, end: `${pad(m[3])}:${m[4] ?? '00'}` }))
      .filter(t => +t.start.slice(0, 2) <= 23 && +t.end.slice(0, 2) <= 23 && t.end > t.start);
    for (const d of dates) {
      const date = `${d[3]}-${pad(d[2])}-${pad(d[1])}`;
      if (!times.length) { rows.push(row(used, { date, location })); continue; }
      let from = dates.length === 1 ? (d.index ?? 0) + d[0].length : 0;
      for (const t of times) {
        // Words between the previous time and this one name the group ("ryhmä 1"); only used with a single day.
        const label = dates.length === 1 ? part.slice(from, t.at).replace(/\b(ja|sekä)\b/gi, ' ').replace(/[,:()]/g, ' ').replace(/\s+/g, ' ').trim() : '';
        rows.push(row(used, { date, start: t.start, end: t.end, title: label.length <= 60 ? label.replace(/^./, c => c.toUpperCase()) : '', location }));
        from = t.at + t.len;
      }
    }
    if (rows.length >= MAX_SESSIONS) break;
  }
  if (rows.length) return { rows: rows.slice(0, MAX_SESSIONS), dated: true };
  const count = /^(\d{1,2})\b/.exec(line(content, 'Toteutuksia'));
  const days = windowDays(window);
  const n = count ? Math.min(MAX_SESSIONS, Number(count[1])) : days.length === 1 ? 1 : 0;
  const wish = line(content, 'Toivottu ajankohta').slice(0, 500);
  const dayOf = (i: number) => days.length === 1 ? days[0] : days.length === n ? days[i] : null;
  for (let i = 0; i < n; i++) rows.push(row(used, { location, note: wish, date: dayOf(i) }));
  return { rows, dated: false };
}

/** The offered number of sessions as a plain count; a description is left to a person. */
export function plannedSessions(content: string | null | undefined): number | null {
  const m = /^(\d{1,2})\b/.exec(line(content, 'Toteutuksia'));
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= MAX_SESSIONS ? n : null;
}

/** A programme saved with one start and end on the same day becomes one session row. */
export function sessionFromWindow(startLocal: string, endLocal: string): SessionRow[] {
  if (!startLocal || !endLocal || startLocal.slice(0, 10) !== endLocal.slice(0, 10)) return [];
  const start = startLocal.slice(11, 16), end = endLocal.slice(11, 16);
  if (start === '00:00' && end === '23:59') return [];
  return [row(new Set(), { date: startLocal.slice(0, 10), start, end })];
}

/** A copy one week later (or an open copy), for trainings that repeat with the same times. */
export function repeatSession(rows: SessionRow[], index: number): SessionRow[] {
  const src = rows[index]; if (!src || rows.length >= MAX_SESSIONS) return rows;
  let date: string | null = null;
  if (src.date) { const t = new Date(`${src.date}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + 7); date = t.toISOString().slice(0, 10); }
  const copy: SessionRow = { ...src, id: nextId(new Set(rows.map(r => r.id))), date };
  return [...rows.slice(0, index + 1), copy, ...rows.slice(index + 1)];
}

/** Rows that cannot be saved as they are; an open row is fine, a contradictory one is not. */
export function sessionGaps(rows: SessionRow[], focusId: (index: number, field: 'date' | 'start' | 'end') => string): StepGap[] {
  const gaps: StepGap[] = [];
  if (rows.length > MAX_SESSIONS) gaps.push({ label: `Koulutuskertoja voi olla enintään ${MAX_SESSIONS}` });
  rows.forEach((r, i) => {
    const n = `Koulutuskerta ${i + 1}`;
    if (r.start && r.end && r.end <= r.start) gaps.push({ label: `${n}: päättymisajan on oltava alkamisajan jälkeen`, focus: focusId(i, 'end') });
    else if (sessionScheduled(r)) {
      try { helsinkiIso(`${r.date}T${r.start}`); helsinkiIso(`${r.date}T${r.end}`); }
      catch { gaps.push({ label: `${n}: kellonaika osuu kesä- tai talviaikaan siirtymiseen – valitse toinen aika`, focus: focusId(i, 'start') }); }
    }
  });
  return gaps;
}

/** What the production step still needs before every session is agreed. */
export function sessionScheduleGaps(rows: SessionRow[], focusId: (index: number, field: 'date' | 'start' | 'end') => string): StepGap[] {
  const gaps = sessionGaps(rows, focusId);
  if (!rows.length) gaps.push({ label: 'Vähintään yksi koulutuskerta – paina Lisää koulutuskerta' });
  rows.forEach((r, i) => {
    const field = !r.date ? 'date' : !r.start ? 'start' : !r.end ? 'end' : null;
    if (field) gaps.push({ label: `Koulutuskerta ${i + 1}: ${field === 'date' ? 'päivä' : field === 'start' ? 'alkamisaika' : 'päättymisaika'} puuttuu`, focus: focusId(i, field) });
  });
  return gaps;
}

const day = (d: string) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.${d.slice(0, 4)}`;
export const sessionLabel = (r: SessionRow) => sessionScheduled(r) ? `${day(r.date!)} klo ${r.start!.replace(':', '.')}–${r.end!.replace(':', '.')}` : r.date ? `${day(r.date)} – kellonaika sovitaan` : 'Ajankohta sovitaan';
export function sessionSummary(rows: SessionRow[]): string {
  if (!rows.length) return 'Koulutuskertoja ei ole vielä lisätty';
  const open = openSessions(rows);
  return `${rows.length} koulutuskertaa${open ? `, joista ${open} sopimatta` : ', kaikki sovittu'}`;
}
