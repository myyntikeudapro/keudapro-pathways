import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { NO_EMAIL, contactHref, contactLinks } from '@/lib/contactRegister';
import type { CustomerData, CustomerRecord } from '@/lib/customerRegister';

export const CUSTOMER_CONTACT_HEADERS = ['Nimi', 'Sähköposti', 'Puhelin', 'Yksiköt', 'Lähde', 'Muut asiakkaat'];
export const customerContactRows = (data: CustomerData, r: Pick<CustomerRecord, 'contacts' | 'organization'>) => r.contacts.map(c => {
  const l = contactLinks(data, c);
  return [c.name, c.email ?? '', c.phone ?? '', l.units.filter(u => u.organizationId === r.organization.id).map(u => u.name).join(' | '), l.source ?? '', l.organizations.filter(o => o.id !== r.organization.id).map(o => o.name).join(' | ')];
});

/** Contact persons of one customer: own and linked people, each with their units, source and other customers. Read-only; edits stay on the person card. */
export function CustomerContactList({ data, record: r }: { data: CustomerData; record: Pick<CustomerRecord, 'contacts' | 'organization'> }) {
  return <div className="divide-y">{r.contacts.map(c => {
    const l = contactLinks(data, c); const units = l.units.filter(u => u.organizationId === r.organization.id); const others = l.organizations.filter(o => o.id !== r.organization.id);
    return <div key={c.id} data-testid={`customer-contact-${c.id}`} className="flex flex-col gap-2 py-5 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-1">
        <h3 className="break-words text-base"><Link to={`${contactHref(c.id)}?${new URLSearchParams({ paluu: `jono=henkilot&horg=${r.organization.id}` })}`} className="text-primary underline-offset-4 hover:underline">{c.name}</Link>
          {!c.email?.trim() && <Badge variant="outline" className="ml-2 align-middle">{NO_EMAIL}</Badge>}{l.source && <Badge variant="secondary" className="ml-2 align-middle font-normal">Lähde: {l.source}</Badge>}</h3>
        {units.length > 0 && <p className="break-words text-xs text-muted-foreground">Yksikkö: {units.map(u => `${u.name}${u.customerNo ? ` (Severa ${u.customerNo})` : ''}`).join(' · ')}</p>}
        {others.length > 0 && <p className="break-words text-xs text-muted-foreground">Kuuluu myös: {others.map((o, i) => <span key={o.id}>{i > 0 && ' · '}<Link className="text-primary underline" to={`/admin/asiakkaat/${encodeURIComponent(o.id)}?osio=yhteyshenkilot`}>{o.name}</Link></span>)}</p>}
        {!c.email?.trim() && <p className="text-xs text-muted-foreground">Ei kelpaa tarjouksen tai tilauksen yhteyshenkilöksi ennen kuin sähköposti lisätään henkilökortilla.</p>}
      </div>
      <div className="flex flex-wrap gap-4 text-sm">{c.email?.trim() ? <a className="break-all text-primary underline" href={`mailto:${c.email}`} target="_blank" rel="noopener noreferrer">{c.email}</a> : <span className="text-muted-foreground">Sähköposti: Ei tallennettu</span>}{c.phone ? <a className="text-primary underline" href={`tel:${c.phone}`} target="_blank" rel="noopener noreferrer">{c.phone}</a> : <span className="text-muted-foreground">Puhelin: Ei tallennettu</span>}</div>
    </div>; })}</div>;
}
