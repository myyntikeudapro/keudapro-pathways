/** Internal planning only: cents and basis points prevent binary money rounding. */
export type PricingEstimate = {
  unit_cents: number | null; unit: 'participant' | 'group' | null; tax: 'taxable' | 'zero' | 'exempt' | null;
  vat_bps: number | null; tax_reason: string; fixed_cents: number | null; variable_cents: number | null;
  planned_count: number | null; max_count: number | null; target_bps: number | null; note: string;
};
export type PricingForm = Record<keyof PricingEstimate, string>;
export const emptyPricing = (): PricingForm => ({ unit_cents: '', unit: '', tax: '', vat_bps: '', tax_reason: '', fixed_cents: '', variable_cents: '', planned_count: '', max_count: '', target_bps: '', note: '' });
const scaled = ['unit_cents', 'vat_bps', 'fixed_cents', 'variable_cents', 'target_bps'];
export function pricingForm(p?: PricingEstimate | null): PricingForm {
  const f = emptyPricing();
  if (!p) return f;
  for (const k of Object.keys(f) as (keyof PricingEstimate)[]) {
    const v = p[k]; f[k] = v == null ? '' : typeof v === 'number' ? String(scaled.includes(k) ? v / 100 : v).replace('.', ',') : v;
  }
  return f;
}
const numberOf = (s: string, scale: number) => {
  if (!s.trim()) return null;
  const v = s.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(v) || (scale === 1 && v.includes('.'))) return NaN;
  return Math.round(Number(v) * scale);
};
export function pricingValue(f: PricingForm): PricingEstimate {
  return { unit_cents: numberOf(f.unit_cents, 100), unit: f.unit === 'participant' || f.unit === 'group' ? f.unit : null,
    tax: ['taxable', 'zero', 'exempt'].includes(f.tax) ? f.tax as PricingEstimate['tax'] : null,
    vat_bps: f.tax === 'taxable' ? numberOf(f.vat_bps, 100) : null, tax_reason: f.tax_reason.trim(),
    fixed_cents: numberOf(f.fixed_cents, 100), variable_cents: numberOf(f.variable_cents, 100),
    planned_count: numberOf(f.planned_count, 1), max_count: numberOf(f.max_count, 1), target_bps: numberOf(f.target_bps, 100), note: f.note.trim() };
}
export const PRICING_LABELS: Record<keyof PricingEstimate, string> = {
  unit_cents: 'Yksikköhinta ilman ALV:tä (€)', unit: 'Hinnoitteluyksikkö', tax: 'Verokohtelu', vat_bps: 'ALV (%)', tax_reason: 'Verottomuuden peruste',
  fixed_cents: 'Kiinteät kustannukset / toteutus (€)', variable_cents: 'Kustannukset / osallistuja (€)', planned_count: 'Suunniteltu osallistujamäärä',
  max_count: 'Enimmäisosallistujamäärä', target_bps: 'Tavoitekate (%)', note: 'Laskelman huomio',
};
export function pricingErrors(f: PricingForm): { key: keyof PricingEstimate; label: string }[] {
  const p = pricingValue(f); const errors: { key: keyof PricingEstimate; label: string }[] = [];
  for (const k of ['unit_cents', 'vat_bps', 'fixed_cents', 'variable_cents', 'planned_count', 'max_count', 'target_bps'] as const) {
    const n = p[k]; if (n == null) continue;
    const count = k === 'planned_count' || k === 'max_count';
    if (!Number.isSafeInteger(n) || n < (count || k === 'vat_bps' ? 1 : 0) || n > (count ? 1000000 : k === 'vat_bps' ? 10000 : k === 'target_bps' ? 9999 : 100000000000))
      errors.push({ key: k, label: `${PRICING_LABELS[k]}: ${count ? 'syötä kokonaisluku 1–1 000 000' : k === 'target_bps' ? 'syötä arvo 0–99,99' : k === 'vat_bps' ? 'syötä arvo yli 0 ja enintään 100' : 'syötä summa 0–1 000 000 000, enintään kaksi desimaalia'}.` });
  }
  for (const k of ['tax_reason', 'note'] as const) if (f[k].length > 1000) errors.push({ key: k, label: `${PRICING_LABELS[k]}: enintään 1 000 merkkiä.` });
  return errors;
}
const ratioCeil = (a: bigint, b: bigint) => Number((a + b - 1n) / b);
export function pricingCalculation(p: PricingEstimate) {
  const price = p.unit_cents, fixed = p.fixed_cents, variable = p.variable_cents;
  const taxReady = price != null && p.tax != null && (p.tax !== 'taxable' || p.vat_bps != null);
  const vat = taxReady && price != null ? Number((BigInt(price) * BigInt(p.tax === 'taxable' ? p.vat_bps ?? 0 : 0) + 5000n) / 10000n) : null;
  const missing = (['unit_cents', 'unit', 'fixed_cents', 'variable_cents'] as const).filter(k => p[k] == null).map(k => PRICING_LABELS[k]);
  let minimum: number | null = null, targetMinimum: number | null = null, maximum: number | null = null;
  let impossible = false, targetImpossible = false, unlimited = false;
  let revenue: number | null = null, costs: number | null = null, margin: number | null = null, percent: number | null = null;
  if (!missing.length && price != null && fixed != null && variable != null) {
    if (p.unit === 'participant') {
      const contribution = price - variable;
      if (contribution > 0) minimum = Math.max(1, ratioCeil(BigInt(fixed), BigInt(contribution)));
      else if (contribution === 0 && fixed === 0) minimum = 1;
      else impossible = true;
      if (p.target_bps != null) {
        const divisor = BigInt(price) * BigInt(10000 - p.target_bps) - BigInt(variable) * 10000n;
        if (price === 0) targetImpossible = true;
        else if (divisor > 0n) targetMinimum = Math.max(1, ratioCeil(BigInt(fixed) * 10000n, divisor));
        else if (divisor === 0n && fixed === 0) targetMinimum = 1;
        else targetImpossible = true;
      }
    } else {
      if (price < fixed || (variable > 0 && price - fixed < variable)) impossible = true;
      else if (variable === 0) unlimited = true;
      else maximum = Math.floor((price - fixed) / variable);
    }
    if (p.planned_count != null) {
      revenue = p.unit === 'participant' ? price * p.planned_count : price;
      costs = fixed + variable * p.planned_count; margin = revenue - costs;
      percent = revenue > 0 ? margin / revenue * 100 : null;
    }
  }
  const warnings: string[] = [];
  if (p.max_count != null && minimum != null && minimum > p.max_count) warnings.push('Nollakatteen raja ylittää enimmäisosallistujamäärän.');
  if (p.max_count != null && targetMinimum != null && targetMinimum > p.max_count) warnings.push('Tavoitekatteen raja ylittää enimmäisosallistujamäärän.');
  if (p.planned_count != null && p.max_count != null && p.planned_count > p.max_count) warnings.push('Suunniteltu osallistujamäärä ylittää enimmäisosallistujamäärän.');
  if (margin != null && margin < 0) warnings.push('Suunniteltu toteutus on tappiollinen.');
  if (percent != null && p.target_bps != null && percent < p.target_bps / 100) warnings.push('Suunniteltu toteutus ei saavuta tavoitekatetta.');
  return { vat, gross: vat != null && price != null ? price + vat : null, missing, minimum, maximum, unlimited, impossible, targetMinimum, targetImpossible, revenue, costs, margin, percent, warnings };
}
export const centsText = (v: number) => new Intl.NumberFormat('fi-FI', { style: 'currency', currency: 'EUR' }).format(v / 100);
export function pricingSummary(p?: PricingEstimate | null): string {
  if (!p || p.unit_cents == null) return 'Hinta ja kannattavuus puuttuvat';
  const c = pricingCalculation(p);
  const tax = p.tax === 'taxable' ? p.vat_bps == null ? 'ALV puuttuu' : `ALV ${(p.vat_bps / 100).toLocaleString('fi-FI')} %` : p.tax === 'zero' ? 'ALV 0 %' : p.tax === 'exempt' ? 'Arvonlisäveroton' : 'Verokohtelu puuttuu';
  const limit = c.missing.length ? 'Kannattavuusarvio puuttuu' : c.impossible ? 'Nollakatetta ei saavuteta' : p.unit === 'participant' ? `Nollakatteen raja ${c.minimum?.toLocaleString('fi-FI')} osallistujaa` : c.unlimited ? 'Ryhmäkustannukset katettu' : `Kannattava enintään ${c.maximum?.toLocaleString('fi-FI')} osallistujalla`;
  return `${centsText(p.unit_cents)} ilman ALV:tä${p.unit ? ` / ${p.unit === 'participant' ? 'osallistuja' : 'ryhmä'}` : ' · yksikkö puuttuu'} · ${tax} · ${limit}`;
}
