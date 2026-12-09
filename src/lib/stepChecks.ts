import { readinessLabel } from './companyTrainingWorkflow';

/** What a step button still needs; `focus` is the id of the field to move to. Display only – the server stays the authority. */
export type StepGap = { label: string; focus?: string };

const PROGRAMME_DEFECTS = ['programme_date_invalid', 'old_year', 'old_customer', 'old_trainer', 'programme_invalid_data', 'programme_missing'];
const HANDOFF_DEFECTS = ['capacity_shape', 'capacity_empty', 'capacity_window_identity', 'missing_practice', 'parallel_limit', 'trainer_limit', 'machine_overlap',
  'participant_overlap', 'short_practice', 'slot_window', 'slot_identity', 'station_inputs', 'station_resources', 'resource_invalid_data'];

export type ProgrammeFields = { text: string; start: string; end: string; receiver: string; trainer: string; plannedSessions?: string; plannedParticipants?: string };

export function programmeSaveGaps(f: ProgrammeFields): StepGap[] {
  const gaps: StepGap[] = [];
  if (!f.receiver) gaps.push({ label: 'Tuotantovastaava', focus: 'ct-Tuotantovastaava' });
  if (!f.start) gaps.push({ label: 'Alkamispäivä', focus: 'ct-start' });
  if (!f.end) gaps.push({ label: 'Päättymispäivä', focus: 'ct-end' });
  if (f.start && f.end && f.end < f.start) gaps.push({ label: 'Päättymispäivä ei voi olla ennen alkamispäivää', focus: 'ct-end' });
  const count = (v: string | undefined, max: number) => !v?.trim() || (/^\d+$/.test(v.trim()) && Number(v) >= 1 && Number(v) <= max);
  if (!count(f.plannedSessions, 60)) gaps.push({ label: 'Koulutuskertojen määrä – anna luku 1–60 tai jätä tyhjäksi', focus: 'ct-planned-sessions' });
  if (!count(f.plannedParticipants, 5000)) gaps.push({ label: 'Osallistujamäärä – anna luku 1–5000 tai jätä tyhjäksi', focus: 'ct-planned-participants' });
  if (!f.text.trim()) gaps.push({ label: 'Ohjelman sisältö', focus: 'ct-text' });
  return gaps;
}

export function programmeApproveGaps(i: { note: string; unsaved: boolean; missing: string[] }): StepGap[] {
  const gaps: StepGap[] = [];
  if (i.unsaved) gaps.push({ label: 'Lomakkeella on tallentamattomia muutoksia – paina ensin Tallenna uusi revisio', focus: 'ct-save' });
  for (const code of i.missing.filter(m => PROGRAMME_DEFECTS.includes(m))) gaps.push({ label: readinessLabel(code), focus: 'ct-text' });
  if (!i.note.trim()) gaps.push({ label: 'Tarkistusmerkintä (kirjoita lyhyesti, mitä tarkistit)', focus: 'ct-note' });
  return gaps;
}

export function attachGaps(i: { orderCount: number; order: string; template: string }): StepGap[] {
  if (i.orderCount === 0) return [{ label: 'Vahvistettu tilaus – vahvista tilaus ensin Tarjous ja tilaus -välilehdellä' }];
  const gaps: StepGap[] = [];
  if (!i.order) gaps.push({ label: 'Vahvistettu tilaus', focus: 'ct-Vahvistettu-tilaus' });
  if (!i.template) gaps.push({ label: 'Toteutuspohja', focus: 'ct-Toteutuspohja' });
  return gaps;
}

/** Capacity (and trainer) gaps that production may complete after a deferred handoff. */
export const capacityPending = (missing: string[]) => missing.some(m => m === 'capacity_unapproved' || HANDOFF_DEFECTS.includes(m));

/** Deferred handoff: programme approval, the attached order and a written risk decision – capacity is left to production. */
export function deferredHandoffGaps(i: { approved: boolean; attached: boolean; missing: string[]; reason: string }): StepGap[] {
  const gaps: StepGap[] = [];
  if (!i.approved || i.missing.includes('programme_unapproved')) gaps.push({ label: 'Ohjelman hyväksyntä (Hyväksy ohjelma)', focus: 'ct-note' });
  if (!i.attached) gaps.push({ label: 'Tilauksen kytkentä (Kytke tilaus)', focus: 'ct-attach' });
  if (!i.reason.trim()) gaps.push({ label: 'Perustelu – kirjoita, miksi luovutat ennen kapasiteetin hyväksyntää', focus: 'ct-defer-reason' });
  return gaps;
}

export function handoffGaps(i: { approved: boolean; attached: boolean; missing: string[] }): StepGap[] {
  const gaps: StepGap[] = [];
  if (!i.approved || i.missing.includes('programme_unapproved')) gaps.push({ label: 'Ohjelman hyväksyntä (Hyväksy ohjelma)', focus: 'ct-note' });
  if (i.missing.includes('capacity_unapproved')) gaps.push({ label: 'Kapasiteetin hyväksyntä (vastuukouluttaja tai tuotantovastaava)', focus: 'ct-capacity' });
  for (const code of i.missing.filter(m => HANDOFF_DEFECTS.includes(m))) gaps.push({ label: readinessLabel(code), focus: 'ct-capacity' });
  if (!i.attached) gaps.push({ label: 'Tilauksen kytkentä (Kytke tilaus)', focus: 'ct-attach' });
  return gaps;
}

/** Sessions that production still has to agree before the training can start. */
export const sessionsPending = (missing: string[]) => missing.some(m => m === 'sessions_unscheduled' || m === 'sessions_invalid');

/** Handoff to production: a confirmed order and the approved programme content – trainer, sessions and capacity are production's. */
export function productionHandoffGaps(i: { approved: boolean; unsaved: boolean; missing: string[]; orderCount: number; order: string; template: string; attached: boolean }): StepGap[] {
  const gaps: StepGap[] = [];
  if (i.unsaved) gaps.push({ label: 'Lomakkeella on tallentamattomia muutoksia – paina ensin Tallenna uusi revisio', focus: 'ct-save' });
  if (!i.approved || i.missing.includes('programme_unapproved')) gaps.push({ label: 'Ohjelman hyväksyntä (Hyväksy ohjelma)', focus: 'ct-note' });
  if (i.orderCount === 0) gaps.push({ label: 'Vahvistettu tilaus – vahvista tilaus ensin Tarjous ja tilaus -välilehdellä' });
  else if (!i.order) gaps.push({ label: 'Vahvistettu tilaus – valitse, mitä tilausta luovutus koskee', focus: 'ct-Vahvistettu-tilaus' });
  if (!i.attached && !i.template) gaps.push({ label: 'Toteutuspohja', focus: 'ct-Toteutuspohja' });
  return gaps;
}
