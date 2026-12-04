import { readinessLabel } from './companyTrainingWorkflow';

/** What a step button still needs; `focus` is the id of the field to move to. Display only – the server stays the authority. */
export type StepGap = { label: string; focus?: string };

const PROGRAMME_DEFECTS = ['programme_date_invalid', 'old_year', 'conflicting_clock', 'old_customer', 'old_trainer', 'programme_invalid_data', 'programme_missing'];
const HANDOFF_DEFECTS = ['capacity_shape', 'capacity_empty', 'capacity_window_identity', 'missing_practice', 'parallel_limit', 'trainer_limit', 'machine_overlap',
  'participant_overlap', 'short_practice', 'slot_window', 'slot_identity', 'station_inputs', 'station_resources', 'resource_invalid_data'];

export type ProgrammeFields = { text: string; start: string; end: string; receiver: string; trainer: string };

export function programmeSaveGaps(f: ProgrammeFields): StepGap[] {
  const gaps: StepGap[] = [];
  if (!f.trainer) gaps.push({ label: 'Vastuukouluttaja', focus: 'ct-Vastuukouluttaja' });
  if (!f.receiver) gaps.push({ label: 'Tuotantovastaava', focus: 'ct-Tuotantovastaava' });
  if (!f.start) gaps.push({ label: 'Alkamisaika', focus: 'ct-start' });
  if (!f.end) gaps.push({ label: 'Päättymisaika', focus: 'ct-end' });
  if (f.start && f.end && f.end <= f.start) gaps.push({ label: 'Päättymisajan on oltava alkamisajan jälkeen', focus: 'ct-end' });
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

export function handoffGaps(i: { approved: boolean; attached: boolean; missing: string[] }): StepGap[] {
  const gaps: StepGap[] = [];
  if (!i.approved || i.missing.includes('programme_unapproved')) gaps.push({ label: 'Ohjelman hyväksyntä (Hyväksy ohjelma)', focus: 'ct-note' });
  if (i.missing.includes('capacity_unapproved')) gaps.push({ label: 'Kapasiteetin hyväksyntä (vastuukouluttaja tai tuotantovastaava)', focus: 'ct-capacity' });
  for (const code of i.missing.filter(m => HANDOFF_DEFECTS.includes(m))) gaps.push({ label: readinessLabel(code), focus: 'ct-capacity' });
  if (!i.attached) gaps.push({ label: 'Tilauksen kytkentä (Kytke tilaus)', focus: 'ct-attach' });
  return gaps;
}
