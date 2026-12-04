// What a person may do to a production task from its row menu. The server functions
// (prod_task_add / _update / _remove / _skip) stay the authority; this mirrors their rules
// so the menu can say why an action is unavailable instead of hiding it.
import { helsinkiIso, helsinkiLocal } from './helsinkiTime';

export type ToolTask = { manual?: boolean | null; completed_at: string | null; code: string; skip_reason?: string | null };
/** null = allowed, text = why not. */
export type Gate = string | null;
export type TaskTools = { edit: Gate; rename: Gate; remove: Gate; skip: Gate };

export const NOTIFY_TASK = 'kouluttaja_asiakasviesti';
const DONE = 'Tehtävä on jo tehty. Palauta se ensin tekemättömäksi.';
const ARCHIVED = 'Koulutus on arkistoitu.';

export function taskTools(t: ToolTask, archived = false): TaskTools {
  if (archived) return { edit: ARCHIVED, rename: ARCHIVED, remove: ARCHIVED, skip: ARCHIVED };
  const done = t.completed_at ? DONE : null;
  return {
    edit: done,
    rename: done ?? (t.manual ? null : 'Koulutuspohjan tehtävän nimeä ei voi muuttaa.'),
    remove: t.manual ? done : 'Koulutuspohjan tehtävää ei poisteta. Merkitse se tarpeettomaksi.',
    skip: t.manual ? 'Itse lisätyn tehtävän voi poistaa.' : done ?? (t.code === NOTIFY_TASK ? 'Asiakkaalle ilmoittamista ei voi ohittaa.' : null),
  };
}

export type TaskForm = { deliveryId: string; title: string; ownerId: string; due: string; blocksStart: boolean };
export const cleanTitle = (s: string) => s.trim().replace(/\s+/g, ' ');
export function taskFormErrors(f: TaskForm): string[] {
  const e: string[] = [];
  if (!f.deliveryId) e.push('Valitse koulutus');
  const n = cleanTitle(f.title).length;
  if (n < 2 || n > 200) e.push('Kirjoita tehtävän nimi (2–200 merkkiä)');
  if (f.due && !/^\d{4}-\d{2}-\d{2}$/.test(f.due)) e.push('Tarkista määräaika');
  return e;
}
export const skipReasonError = (reason: string): string | null => { const n = reason.trim().length; return n < 10 ? 'Kirjoita perustelu (vähintään 10 merkkiä)' : n > 500 ? 'Perustelu saa olla enintään 500 merkkiä' : null; };

/** Due dates are Helsinki calendar days, stored at noon like the inline date edit. */
export const dueIso = (date: string): string | null => date ? helsinkiIso(`${date}T12:00`) : null;
export const dueDay = (iso: string | null | undefined): string => iso ? helsinkiLocal(iso).slice(0, 10) : '';

const ERRORS: [string, string][] = [
  ['PROD_TASK_DENIED', 'Sinulla ei ole oikeutta muuttaa tehtäviä.'],
  ['PROD_TASK_ARCHIVED', 'Koulutus on arkistoitu, joten sen tehtäviä ei voi muuttaa.'],
  ['PROD_TASK_TITLE', 'Kirjoita tehtävän nimi (2–200 merkkiä).'],
  ['PROD_TASK_OWNER', 'Valittu vastuuhenkilö ei ole työtilan käyttäjä.'],
  ['PROD_TASK_TEMPLATE_LOCKED', 'Koulutuspohjan tehtävää ei voi nimetä uudelleen eikä poistaa.'],
  ['PROD_TASK_DONE', 'Tehtävä on jo tehty. Palauta se ensin tekemättömäksi.'],
  ['PROD_TASK_REQUIRED', 'Asiakkaalle ilmoittamista ei voi ohittaa.'],
  ['PROD_TASK_REASON', 'Kirjoita perustelu (10–500 merkkiä).'],
  ['PROD_TASK_NOT_FOUND', 'Tehtävää ei enää löydy. Päivitä näkymä.'],
  ['PROD_TASK_DELIVERY_NOT_FOUND', 'Koulutusta ei enää löydy. Päivitä näkymä.'],
];
export const taskErrorText = (message: string | undefined | null): string => ERRORS.find(([k]) => message?.includes(k))?.[1] ?? 'Tallennus ei onnistunut. Yritä uudelleen.';

/** Sales tasks: a done task is history, so it is reopened before it can be edited or deleted. */
export const salesTaskGate = (t: { completed_at: string | null }): Gate => t.completed_at ? 'Tehtävä on valmis. Avaa se ensin uudelleen.' : null;
