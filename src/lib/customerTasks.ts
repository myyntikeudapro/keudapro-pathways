import type { Tables } from '@/integrations/supabase/types';
import { helsinkiIso } from './helsinkiTime';

/**
 * Customer tasks: a task that belongs directly to a customer (crm_customer_tasks), for customers without an open sales case.
 * Sales-case tasks stay in crm_tasks, untouched. Writes go only through the crm_customer_task_* functions (staff-only);
 * no email is sent and no sales case, offer or project number is ever created by a task.
 */
export type CustomerTask = Tables<'crm_customer_tasks'>;
export const DIRECT_TARGET = 'Suoraan asiakkaalle';
/** The customer card with the task list open; with an id the row is scrolled into view. Navigation only. */
export const customerTaskHref = (orgId: string, taskId?: string) => `/admin/asiakkaat/${encodeURIComponent(orgId)}?osio=yhteenveto${taskId ? `&tehtava=${encodeURIComponent(taskId)}` : ''}`;

/** One row of a customer's task list, whichever target it has. Exactly one target: a sales case (leadId) or the customer itself. */
export type TaskRow = { id: string; kind: 'lead' | 'customer'; title: string; dueAt: string; ownerId: string; completedAt: string | null; leadId: string | null };
type LeadTask = Pick<Tables<'crm_tasks'>, 'id' | 'lead_id' | 'title' | 'due_at' | 'owner_id' | 'completed_at'>;
type OrgTask = Pick<CustomerTask, 'id' | 'title' | 'due_at' | 'owner_id' | 'completed_at'>;
export function taskRows(leadTasks: LeadTask[], customerTasks: OrgTask[]): TaskRow[] {
  return [
    ...leadTasks.map(t => ({ id: t.id, kind: 'lead' as const, title: t.title, dueAt: t.due_at, ownerId: t.owner_id, completedAt: t.completed_at, leadId: t.lead_id })),
    ...customerTasks.map(t => ({ id: t.id, kind: 'customer' as const, title: t.title, dueAt: t.due_at, ownerId: t.owner_id, completedAt: t.completed_at, leadId: null })),
  ].sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt) || a.id.localeCompare(b.id));
}
export const taskState = (t: Pick<TaskRow, 'dueAt' | 'completedAt'>, now = Date.now()) => t.completedAt ? 'Valmis' : Date.parse(t.dueAt) < now ? 'Myöhässä' : 'Avoin';

export const cleanTaskTitle = (s: string) => s.trim().replace(/\s+/g, ' ');
export type TaskDraft = { title: string; due: string; ownerId: string };
/** Client-side gaps of the add/edit form. `due` is Helsinki wall time (datetime-local). The team directory does not carry roles, so the server alone decides whether the chosen person may be responsible (CUSTOMER_TASK_OWNER). */
export function customerTaskErrors(f: TaskDraft): string[] {
  const e: string[] = []; const n = cleanTaskTitle(f.title).length;
  if (n < 2 || n > 200) e.push('Kirjoita tehtävän nimi (2–200 merkkiä)');
  if (!f.due) e.push('Valitse määräaika'); else { try { helsinkiIso(f.due); } catch { e.push('Tarkista määräaika'); } }
  if (!f.ownerId) e.push('Valitse vastuuhenkilö');
  return e;
}
/** Why edit and delete are unavailable; mirrors CUSTOMER_TASK_DONE on the server. */
export const customerTaskGate = (t: { completed_at: string | null }): string | null => t.completed_at ? 'Tehtävä on valmis. Avaa se ensin uudelleen.' : null;

const ERRORS: Record<string, string> = {
  CUSTOMER_TASK_FORBIDDEN: 'Sinulla ei ole oikeutta asiakkuustehtäviin.',
  CUSTOMER_TASK_TARGET_BOTH: 'Tehtävällä voi olla vain yksi kohde: myyntityö tai asiakas.',
  CUSTOMER_TASK_TARGET_MISSING: 'Tehtävältä puuttuu asiakas.',
  CUSTOMER_TASK_CUSTOMER_NOT_FOUND: 'Asiakasta ei löytynyt. Päivitä sivu.',
  CUSTOMER_TASK_TITLE: 'Kirjoita tehtävän nimi (2–200 merkkiä).',
  CUSTOMER_TASK_DUE: 'Valitse määräaika.',
  CUSTOMER_TASK_OWNER: 'Vastuuhenkilöllä pitää olla työtilan käyttöoikeus.',
  CUSTOMER_TASK_CHANGED: 'Joku muu on muuttanut tehtävää. Päivitä sivu ja tee muutos uudelleen.',
  CUSTOMER_TASK_DONE: 'Tehtävä on valmis. Avaa se ensin uudelleen.',
  CUSTOMER_TASK_NOT_FOUND: 'Tehtävää ei enää ole. Päivitä sivu.',
};
export const customerTaskError = (message: string | null | undefined, fallback = 'Tehtävän tallennus epäonnistui. Mitään ei tallennettu.') =>
  Object.entries(ERRORS).find(([code]) => (message ?? '').includes(code))?.[1] ?? fallback;

/** Form prefill from an accepted Asiakkuusjohtaja proposal (ehdotus_* address parameters). The link never saves; the form validates the person. */
export function proposedCustomerTask(params: URLSearchParams, defaultOwner: string | null): TaskDraft {
  const due = params.get('ehdotus_maaraaika') ?? '';
  return { title: (params.get('ehdotus_tehtava') ?? '').slice(0, 200), due: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(due) ? due : '', ownerId: params.get('ehdotus_vastuu') || defaultOwner || '' };
}

/** Päivän työt: derived on read, like the sales-task reminders. `notices` are the viewer's own unseen assignments. */
export function dailyCustomerTasks(tasks: CustomerTask[], me: string, scope: 'mine' | 'all', now = Date.now()) {
  const open = tasks.filter(t => !t.completed_at && (scope === 'all' || t.owner_id === me)).sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at) || a.id.localeCompare(b.id));
  return {
    overdue: open.filter(t => Date.parse(t.due_at) < now),
    upcoming: open.filter(t => Date.parse(t.due_at) >= now && Date.parse(t.due_at) <= now + 86_400_000),
    notices: tasks.filter(t => !t.completed_at && t.owner_id === me && !t.owner_seen_at).sort((a, b) => b.assigned_at.localeCompare(a.assigned_at) || a.id.localeCompare(b.id)),
  };
}
