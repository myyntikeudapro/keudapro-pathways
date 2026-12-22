import { Link } from 'react-router-dom';
import { contactHref } from '@/lib/contactRegister';

/** Names the contacts that cannot be chosen for sales work, an offer or an order because their email is missing, with the place to fix it. */
export function NoEmailContacts({ contacts }: { contacts: { id: string; name: string; email?: string | null }[] }) {
  const missing = contacts.filter(c => !c.email?.trim());
  if (!missing.length) return null;
  return <p className="text-xs text-muted-foreground">Tarjous ja tilaus vaativat yhteyshenkilöltä sähköpostin, joten näitä henkilöitä ei voi valita ennen kuin osoite on lisätty: {missing.map((c, i) => <span key={c.id}>{i > 0 && ', '}<Link className="font-medium text-primary underline" to={contactHref(c.id)} target="_blank" rel="noopener noreferrer">{c.name} – lisää sähköposti</Link></span>)}.</p>;
}
