// Pure shaping of the model's reply. The safety rule lives here: an item whose cited source was not in the
// data sent is dropped, and a missing source never becomes a certain statement.
export type Source = { id: string; label: string; date: string | null; line: string };
export const clip = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const list = (v: unknown, max: number) => (Array.isArray(v) ? v : []).slice(0, max) as Record<string, unknown>[];
const texts = (v: unknown, max: number) => (Array.isArray(v) ? v : []).slice(0, max).map((m) => clip(m, 200)).filter(Boolean);
const resolver = (sources: Source[]) => {
  const byId = new Map(sources.map((s) => [s.id, s]));
  return (id: unknown) => { const s = byId.get(String(id ?? "").replace(/[[\]\s]/g, "")); return s ? { id: s.id, label: s.label, date: s.date } : null; };
};
type Cited = { id: string; label: string; date: string | null };
const cited = (v: unknown, src: (id: unknown) => Cited | null) => (Array.isArray(v) ? v : []).slice(0, 8).map(src).filter((s): s is Cited => !!s).filter((s, i, a) => a.findIndex((x) => x.id === s.id) === i);

export function shapeCustomer(r: Record<string, unknown>, sources: Source[]) {
  const src = resolver(sources);
  const summary = (r.summary ?? {}) as Record<string, unknown>;
  const summarySources = cited(summary.source_ids, src);
  const findings = list(r.findings, 5).map((f) => ({ text: clip(f.text, 500), source: src(f.source_id), uncertain: f.uncertain !== false })).filter((f) => f.source && f.text);
  // A follow-up topic must rest on past cooperation, so a rule finding (H…) is not an acceptable source, and it is always a possibility.
  const followup_topics = list(r.followup_topics, 3).map((f) => ({ topic: clip(f.topic, 200), reason: clip(f.reason, 400), source: src(f.source_id), uncertain: true })).filter((f) => f.source && f.topic && !f.source.id.startsWith("H"));
  const nc = (r.next_contact ?? {}) as Record<string, unknown>; const ncSource = src(nc.source_id);
  const next_contact = nc.propose === true && ncSource && clip(nc.action, 200)
    ? { action: clip(nc.action, 200), reason: clip(nc.reason, 400), message_draft: String(nc.message_draft ?? "").trim().slice(0, 1500), source: ncSource, uncertain: nc.uncertain !== false } : null;
  return { summary: { text: summarySources.length ? clip(summary.text, 1200) : "Tiivistelmälle ei löytynyt lähdettä annetuista tiedoista, joten sitä ei näytetä.", sources: summarySources, uncertain: summary.uncertain !== false || !summarySources.length }, findings, followup_topics, next_contact, missing_data: texts(r.missing_data, 5) };
}
export function shapeAnswer(r: Record<string, unknown>, sources: Source[]) {
  const used = cited(r.source_ids, resolver(sources));
  return { text: used.length ? clip(r.answer, 1500) : "Annetuista tiedoista ei löytynyt lähdettä vastaukselle, joten vastausta ei näytetä.", sources: used, uncertain: r.uncertain !== false || !used.length, missing_data: texts(r.missing_data, 5) };
}
