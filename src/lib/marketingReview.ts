/** Aggregates sent to the review assistant. Only counts and cleaned labels: no visitor, lead or customer data. */
export type ReviewFigures = {
  service_label: string; days: number;
  sessions: number; views: number; leads: number; new_leads: number; won: number;
  funnel: { step: string; count: number }[];
  channels: { name: string; sessions: number; leads: number }[];
  paid: { available: boolean; meta_spend: number; google_spend: number; meta_leads: number; google_leads: number };
  gaps: string[];
};
/** Channel names come from visitors' links, so they are reduced to plain words before they reach a model. */
export const cleanLabel = (value: string, max = 40) => value.replace(/[^\p{L}\p{N} .\-_/()+&]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max) || 'Tuntematon';
const int = (n: number) => (Number.isFinite(n) && n > 0 ? Math.round(n) : 0);
const eur = (n: number) => (Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0);

export const MIN_SESSIONS = 30;
export const MIN_LEADS = 3;
/** What the figures cannot support; shown to the user and given to the assistant so it does not over-read small numbers. */
export function reviewGaps(f: Pick<ReviewFigures, 'sessions' | 'leads' | 'paid' | 'days'>): string[] {
  const gaps: string[] = [];
  if (f.sessions < MIN_SESSIONS) gaps.push(`Käyntejä on vain ${f.sessions}; kanavien vertailu ei ole luotettava alle ${MIN_SESSIONS} käynnillä.`);
  if (f.leads < MIN_LEADS) gaps.push(`Yhteydenottoja on vain ${f.leads}; konversioista ei voi tehdä johtopäätöksiä alle ${MIN_LEADS} yhteydenotolla.`);
  if (!f.paid.available) gaps.push('Mainoskulut eivät ole saatavilla kaikilta alustoilta; mainonnan kannattavuutta ei voi arvioida.');
  if (f.days < 7) gaps.push('Jakso on alle viikon; viikonpäivien vaihtelu voi vääristää lukuja.');
  return gaps;
}
export function reviewFigures(input: {
  serviceLabel: string; days: number; sessions: number; views: number; leads: number; newLeads: number; won: number;
  funnel: [string, number][]; channels: { name: string; sessions: number; leads: number }[];
  paid: { available: boolean; metaSpend: number; googleSpend: number; metaLeads: number; googleLeads: number };
}): ReviewFigures {
  const merged = new Map<string, { name: string; sessions: number; leads: number }>();
  for (const c of input.channels) { const name = cleanLabel(c.name); const m = merged.get(name) ?? { name, sessions: 0, leads: 0 }; m.sessions += int(c.sessions); m.leads += int(c.leads); merged.set(name, m); }
  const base = {
    service_label: cleanLabel(input.serviceLabel, 60), days: Math.min(366, Math.max(1, int(input.days))),
    sessions: int(input.sessions), views: int(input.views), leads: int(input.leads), new_leads: int(input.newLeads), won: int(input.won),
    funnel: input.funnel.slice(0, 8).map(([step, count]) => ({ step: cleanLabel(step, 80), count: int(count) })),
    channels: [...merged.values()].sort((a, b) => b.sessions - a.sessions || b.leads - a.leads).slice(0, 12),
    paid: { available: input.paid.available, meta_spend: input.paid.available ? eur(input.paid.metaSpend) : 0, google_spend: input.paid.available ? eur(input.paid.googleSpend) : 0, meta_leads: int(input.paid.metaLeads), google_leads: int(input.paid.googleLeads) },
  };
  return { ...base, gaps: reviewGaps(base) };
}
