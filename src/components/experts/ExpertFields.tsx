import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { COMMON_LANGUAGES, groupIndustries, LEVEL_LABEL, MODES, MODE_LABEL, type ExpertForm } from '@/lib/expertNetwork';

type Props = { value: ExpertForm; onChange: (next: ExpertForm) => void; idPrefix: string };
const toggle = (list: string[], item: string, on: boolean) => on ? [...new Set([...list, item])] : list.filter(x => x !== item);
const select = 'h-10 rounded-md border border-input bg-background px-3 text-sm';

function Text({ id, label, hint, value, onChange, max, type = 'text', required, readOnly }: { id: string; label: string; hint?: string; value: string; onChange?: (v: string) => void; max: number; type?: string; required?: boolean; readOnly?: boolean }) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}{required ? ' *' : ''}</Label><Input id={id} type={type} required={required} readOnly={readOnly} maxLength={max} value={value} onChange={e => onChange?.(e.target.value)} aria-describedby={hint ? `${id}-hint` : undefined} />{hint && <p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p>}</div>;
}
function Long({ id, label, hint, value, onChange, max }: { id: string; label: string; hint: string; value: string; onChange: (v: string) => void; max: number }) {
  return <div className="space-y-1.5"><Label htmlFor={id}>{label}</Label><Textarea id={id} rows={3} maxLength={max} value={value} onChange={e => onChange(e.target.value)} aria-describedby={`${id}-hint`} /><p id={`${id}-hint`} className="text-xs text-muted-foreground">{hint}</p></div>;
}

/** Basic details, delivery and capacity. `staff` adds the fields only KeudaPRO decides (type, email). */
export function ExpertBasicFields({ value, onChange, idPrefix, staff }: Props & { staff?: boolean }) {
  const set = <K extends keyof ExpertForm>(key: K, v: ExpertForm[K]) => onChange({ ...value, [key]: v });
  const others = value.languages.filter(l => !COMMON_LANGUAGES.includes(l));
  return <div className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2">
      <Text id={`${idPrefix}-name`} label="Nimi" required max={200} value={value.name} onChange={v => set('name', v)} />
      <Text id={`${idPrefix}-email`} label="Sähköposti" type="email" max={254} value={value.email} readOnly={!staff} onChange={v => set('email', v)} hint={staff ? undefined : 'Sähköposti on kirjautumistunnuksesi.'} />
      <Text id={`${idPrefix}-phone`} label="Puhelin" type="tel" max={50} value={value.phone} onChange={v => set('phone', v)} />
      <Text id={`${idPrefix}-org`} label="Yritys tai yhteistyöorganisaatio" max={200} value={value.organization} onChange={v => set('organization', v)} hint="Esimerkiksi oma yritys, jonka kautta laskutat." />
      <Text id={`${idPrefix}-region`} label="Alueet, joilla toimit" max={200} value={value.region} onChange={v => set('region', v)} hint="Esimerkiksi Uusimaa, Pirkanmaa tai koko Suomi." />
      {staff && <div className="space-y-1.5"><Label htmlFor={`${idPrefix}-kind`}>Asiantuntijatyyppi</Label><select id={`${idPrefix}-kind`} className={`${select} w-full`} value={value.kind} onChange={e => set('kind', e.target.value)}><option value="ulkoinen">Ulkoinen</option><option value="sisäinen">Sisäinen</option></select></div>}
    </div>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">Toteutustavat</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{MODES.map(m => <label key={m} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.delivery_modes.includes(m)} onChange={e => set('delivery_modes', toggle(value.delivery_modes, m, e.target.checked))} />{MODE_LABEL[m]}</label>)}</div></fieldset>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">Kielet, joilla koulutat</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{COMMON_LANGUAGES.map(l => <label key={l} className="flex items-center gap-2 text-sm capitalize"><input type="checkbox" checked={value.languages.includes(l)} onChange={e => set('languages', toggle(value.languages, l, e.target.checked))} />{l}</label>)}</div>
      <Text id={`${idPrefix}-langs`} label="Muut kielet" max={200} value={others.join(', ')} hint="Erota pilkulla." onChange={v => set('languages', [...value.languages.filter(l => COMMON_LANGUAGES.includes(l)), ...v.split(',').map(x => x.trimStart().toLocaleLowerCase('fi'))].filter((x, i, a) => x !== '' || i === a.length - 1))} /></fieldset>
    <Long id={`${idPrefix}-capacity`} label="Nykyinen kapasiteetti" max={500} value={value.capacity_note} onChange={v => set('capacity_note', v)} hint="Esimerkiksi montako koulutuspäivää kuukaudessa voit ottaa vastaan." />
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.open_to_work} onChange={e => set('open_to_work', e.target.checked)} />Olen kiinnostunut uusista tehtävistä</label>
  </div>;
}

