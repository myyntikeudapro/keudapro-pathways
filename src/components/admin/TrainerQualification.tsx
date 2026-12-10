import { ExternalLink } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fiDate } from '@/lib/expertNetwork';
import { fitLink } from '@/lib/expertRequirementsData';
import { CUSTOMER_LABEL, NOT_ASSESSED, OWN_LABEL, REQUIREMENT_LABEL, summaryShort, type Summary } from '@/lib/trainerQualification';
import type { TrainerQualification } from '@/lib/trainerQualificationData';

const field = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';
const good = 'border-ws-ok/50 bg-ws-ok-light', warn = 'border-ws-warn/50 bg-ws-warn-light', bad = 'border-destructive/50 text-destructive', plain = '';
const reqTone = { täyttyy: good, avoin: warn, 'ei täyty': bad, arvio: warn, 'ei vaatimuksia': plain } as const;
const decisionTone = { hyväksytty: good, ehdollinen: warn, hylätty: bad, 'ei kirjattu': plain, puuttuu: warn, 'ei vaadita': plain } as const;

/** Which service, contract and role the trainers of one training are read against. A view selection kept in the address: nothing is saved. */
export function QualificationScope({ q, id }: { q: TrainerQualification; id: string }) {
  if (!q.on) return null;
  const { scope } = q;
  return <section data-qualification="scope" aria-label="Pätevyysarvion rajaus" className="space-y-2 rounded-md border bg-muted/30 p-3">
    <h4 className="text-sm font-semibold">Pätevyystiedot: mitä vasten arvioidaan</h4>
    {q.failed ? <p role="alert" className="text-sm text-destructive">{NOT_ASSESSED.latausvirhe}</p> : <>
      <div className="grid gap-2 sm:grid-cols-3">
        <div><label htmlFor={`${id}-card`} className="text-xs font-medium text-muted-foreground">Arvioitava palvelu</label><select id={`${id}-card`} className={field} value={scope.cardId ?? ''} onChange={e => q.setScope({ cardId: e.target.value || null, contractId: null, role: null })}><option value="">Valitse arvioitava palvelu</option>{q.cards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div><label htmlFor={`${id}-contract`} className="text-xs font-medium text-muted-foreground">Sopimus</label><select id={`${id}-contract`} className={field} disabled={!scope.cardId} value={scope.contractId ?? ''} onChange={e => q.setScope({ ...scope, contractId: e.target.value || null })}><option value="">Ei sopimusta (yleisarvio)</option>{q.contracts.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}</select></div>
        <div><label htmlFor={`${id}-role`} className="text-xs font-medium text-muted-foreground">Palvelukortin rooli</label><select id={`${id}-role`} className={field} disabled={!q.roles.length} value={scope.role ?? ''} onChange={e => q.setScope({ ...scope, role: e.target.value || null })}><option value="">Valitse rooli</option>{q.roles.map(r => <option key={r} value={r}>{r}</option>)}</select></div>
      </div>
      <p className="text-xs text-muted-foreground">
        {!scope.cardId ? (scope.matches > 1 ? 'Koulutukseen sopii useita palveluja. Valitse arvioitava palvelu itse.' : 'Koulutuksella ei ole yksiselitteistä palveluyhteyttä. Valitse arvioitava palvelu itse.')
          : !q.version ? NOT_ASSESSED['ei julkaistua versiota']
          : <>{scope.prefilled ? 'Palvelu on esitäytetty koulutuksen toteutuspohjan perusteella. ' : ''}Vaatimusversio {q.version.version}. {scope.contractId ? 'Sopimuksen tarkennukset on huomioitu.' : 'Yleisarvio: sopimuskohtaisia tarkennuksia ei arvioitu.'} Vertailupäivä {fiDate(q.today)}.</>}
        {' '}Tieto on ohjaava: se ei estä valintaa eikä tee päätöksiä. Koulutuksen rooli (vastuukouluttaja, apukouluttaja) ei määrää palvelukortin roolia.
      </p></>}
  </section>;
}

/** Three separate facts about one named person, with what is open and a link to the same comparison in the expert network. */
export function QualificationSummary({ q, person, day, compact = false }: { q: TrainerQualification; person: string | null | undefined; day?: string; compact?: boolean }) {
  if (!q.on || !person) return null;
  const s: Summary = q.summary(person, day);
  if (s.state !== 'ok') return compact && (s.state === 'ei palvelua' || s.state === 'ei roolia' || s.state === 'ladataan') ? null : <p data-qualification={s.state} role={s.state === 'latausvirhe' ? 'alert' : undefined} className={`w-full text-xs ${s.state === 'latausvirhe' ? 'text-destructive' : 'text-muted-foreground'}`}>{NOT_ASSESSED[s.state]}</p>;
  const link = fitLink({ card: q.scope.cardId!, role: q.scope.role!, contract: q.scope.contractId, expert: s.expertId });
  return <div data-qualification="ok" className="w-full space-y-1 text-xs">
    <div className="flex flex-wrap items-center gap-1.5">
      <Badge variant="outline" className={reqTone[s.requirements]}>Vaatimukset: {REQUIREMENT_LABEL[s.requirements]}</Badge>
      <Badge variant="outline" className={decisionTone[s.own]}>KeudaPROn päätös: {OWN_LABEL(s.own)}</Badge>
      <Badge variant="outline" className={decisionTone[s.customer]}>Tilaajan päätös: {CUSTOMER_LABEL(s.customer)}</Badge>
      <Button asChild variant="link" size="sm" className="h-auto p-0 text-xs"><a href={link} target="_blank" rel="noopener noreferrer">Avaa arvio<ExternalLink className="ml-1 h-3 w-3" aria-hidden /></a></Button>
    </div>
    {!compact && s.open.length > 0 && <ul className="list-disc pl-4 text-muted-foreground" aria-label="Avoimet pakolliset vaatimukset">{s.open.map(o => <li key={o} className="break-words">{o}</li>)}</ul>}
    {!compact && s.conditions.map(c => <p key={c} className="break-words"><span className="font-medium">Ehdot.</span> {c}</p>)}
    {(s.validity.length > 0 || day || !compact) && <p className="text-muted-foreground">{[...s.validity, `${day ? 'Arvioitu koulutuskerran päivälle' : 'Vertailupäivä'} ${fiDate(s.day)}`, !compact && s.general ? 'sopimuskohtaisia tarkennuksia ei arvioitu' : ''].filter(Boolean).join(' · ')}</p>}
  </div>;
}

/** A menu label with the short reading appended, when there is one. */
export const qualificationOption = (q: TrainerQualification, id: string, label: string, day?: string) => { const short = q.on ? summaryShort(q.summary(id, day)) : ''; return short ? `${label} – ${short}` : label; };
