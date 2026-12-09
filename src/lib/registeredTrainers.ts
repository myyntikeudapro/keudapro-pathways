export type RegisteredTrainer = { id: string; user_id: string | null; name: string; status: string };
export function registeredTrainerOptions(experts: RegisteredTrainer[], team: { id: string; email: string }[]) {
  const options = experts.filter(e => e.status === 'aktiivinen').map(e => ({ id: e.user_id || e.id, label: e.name }));
  const known = new Set(experts.map(e => e.user_id || e.id));
  return [...options, ...team.filter(t => !known.has(t.id)).map(t => ({ id: t.id, label: t.email }))];
}