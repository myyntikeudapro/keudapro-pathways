import { Check, ChevronDown, ChevronUp } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { WorkspaceProgress } from '@/lib/workspaceProgress';

export function ProcessJourney({ progress }: { progress: WorkspaceProgress }) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  return <div className="min-w-0">
    <Button variant="ghost" size="sm" className="mb-1 h-8 px-0 text-xs text-muted-foreground sm:hidden" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(v => !v)}>
      {expanded ? 'Piilota vaiheet' : 'Näytä vaiheet'}{expanded ? <ChevronUp className="ml-1 h-4 w-4" /> : <ChevronDown className="ml-1 h-4 w-4" />}
    </Button>
    <ol id={id} aria-label="Prosessin vaiheet" className={`${expanded ? 'grid' : 'hidden'} grid-cols-2 gap-x-3 gap-y-3 sm:grid sm:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]`}>
      {progress.steps.map((s, index) => {
        const current = index === progress.current;
        return <li key={s.key} aria-current={current ? 'step' : undefined} className="min-w-0">
          <div className={`mb-1.5 h-1 rounded-full ${current ? 'bg-keuda-blue' : s.done ? 'bg-primary' : 'bg-border'}`} />
          <div className={`flex items-start gap-1.5 text-xs ${current ? 'font-bold text-keuda-blue' : s.done ? 'text-foreground' : 'text-muted-foreground'}`}>
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${current ? 'border-keuda-blue bg-keuda-blue text-primary-foreground' : s.done ? 'border-primary/30 bg-primary/10 text-primary' : 'border-border'}`}>
              {s.done && !current ? <Check className="h-3 w-3" aria-hidden="true" /> : index + 1}
            </span>
            <span className="min-w-0 break-words pt-0.5">{s.label}<span className="sr-only">{current ? ', nykyinen vaihe' : s.done ? ', valmis' : ', tekemättä'}</span></span>
          </div>
        </li>;
      })}
    </ol>
  </div>;
}