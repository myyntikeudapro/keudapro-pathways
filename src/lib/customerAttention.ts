import { leadHref, shortDate, customerProjectLabel, type CustomerRecord } from './customerRegister';
import { customerTaskHref } from './customerTasks';

/** Navigation only: an action opens the form or the sales card, it never saves anything. */
export type AttentionAction = { kind: 'edit'; field: 'owner' | 'businessId'; label: string } | { kind: 'link'; href: string; label: string };
export type AttentionItem = { key: string; why: string; fix: string; action: AttentionAction };
type Input = Pick<CustomerRecord, 'organization' | 'indirectLeads' | 'conflictLeads' | 'contactMismatchLeads' | 'overdue' | 'noNext' | 'leads' | 'offers'> & Partial<Pick<CustomerRecord, 'customerOverdue'>>;

const fixHref = (leadId: string, field: string) => `${leadHref(leadId)}&kortti=yhteenveto&korjaa=${field}`;

/**
 * Every reason a customer is counted in "Huomiota vaativat", with the correction it needs.
 * Non-empty exactly when needsAttention(record) is true, so the figure, the list and the card agree.
 */
export function attentionItems(r: Input): AttentionItem[] {
  const items: AttentionItem[] = [];
  if (!r.organization.business_id?.trim()) items.push({ key: 'business-id', why: 'Y-tunnus puuttuu', fix: 'Lisää Y-tunnus, jotta asiakas tunnistetaan tarjouksissa, tilauksissa ja laskutuksessa.', action: { kind: 'edit', field: 'businessId', label: 'Lisää Y-tunnus' } });
  if (!r.organization.owner_id) items.push({ key: 'owner', why: 'Asiakkuusvastaava puuttuu', fix: 'Valitse, kuka vastaa tästä asiakkuudesta.', action: { kind: 'edit', field: 'owner', label: 'Valitse asiakkuusvastaava' } });
  for (const t of r.overdue) items.push({ key: `task-${t.id}`, why: `Tehtävä ”${t.title}” on myöhässä (määräaika ${shortDate(t.due_at)})${r.leads.find(l => l.id === t.lead_id)?.project_number ? ` · ${customerProjectLabel(r, t.lead_id)}` : ''}`, fix: 'Tee tehtävä ja merkitse se valmiiksi, tai sovi uusi määräaika.', action: { kind: 'link', href: leadHref(t.lead_id), label: 'Avaa tehtävä' } });
  for (const t of r.customerOverdue ?? []) items.push({ key: `ctask-${t.id}`, why: `Asiakkuustehtävä ”${t.title}” on myöhässä (määräaika ${shortDate(t.due_at)})`, fix: 'Tee tehtävä ja merkitse se valmiiksi, tai sovi uusi määräaika.', action: { kind: 'link', href: customerTaskHref(r.organization.id, t.id), label: 'Avaa tehtävä' } });
  for (const l of r.noNext) items.push({ key: `next-${l.id}`, why: `Avoimella myyntityöllä ”${customerProjectLabel({ leads: [...r.leads, l], offers: r.offers }, l.id)}” ei ole sovittua jatkotoimea`, fix: 'Lisää seuraava tehtävä ja määräaika, tai sulje myyntityö, jos se ei etene.', action: { kind: 'link', href: fixHref(l.id, 'task-title'), label: 'Sovi jatkotoimi' } });
  for (const l of r.indirectLeads) items.push({ key: `link-${l.id}`, why: `Yhteydenottoa ”${customerProjectLabel({ leads: [...r.leads, l], offers: r.offers }, l.id)}” ei ole liitetty tähän asiakkaaseen`, fix: 'Sen tarjous tai tilaus on jo tällä asiakkaalla. Vahvista liitos myyntikortilla.', action: { kind: 'link', href: fixHref(l.id, 'customer-link'), label: 'Liitä asiakkaaseen' } });
  for (const l of r.conflictLeads) items.push({ key: `conflict-${l.id}`, why: `Yhteydenotto ”${customerProjectLabel({ leads: [...r.leads, l], offers: r.offers }, l.id)}” on liitetty eri asiakkaaseen kuin sen sopimus`, fix: 'Tarkista myyntikortilta, kumpi asiakas on oikea.', action: { kind: 'link', href: leadHref(l.id), label: 'Avaa myyntikortti' } });
  for (const l of r.contactMismatchLeads) items.push({ key: `contact-${l.id}`, why: `Yhteydenoton ”${customerProjectLabel({ leads: [...r.leads, l], offers: r.offers }, l.id)}” yhteyshenkilö ei kuulu tälle asiakkaalle`, fix: 'Valitse myyntikortilla tämän asiakkaan yhteyshenkilö.', action: { kind: 'link', href: leadHref(l.id), label: 'Tarkista yhteyshenkilö' } });
  return items;
}
