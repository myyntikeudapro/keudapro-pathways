// VAT rates in force (crm_vat_rates) and the yearly check against the Tax Administration's page (vat-rates function).
export type VatRateRow = { rate: number; kind: 'yleinen' | 'alennettu'; active: boolean };
export type VatCheckRow = { checked_at: string; differs: boolean; applied: boolean };
export type VatCheckResult = { outcome?: 'same' | 'differs' | 'applied' | 'unreadable' | 'changed' | 'failed'; found?: { rate: number; kind: 'yleinen' | 'alennettu' }[]; hash?: string; source?: string };

const helsinkiYear = (d: Date) => Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Helsinki', year: 'numeric' }).format(d));
export const fiRate = (rate: number) => `${rate.toLocaleString('fi-FI')} %`;
export const rateLabel = (r: { rate: number; kind: string }) => `${fiRate(r.rate)} ${r.kind === 'yleinen' ? '(yleinen)' : '(alennettu)'}`;

/** The rates are due for a check when nobody has compared them with the Tax Administration's page during the current Helsinki calendar year, or the last comparison found a difference that was not applied. */
export function vatCheckDue(checks: VatCheckRow[], now: Date): { due: boolean; year: number; last: VatCheckRow | null; reason: 'never' | 'new_year' | 'differs' | null } {
  const year = helsinkiYear(now);
  const last = [...checks].sort((a, b) => b.checked_at.localeCompare(a.checked_at))[0] ?? null;
  if (!last) return { due: true, year, last, reason: 'never' };
  if (helsinkiYear(new Date(last.checked_at)) < year) return { due: true, year, last, reason: 'new_year' };
  if (last.differs && !last.applied) return { due: true, year, last, reason: 'differs' };
  return { due: false, year, last, reason: null };
}

export function vatCheckText(r: VatCheckResult): { ok: boolean; text: string } {
  const list = r.found?.map(rateLabel).join(', ') ?? '';
  switch (r.outcome) {
    case 'same': return { ok: true, text: `Verohallinnon sivun verokannat (${list}) vastaavat työtilan kantoja. Muutoksia ei tarvita.` };
    case 'differs': return { ok: false, text: `Verohallinnon sivulla on nyt eri verokannat: ${list}. Tarkista sivu ja päivitä työtilan kannat.` };
    case 'applied': return { ok: true, text: `Työtilan verokannat päivitettiin Verohallinnon sivun mukaisiksi: ${list}.` };
    case 'changed': return { ok: false, text: 'Verohallinnon sivun tiedot muuttuivat tarkistuksen jälkeen. Tarkista uudelleen.' };
    case 'unreadable': return { ok: false, text: 'Verohallinnon sivua ei voitu lukea odotetussa muodossa. Mitään ei muutettu: tarkista verokannat sivulta itse.' };
    default: return { ok: false, text: 'Tarkistus ei onnistunut. Yritä hetken kuluttua uudelleen.' };
  }
}
