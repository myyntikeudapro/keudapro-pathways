import { SALES_SERVICES } from './salesGoals';

/** Labels remain in the existing partner text array; no service or approval is created. */
export function partnerServiceOptions(cards: string[], selected: string[]): string[] {
  const base = Object.entries(SALES_SERVICES).filter(([key]) => !['muu', 'kumppanit', 'verkosto', 'operaattori'].includes(key)).map(([, name]) => name);
  const unique = new Map<string, string>();
  for (const name of [...selected, ...base, ...cards]) {
    const trimmed = name.trim();
    if (trimmed && !unique.has(trimmed.toLocaleLowerCase('fi'))) unique.set(trimmed.toLocaleLowerCase('fi'), trimmed);
  }
  return [...unique.values()].sort((a, b) => a.localeCompare(b, 'fi'));
}

export function addPartnerService(selected: string[], name: string): string[] {
  const trimmed = name.trim();
  if (!trimmed || selected.some(s => s.toLocaleLowerCase('fi') === trimmed.toLocaleLowerCase('fi'))) return selected;
  return [...selected, trimmed];
}