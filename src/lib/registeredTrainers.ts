import { selectable } from './expertNetwork';
export type RegisteredTrainer = { id: string; user_id: string | null; name: string; status: string; review_state?: string | null; portal_user_id?: string | null };
/** Training choices list only approved, active network members; the workspace login (user_id) decides the reference, never the portal login. */
export function registeredTrainerOptions(experts: RegisteredTrainer[], team: { id: string; email: string }[]) {
  const options = experts.filter(selectable).map(e => ({ id: e.user_id || e.id, label: e.name }));
  const known = new Set(experts.map(e => e.user_id || e.id));
  return [...options, ...team.filter(t => !known.has(t.id)).map(t => ({ id: t.id, label: t.email }))];
}
