// Preparation task list of one training: what must be done before the start comes first.
// Display grouping only; completing a task and the start rule stay where they were.
import type { Task } from './productionCenter';

export type PrepTasks = { blocking: Task[]; other: Task[]; done: Task[]; next: Task | null; late: Set<string>; blockingTotal: number; blockingDone: number };

const byDue = (a: Task, b: Task) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9') || a.title.localeCompare(b.title, 'fi');

export function prepTasks(tasks: Task[], now: Date): PrepTasks {
  const open = tasks.filter(t => !t.completed_at).sort(byDue);
  const blocking = open.filter(t => t.blocks_start);
  const other = open.filter(t => !t.blocks_start);
  const done = tasks.filter(t => t.completed_at).sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? ''));
  const late = new Set(open.filter(t => t.due_at && Date.parse(t.due_at) < now.getTime()).map(t => t.id));
  const blockingTotal = tasks.filter(t => t.blocks_start).length;
  return { blocking, other, done, next: blocking[0] ?? other[0] ?? null, late, blockingTotal, blockingDone: blockingTotal - blocking.length };
}

// Kanban states of a task. "Valmis" is the only state that counts as done for the start rule;
// "Käynnissä" is a stored marker that changes nothing else.
export type TaskState = 'aloittamatta' | 'kaynnissa' | 'valmis';
export const TASK_STATES: [TaskState, string][] = [['aloittamatta', 'Aloittamatta'], ['kaynnissa', 'Käynnissä'], ['valmis', 'Valmis']];
export const taskState = (t: Pick<Task, 'completed_at' | 'started_at'>): TaskState => t.completed_at ? 'valmis' : t.started_at ? 'kaynnissa' : 'aloittamatta';
/** Fields to write when a task moves to a column; null when it is already there. The server stamps the times. */
export function stateUpdate(t: Pick<Task, 'completed_at' | 'started_at'>, to: TaskState, nowIso: string): { started_at?: string | null; completed_at?: string | null } | null {
  if (taskState(t) === to) return null;
  if (to === 'valmis') return { completed_at: nowIso };
  if (to === 'kaynnissa') return { started_at: t.started_at ?? nowIso, completed_at: null };
  return { started_at: null, completed_at: null };
}
export function taskColumns(tasks: Task[], now: Date): Record<TaskState, Task[]> {
  const p = prepTasks(tasks, now); const open = [...p.blocking, ...p.other];
  return { aloittamatta: open.filter(t => taskState(t) === 'aloittamatta'), kaynnissa: open.filter(t => taskState(t) === 'kaynnissa'), valmis: p.done };
}
