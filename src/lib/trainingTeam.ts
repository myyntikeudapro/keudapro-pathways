/** Trainers beside the responsible one and free-form extra resources of one training (prod_training_resources). The server functions stay the authority. */
export type TeamRow = { id: string; case_lead_id: string; kind: string; trainer_ref: string | null; label: string; all_sessions: boolean; session_note: string | null; note: string | null };

export const TRAINER_ROLES: [string, string][] = [['kouluttaja', 'Kouluttaja'], ['apukouluttaja', 'Apukouluttaja']];
export const RESOURCE_KINDS: [string, string][] = [['tyopaikkaohjaaja', 'Työpaikkaohjaaja'], ['tila', 'Tila'], ['laite', 'Kone tai laite'], ['muu', 'Muu']];
export const kindLabel = (kind: string) => [...TRAINER_ROLES, ...RESOURCE_KINDS].find(k => k[0] === kind)?.[1] ?? kind;

/** One table, two lists: people who train, and everything else the training needs. */
export function splitTeam(rows: TeamRow[]) {
  return { trainers: rows.filter(r => r.trainer_ref), resources: rows.filter(r => !r.trainer_ref) };
}

/** A person is on a training once: neither the responsible trainer nor anyone already listed is offered again. */
export function trainerAddChoices<T extends { id: string }>(options: T[], responsibleId: string | null | undefined, rows: TeamRow[]): T[] {
  const taken = new Set([responsibleId, ...rows.map(r => r.trainer_ref)].filter(Boolean));
  return options.filter(o => !taken.has(o.id));
}

export const resourceScope = (r: Pick<TeamRow, 'all_sessions' | 'session_note'>) => r.all_sessions ? 'kaikki koulutuskerrat' : r.session_note || 'valitut koulutuskerrat';

export type ResourceForm = { kind: string; label: string; all: boolean; sessions: string; note: string };
/** Why the extra resource cannot be saved yet, or null. */
export function resourceGap(f: ResourceForm): string | null {
  const label = f.label.replace(/\s+/g, ' ').trim();
  if (!RESOURCE_KINDS.some(k => k[0] === f.kind)) return 'Valitse tyyppi';
  if (!label) return 'Kirjoita, kuka tai mikä resurssi on';
  if (label.length > 200) return 'Kuvaus on liian pitkä (enintään 200 merkkiä)';
  if (!f.all && !f.sessions.trim()) return 'Kirjoita, mille koulutuskerroille resurssi tarvitaan';
  if (f.sessions.length > 300 || f.note.length > 500) return 'Lyhennä tekstiä';
  return null;
}
