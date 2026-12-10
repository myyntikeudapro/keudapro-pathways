import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { reqQueries } from '@/lib/expertRequirementsData';
import { addPartnerService, partnerServiceOptions } from '@/lib/partnerServices';

export function PartnerServices({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
  const cards = useQuery(reqQueries.cards);
  const [name, setName] = useState('');
  const options = partnerServiceOptions((cards.data ?? []).map(c => c.name), value);
  const add = () => { onChange(addPartnerService(value, name)); setName(''); };
  return <fieldset className="min-w-0 space-y-3 sm:col-span-2">
    <legend className="mb-2 text-sm font-medium">Palvelut</legend>
    {cards.isPending && <p role="status" className="text-xs text-muted-foreground">Palveluluetteloa haetaan…</p>}
    {cards.isError && <p role="alert" className="text-xs text-destructive">Palvelukortteja ei saatu haettua. Voit valita peruspalvelun tai lisätä palvelun nimellä.</p>}
    <div className="grid gap-2 sm:grid-cols-2">{options.map(service => <label key={service} className="flex min-w-0 items-start gap-2 text-sm">
      <Checkbox className="mt-0.5" checked={value.includes(service)} onCheckedChange={checked => onChange(checked === true ? addPartnerService(value, service) : value.filter(s => s !== service))} />
      <span className="min-w-0 break-words">{service}</span>
    </label>)}</div>
    <div className="flex flex-wrap items-end gap-2"><div className="min-w-0 flex-1 space-y-1"><label htmlFor="partner-new-service" className="text-sm">Muu palvelu</label><Input id="partner-new-service" maxLength={200} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /></div>
      <Button type="button" variant="outline" disabled={!name.trim()} onClick={add}><Plus className="mr-2 h-4 w-4" />Lisää palvelu</Button></div>
  </fieldset>;
}