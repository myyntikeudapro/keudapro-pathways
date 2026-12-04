// Copying in the workspace always produces something a person still has to review:
// a draft offer, form text, or sessions on a date the user picked. Nothing approved travels with a copy.
import { helsinkiIso, helsinkiLocal } from './helsinkiTime';

type SourceSession = { title: string; starts_at: string; ends_at: string; location?: string | null; delivery_mode?: string | null };
export type SessionCopy = { title: string; starts_at: string; ends_at: string; location: string | null; delivery_mode?: string };

const wall = (local: string) => Date.parse(`${local}:00Z`);
const toLocal = (ms: number) => new Date(ms).toISOString().slice(0, 16);

/** Session names, lengths and day spacing of an earlier training, moved to a new first start (Helsinki wall time). */
export function copySessionPlan(source: SourceSession[], firstStartLocal: string): SessionCopy[] {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(firstStartLocal)) throw new Error('Anna ensimmäisen session alkamisaika.');
  const sorted = [...source].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  if (!sorted.length) return [];
  const base = wall(helsinkiLocal(sorted[0].starts_at)); const target = wall(firstStartLocal);
  return sorted.map(s => {
    const start = target + wall(helsinkiLocal(s.starts_at)) - base;
    const end = target + wall(helsinkiLocal(s.ends_at)) - base;
    return { title: s.title, starts_at: helsinkiIso(toLocal(start)), ends_at: helsinkiIso(toLocal(end)), location: s.location ?? null, ...(s.delivery_mode ? { delivery_mode: s.delivery_mode } : {}) };
  });
}

type ProgrammeRow = { id: string; case_lead_id: string; revision: number; programme: { text?: string; customer?: string; startsAt?: string } | null; promises?: string | null };
/** Latest programme revision of every other case, newest training first. */
export function programmeSources<T extends ProgrammeRow>(rows: T[], currentCase: string): T[] {
  const latest = new Map<string, T>();
  for (const r of rows) { if (r.case_lead_id === currentCase || !r.programme?.text?.trim()) continue; const cur = latest.get(r.case_lead_id); if (!cur || r.revision > cur.revision) latest.set(r.case_lead_id, r); }
  return [...latest.values()].sort((a, b) => (b.programme?.startsAt ?? '').localeCompare(a.programme?.startsAt ?? ''));
}

/** Training name suggested from the customer and the offer; the user decides whether to use it. */
export const trainingNameFromOffer = (customer?: string | null, offerTitle?: string | null) => {
  const t = offerTitle?.trim(); if (!t) return null;
  const c = customer?.trim(); return c && !t.toLowerCase().includes(c.toLowerCase()) ? `${c} · ${t}` : t;
};
export const validName = (name: string) => { const n = name.trim(); return n.length >= 2 && n.length <= 200 ? n : null; };
