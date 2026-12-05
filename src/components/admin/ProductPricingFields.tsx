import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Choice } from './CrmWorkspace';
import { centsText, emptyPricing, pricingCalculation, pricingErrors, pricingValue, PRICING_LABELS, type PricingForm, type PricingEstimate } from '@/lib/productPricing';

export function ProductPricingFields({ form, set, disabled }: { form: PricingForm; set: (f: PricingForm) => void; disabled?: boolean }) {
  const errors = pricingErrors(form);
  const p = pricingValue(errors.length ? emptyPricing() : form);
  const c = pricingCalculation(p);
  const field = (key: keyof PricingEstimate) => <div className="space-y-1">
    <Label htmlFor={`tuote-pricing-${key}`}>{PRICING_LABELS[key]}</Label>
    <Input id={`tuote-pricing-${key}`} inputMode={key.endsWith('count') ? 'numeric' : 'decimal'} value={form[key]} disabled={disabled} onChange={e => set({ ...form, [key]: e.target.value })} />
  </div>;
  const choice = (key: 'unit' | 'tax', options: [string, string][]) => disabled
    ? <div className="space-y-1"><Label>{PRICING_LABELS[key]}</Label><Input disabled value={options.find(([v]) => v === form[key])?.[1] ?? ''} /></div>
    : <Choice id={`tuote-pricing-${key}`} label={PRICING_LABELS[key]} value={form[key] || 'missing'} options={options} onChange={v => set({ ...form, [key]: v === 'missing' ? '' : v, ...(key === 'tax' && v !== 'taxable' ? { vat_bps: '' } : {}) })} />;
  return <section aria-labelledby="tuote-pricing-title" className="space-y-3 border-t pt-4">
    <h3 id="tuote-pricing-title" className="text-base font-semibold text-keuda-navy-section">Hinta ja kannattavuus</h3>
    <div className="grid gap-3 sm:grid-cols-2">
      {field('unit_cents')}
      {choice('unit', [['missing', 'Ei määritetty'], ['participant', 'Osallistuja'], ['group', 'Koko ryhmä / toteutus']])}
      {choice('tax', [['missing', 'Ei määritetty'], ['taxable', 'Verollinen'], ['zero', 'ALV 0 % (nollaverokanta)'], ['exempt', 'Arvonlisäveroton toiminta']])}
      {form.tax === 'taxable' && field('vat_bps')}
      {form.tax === 'exempt' && <div className="space-y-1"><Label htmlFor="tuote-pricing-tax_reason">Verottomuuden peruste</Label><Input id="tuote-pricing-tax_reason" maxLength={1000} disabled={disabled} value={form.tax_reason} onChange={e => set({ ...form, tax_reason: e.target.value })} /></div>}
    </div>
    {c.vat != null && c.gross != null && <dl className="flex flex-wrap gap-x-6 gap-y-2 border-l-4 border-primary bg-muted/40 p-3 text-sm">
      <div><dt className="text-muted-foreground">ALV euroina</dt><dd className="font-semibold tabular-nums">{centsText(c.vat)}</dd></div>
      <div><dt className="text-muted-foreground">Hinta ALV:n kanssa</dt><dd className="font-semibold tabular-nums">{centsText(c.gross)}</dd></div>
    </dl>}
    <div className="grid gap-3 sm:grid-cols-2">
      {field('fixed_cents')}{field('variable_cents')}{field('planned_count')}{field('max_count')}{field('target_bps')}
      <div className="space-y-1"><Label htmlFor="tuote-pricing-note">Laskelman huomio</Label><Textarea id="tuote-pricing-note" rows={2} maxLength={1000} disabled={disabled} value={form.note} onChange={e => set({ ...form, note: e.target.value })} /></div>
    </div>
    <p className="text-xs text-muted-foreground">Kustannuksiin sisällytetään vähennyskelvoton ALV. Vähennettävä ALV jätetään pois. Arvio ei sisällä kuluja, joita ei ole syötetty.</p>
    <div aria-live="polite" className="space-y-2 border-l-4 border-primary bg-muted/40 p-3 text-sm">
      {errors.length ? <ul className="list-inside list-disc text-destructive">{errors.map(e => <li key={e.key}>{e.label}</li>)}</ul> : c.missing.length ? <p className="text-muted-foreground">Laskelmasta puuttuu: {c.missing.join(', ')}.</p> : <>
        <p className="font-semibold">{c.impossible ? 'Nollakatetta ei saavuteta näillä lähtöarvoilla.' : p.unit === 'participant' ? `Nollakatteen raja: ${c.minimum?.toLocaleString('fi-FI')} osallistujaa` : c.unlimited ? 'Ryhmäkohtainen hinta kattaa syötetyt kustannukset kaikilla osallistujamäärillä.' : `Kustannusten puolesta kannattava enintään ${c.maximum?.toLocaleString('fi-FI')} osallistujalla.`}</p>
        {p.unit === 'participant' && p.target_bps != null && <p>{c.targetImpossible ? 'Tavoitekatetta ei saavuteta näillä lähtöarvoilla.' : `Tavoitekatteen raja: ${c.targetMinimum?.toLocaleString('fi-FI')} osallistujaa`}</p>}
        {c.revenue != null && c.costs != null && c.margin != null ? <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div><dt className="text-muted-foreground">Myynti ilman ALV:tä</dt><dd className="font-semibold tabular-nums">{centsText(c.revenue)}</dd></div>
          <div><dt className="text-muted-foreground">Kustannukset</dt><dd className="font-semibold tabular-nums">{centsText(c.costs)}</dd></div>
          <div><dt className="text-muted-foreground">Kate</dt><dd className={`font-semibold tabular-nums ${c.margin < 0 ? 'text-destructive' : ''}`}>{centsText(c.margin)}</dd></div>
          <div><dt className="text-muted-foreground">Kateprosentti</dt><dd className="font-semibold tabular-nums">{c.percent == null ? 'Ei laskettavissa' : `${c.percent.toLocaleString('fi-FI', { maximumFractionDigits: 2 })} %`}</dd></div>
        </dl> : <p className="text-muted-foreground">Toteutuksen kate: täytä suunniteltu osallistujamäärä.</p>}
        {c.warnings.map(w => <p key={w} className="font-medium text-destructive">{w}</p>)}
      </>}
    </div>
  </section>;
}
