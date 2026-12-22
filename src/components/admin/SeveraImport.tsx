import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import type { CustomerData } from '@/lib/customerRegister';
import { CustomerImport } from './CustomerImport';
import { ProjectImport } from './ProjectImport';

/** Admin-only Severa imports: customers (unchanged) and projects. The tab lives in the URL. */
export function SeveraImport({ data, onSaved }: { data: CustomerData; onSaved: () => void }) {
  const [params, setParams] = useSearchParams();
  const projects = params.get('tuonti') === 'projektit';
  const go = (v: string) => setParams(prev => { const n = new URLSearchParams(prev); if (v) n.set('tuonti', v); else n.delete('tuonti'); return n; }, { replace: true });
  return <div className="space-y-5">
    <nav aria-label="Tuotava aineisto" className="flex flex-wrap gap-2">
      <Button size="sm" variant={projects ? 'outline' : 'secondary'} aria-pressed={!projects} onClick={() => go('')}>Asiakkaat</Button>
      <Button size="sm" variant={projects ? 'secondary' : 'outline'} aria-pressed={projects} onClick={() => go('projektit')}>Projektit</Button>
    </nav>
    {projects ? <ProjectImport data={data} onSaved={onSaved} /> : <CustomerImport data={data} onSaved={onSaved} />}
  </div>;
}
