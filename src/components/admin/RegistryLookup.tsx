import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Building2, Check, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { registryAddress, registryErrorText, registryByBusinessId, registryLookupTerm, searchRegistry, type RegistryCompany } from '@/lib/ytj';
import type { OrganizationCandidate } from '@/lib/customerLink';
import { shortDate, type Organization } from '@/lib/customerRegister';

/** The register search term for a form being typed: follows name / business ID after a short pause, so the lookup needs no button. */
export function useAutoLookup(name: string, businessId: string, on = true) {
  const term = on ? registryLookupTerm(name, businessId) : '';
  const [shown, setShown] = useState(term);
  useEffect(() => { const t = window.setTimeout(() => setShown(term), 500); return () => window.clearTimeout(t); }, [term]);
  return shown;
}

export function RegistryFacts({ c }: { c: RegistryCompany }) {
  return <div className="min-w-0 text-sm">
    <p className="break-words font-medium">{c.name} <span className="font-normal text-muted-foreground">· {c.businessId}</span></p>
    <p className="break-words text-xs text-muted-foreground">{[c.companyForm, registryAddress(c), c.businessLine].filter(Boolean).join(' · ') || 'Osoitetta ei ole rekisterissä'}</p>
    {!c.active && <p className="mt-1 flex items-center gap-1 text-xs font-medium text-destructive"><AlertTriangle className="h-3 w-3" />{c.status}</p>}
  </div>;
}

/**
 * Official register results for a search term. A company already in the customer register (same business ID)
 * is offered as that customer, never as a new one, so the same company cannot be created twice.
 */
export function RegistryResults({ query, known, selected, onPick, onPickExisting, labels }: {
  query: string; known: OrganizationCandidate[]; selected?: string | null;
  labels?: { pick?: string; picked?: string; existing?: string };
  onPick: (c: RegistryCompany) => void; onPickExisting: (c: OrganizationCandidate) => void;
}) {
  const q = useQuery({ queryKey: ['ytj_search', query], enabled: query.trim().length >= 3, staleTime: 5 * 60_000, retry: false, queryFn: () => searchRegistry(query) });
  if (query.trim().length < 3) return null;
  return <section aria-label="Virallinen yritysrekisteri" className="space-y-1">
    <p className="text-xs font-medium text-muted-foreground">Virallinen yritysrekisteri (PRH / YTJ)</p>
    {q.isFetching && <p role="status" className="text-xs text-muted-foreground"><Loader2 className="mr-1 inline h-3 w-3 animate-spin" />Haetaan virallisesta rekisteristä…</p>}
    {q.isError && <p role="alert" className="text-xs text-destructive">{registryErrorText(q.error)}</p>}
    {q.isSuccess && (q.data.length === 0
      ? <p className="text-xs text-muted-foreground">Ei osumia virallisessa rekisterissä. Kokeile Y-tunnusta tai yrityksen virallista nimeä.</p>
      : <ul className="divide-y rounded-md border">{q.data.map(c => {
        const existing = known.find(k => k.business_id === c.businessId);
        const isSel = selected === c.businessId;
        return <li key={c.businessId} className={`flex flex-wrap items-center justify-between gap-2 p-2 ${isSel ? 'bg-muted' : ''}`}>
          <RegistryFacts c={c} />
          {existing
            ? <Button type="button" size="sm" variant="outline" onClick={() => onPickExisting(existing)}><Check className="mr-1 h-4 w-4" />{labels?.existing ?? 'Jo asiakas – valitse'}</Button>
            : <Button type="button" size="sm" variant={isSel ? 'secondary' : 'outline'} aria-pressed={isSel} onClick={() => onPick(c)}><Building2 className="mr-1 h-4 w-4" />{isSel ? labels?.picked ?? 'Valittu uudeksi asiakkaaksi' : labels?.pick ?? 'Perusta uusi asiakas'}</Button>}
        </li>;
      })}</ul>)}
  </section>;
}

/** Stored registry snapshot on the customer card; refreshing re-fetches on the server by the stored business ID. */
export function RegistryInfo({ organization: o, onSaved }: { organization: Organization; onSaved?: () => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    if (!o.business_id) return;
    setBusy(true);
    try {
      await registryByBusinessId(o.business_id, o.id);
      await qc.invalidateQueries({ queryKey: ['customer_register'] });
      toast.success('Viralliset tiedot päivitetty yritysrekisteristä.');
      onSaved?.();
    } catch (e) { toast.error(registryErrorText(e)); } finally { setBusy(false); }
  };
  const address = registryAddress({ street: o.registry_street, postalCode: o.registry_postal_code, city: o.registry_city });
  return <section aria-label="Viralliset yritystiedot" className="space-y-1 text-sm">
    {o.registry_checked_at ? <>
      <p className="break-words">{address || 'Osoitetta ei ole rekisterissä'}{o.registry_company_form ? ` · ${o.registry_company_form}` : ''}{o.registry_business_line ? ` · ${o.registry_business_line}` : ''}</p>
      {o.registry_name && o.registry_name !== o.name && <p className="text-xs text-muted-foreground">Virallinen nimi rekisterissä: {o.registry_name}</p>}
      <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {o.registry_status && o.registry_status !== 'Rekisterissä' ? <Badge variant="destructive">{o.registry_status}</Badge> : <span>Rekisterissä</span>}
        <span>· YTJ tarkistettu {shortDate(o.registry_checked_at)}</span>
        {o.registry_website && <a className="text-primary underline" href={/^https?:/i.test(o.registry_website) ? o.registry_website : `https://${o.registry_website}`} target="_blank" rel="noopener noreferrer">{o.registry_website}</a>}
      </p>
    </> : <p className="text-xs text-muted-foreground">{o.business_id ? 'Virallisia osoite- ja yritystietoja ei ole vielä haettu.' : 'Viralliset tiedot haetaan, kun asiakkaalle on tallennettu Y-tunnus.'}</p>}
    {o.business_id && <Button type="button" variant="outline" size="sm" onClick={refresh} disabled={busy}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}{o.registry_checked_at ? 'Päivitä YTJ-tiedot' : 'Hae viralliset tiedot (YTJ)'}</Button>}
  </section>;
}