/** Skill areas with a level, plus experience written as text. No attachments in this phase. */
export function ExpertSkillFields({ value, onChange, idPrefix, skillList, industryList, industryGroups = {} }: Props & { skillList: { id: string; name: string }[]; industryList: string[]; industryGroups?: Record<string, string> }) {
  /* A tag the profile already has stays selectable even after it was taken off the shared list. */
  const industries = groupIndustries([...new Set([...industryList, ...value.industry_tags])], industryGroups);
  const set = <K extends keyof ExpertForm>(key: K, v: ExpertForm[K]) => onChange({ ...value, [key]: v });
  const level = (id: string) => value.skills.find(s => s.skill_id === id)?.level;
  return <div className="space-y-4">
    <fieldset className="space-y-2"><legend className="text-sm font-medium">Osaamisalat</legend>
      {!skillList.length ? <p className="text-sm text-muted-foreground">Osaamisaloja ei ole vielä määritelty. Kuvaa osaamisesi alla kohdassa Erityisosaaminen.</p> : <ul className="grid gap-2 sm:grid-cols-2">{skillList.map(s => { const current = level(s.id); return <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"><label className="flex min-w-0 items-center gap-2 text-sm"><input type="checkbox" checked={!!current} onChange={e => set('skills', e.target.checked ? [...value.skills, { skill_id: s.id, level: 2 }] : value.skills.filter(x => x.skill_id !== s.id))} /><span className="break-words">{s.name}</span></label>{current && <select aria-label={`Taso: ${s.name}`} className="h-8 rounded-md border border-input bg-background px-2 text-xs" value={current} onChange={e => set('skills', value.skills.map(x => x.skill_id === s.id ? { ...x, level: Number(e.target.value) } : x))}>{[1, 2, 3].map(l => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}</select>}</li>; })}</ul>}
    </fieldset>
    <Long id={`${idPrefix}-specialties`} label="Erityisosaaminen" max={2000} value={value.specialties} onChange={v => set('specialties', v)} hint="Aiheet, menetelmät ja työkalut, joissa olet vahvimmillasi." />
    <Long id={`${idPrefix}-qualifications`} label="Tutkinnot ja pätevyydet" max={3000} value={value.qualifications} onChange={v => set('qualifications', v)} hint="Vapaa kuvaus tutkinnoista ja pätevyyksistä. Todistukset ja palvelukohtainen näyttö lisätään kohdassa Osaamisnäyttö." />
    <Long id={`${idPrefix}-experience`} label="Koulutus- ja valmennuskokemus" max={3000} value={value.experience} onChange={v => set('experience', v)} hint="Millaisia koulutuksia tai valmennuksia olet toteuttanut ja kuinka kauan." />
    <fieldset className="space-y-2"><legend className="text-sm font-medium">Toimialat</legend>
      {!industries.length ? <p className="text-sm text-muted-foreground">Toimialoja ei ole vielä määritelty.</p> : <div className="space-y-3">{industries.map(g => <div key={g.group} role="group" aria-label={g.group}><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.group}</p><div className="flex flex-wrap gap-x-5 gap-y-2">{g.names.map(name => <label key={name} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.industry_tags.includes(name)} onChange={e => set('industry_tags', toggle(value.industry_tags, name, e.target.checked))} />{name}</label>)}</div></div>)}</div>}
      <p className="text-xs text-muted-foreground">Valitse toimialat, jotka tunnet käytännössä. Voit tarkentaa kokemustasi alla.</p></fieldset>
    <Long id={`${idPrefix}-industries`} label="Toimialakokemuksen kuvaus" max={1000} value={value.industries} onChange={v => set('industries', v)} hint="Kuvaa lyhyesti, millaista kokemusta sinulla on valituilta ja muilta toimialoilta." />
    <Long id={`${idPrefix}-audiences`} label="Kohderyhmät" max={1000} value={value.audiences} onChange={v => set('audiences', v)} hint="Esimerkiksi esihenkilöt, työnhakijat tai tuotannon työntekijät." />
  </div>;
}
export const cleanForm = (f: ExpertForm): ExpertForm => ({ ...f, languages: f.languages.map(l => l.trim()).filter(Boolean) });
