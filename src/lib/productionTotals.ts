import { exceptions, productionQueue, type ProductionData } from './productionCenter';
import { hkiDay } from './productionDaily';

export type ProductionTotals = {
  /** Trainings whose first session starts within the next 30 days (same rows as the upcoming queues). */
  upcoming: number; upcomingReady: number;
  /** Trainings with at least one session recorded as held in the current Helsinki calendar year. */
  heldTrainings: number; heldSessions: number; year: string;
  /** Distinct trainings with an open exception, and the number of exceptions (same rows as the exceptions queue). */
  attention: number; openExceptions: number;
};

/**
 * Totals strip of the production main page. `active` is the work data (archived left out);
 * `all` includes archived trainings so a finished year does not shrink when a training is archived.
 */
export function productionTotals(active: ProductionData, all: ProductionData, now: Date): ProductionTotals {
  const ready = productionQueue(active, 'upcomingReady', now).length;
  const notReady = productionQueue(active, 'upcomingNotReady', now).length;
  const year = hkiDay(now.toISOString()).slice(0, 4);
  const cancelled = new Set(all.deliveries.filter(d => d.production_status === 'peruttu').map(d => d.id));
  const held = new Set(all.actuals.filter(a => a.held === true).map(a => a.session_id));
  const heldThisYear = all.sessions.filter(s => held.has(s.id) && !cancelled.has(s.delivery_id) && hkiDay(s.starts_at).slice(0, 4) === year);
  const exc = exceptions(active, now);
  return {
    upcoming: ready + notReady, upcomingReady: ready,
    heldTrainings: new Set(heldThisYear.map(s => s.delivery_id)).size, heldSessions: heldThisYear.length, year,
    attention: new Set(exc.map(e => e.deliveryId)).size, openExceptions: exc.length,
  };
}
