/** Trainers beside the responsible one and free-form extra resources of one training (prod_training_resources). The server functions stay the authority. */
export type TeamRow = { id: string; case_lead_id: string; kind: string; trainer_ref: string | null; label: string; all_sessions: boolean; session_note: string | null; note: string | null };

export const TRAINER_ROLES: [string, string][] = [['kouluttaja', 'Kouluttaja'], ['apukouluttaja', 'Apukouluttaja']];
/** Roles offered when a listed trainer's role is changed; the responsible trainer is one person per training. */
export const RESPONSIBLE_ROLE = 'vastuukouluttaja';
export const TEAM_ROLES: [string, string][] = [[RESPONSIBLE_ROLE, 'Vastuukouluttaja'], ...TRAINER_ROLES];
/** Which server function changes a listed trainer's role, or null when the role stays the same. */
export function roleChangeCall(row: Pick<TeamRow, 'id' | 'kind'>, next: string): { name: string; args: Record<string, unknown> } | null {
  if (next === row.kind) return null;
  if (next === RESPONSIBLE_ROLE) return { name: 'company_trainer_promote', args: { p_resource: row.id } };
  return TRAINER_ROLES.some(r => r[0] === next) ? { name: 'company_trainer_set_role', args: { p_resource: row.id, p_role: next } } : null;
}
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
