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
