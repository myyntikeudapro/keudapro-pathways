import { capacityPending, sessionsPending, type StepGap } from './stepChecks';

/** The production side of a handoff as one linear checklist. Display only – the server checks stay the authority. */
export type HandoffStepKey = 'receive' | 'trainer' | 'sessions' | 'capacity' | 'notify' | 'prepare';
export type HandoffStep = { key: HandoffStepKey; label: string; action: string; done: boolean };
export type HandoffStepsInput = {
  state: string; trainerId?: string | null; missing: string[];
  /** The customer-notice task exists only for handoffs that sales deferred to production. */
  notifyTask?: { done: boolean } | null;
};

export const HANDOFF_STAGE: Record<HandoffStepKey, string> = {
  receive: 'Odottaa vastaanottoa', trainer: 'Kouluttaja nimeämättä', sessions: 'Koulutuskerrat sopimatta', capacity: 'Osallistujamäärä ja kapasiteetti hyväksymättä',
  notify: 'Asiakkaalle ilmoittamatta', prepare: 'Luovutus valmis – jatka valmisteluun',
};

export function handoffSteps(i: HandoffStepsInput): { steps: HandoffStep[]; current: number } {
  const steps: HandoffStep[] = [
    { key: 'receive', label: 'Vastaanotto', action: 'Vastaanota luovutus', done: i.state === 'accepted' },
    { key: 'trainer', label: 'Kouluttaja', action: 'Nimeä kouluttaja', done: !!i.trainerId },
    { key: 'sessions', label: 'Koulutuskerrat', action: 'Sovi koulutuskerrat: päivät ja kellonajat', done: !sessionsPending(i.missing) },
    { key: 'capacity', label: 'Osallistujamäärä', action: 'Aseta osallistujamäärä ja hyväksy kapasiteetti', done: !!i.trainerId && !capacityPending(i.missing) },
    ...(i.notifyTask ? [{ key: 'notify' as const, label: 'Asiakasviesti', action: 'Ilmoita asiakkaalle ja kuittaa', done: i.notifyTask.done }] : []),
    { key: 'prepare', label: 'Valmistelu', action: 'Avaa koulutuksen valmistelu', done: false },
  ];
  return { steps, current: steps.findIndex(s => !s.done) };
}

/** What a step really depends on. Receiving opens everything; capacity is approved for, and the customer is told about, a named trainer. Other steps can be done in any order. */
export const HANDOFF_NEEDS: Record<HandoffStepKey, HandoffStepKey[]> = {
  receive: [], trainer: ['receive'], sessions: ['receive'], capacity: ['receive', 'trainer'], notify: ['receive', 'trainer'], prepare: ['receive'],
};

/** The open steps a step truly depends on – an earlier step it does not depend on can be skipped for now. */
export function handoffStepGaps(steps: HandoffStep[], key: HandoffStepKey, focusId: (key: HandoffStepKey) => string): StepGap[] {
  return steps.map((s, n) => ({ s, n })).filter(x => HANDOFF_NEEDS[key].includes(x.s.key) && !x.s.done)
    .map(x => ({ label: `Vaihe ${x.n + 1}: ${x.s.action}`, focus: focusId(x.s.key) }));
}

/** Participant count the capacity plan needs before it can be saved. */
export function participantGaps(participants: number, focus: string): StepGap[] {
  if (!Number.isInteger(participants) || participants < 1) return [{ label: 'Osallistujamäärä – anna vähintään 1 (arvio riittää)', focus }];
  if (participants > 500) return [{ label: 'Osallistujamäärä – enintään 500', focus }];
  return [];
}
