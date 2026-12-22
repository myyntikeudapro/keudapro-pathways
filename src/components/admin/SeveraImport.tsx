import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import type { CustomerData } from '@/lib/customerRegister';
import { CustomerImport } from './CustomerImport';
import { ProjectImport } from './ProjectImport';
import { ContactImport } from './ContactImport';

/** Admin-only Severa imports: customers (unchanged), contact persons and projects. The tab lives in the URL. */
export function SeveraImport({ data, onSaved }: { data: CustomerData; onSaved: () => void }) {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tuonti') === 'projektit' ? 'projektit' : params.get('tuonti') === 'yhteyshenkilot' ? 'yhteyshenkilot' : '';
  const go = (v: string) => setParams(prev => { const n = new URLSearchParams(prev); if (v) n.set('tuonti', v); else n.delete('tuonti'); return n; }, { replace: true });
  return <div className="space-y-5">
    <nav aria-label="Tuotava aineisto" className="flex flex-wrap gap-2">
      {([['', 'Asiakkaat'], ['yhteyshenkilot', 'Yhteyshenkilöt'], ['projektit', 'Projektit']] as const).map(([id, label]) => <Button key={id} size="sm" variant={tab === id ? 'secondary' : 'outline'} aria-pressed={tab === id} onClick={() => go(id)}>{label}</Button>)}
    </nav>
    {tab === 'projektit' ? <ProjectImport data={data} onSaved={onSaved} /> : tab === 'yhteyshenkilot' ? <ContactImport data={data} onSaved={onSaved} /> : <CustomerImport data={data} onSaved={onSaved} />}
  </div>;
}
