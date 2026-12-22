import { AlertTriangle, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { leadHref } from '@/lib/customerRegister';
import { projectConflictReason } from '@/lib/projectConflicts';
import type { WorkLead } from '@/lib/projectImport';

export function ProjectConflictNotice({ no, candidates, label }: { no: string; candidates: WorkLead[]; label: (id: string) => string }) {
  if (!candidates.length) return null;
  return <div className="rounded-lg border border-l-4 border-destructive/40 border-l-destructive bg-destructive/5 p-3 text-sm">
    <Badge variant="destructive" className="h-auto whitespace-normal"><AlertTriangle aria-hidden="true" className="mr-1 h-4 w-4 shrink-0" />Mahdollinen päällekkäisyys</Badge>
    <p className="mt-2">Severa {no} saattaa olla kirjattu myös Työtilaan. Tarkista ennen jatkokäsittelyä; mitään ei yhdistetä automaattisesti.</p>
    <ul className="mt-2 space-y-2">{candidates.map(l => <li key={l.id} className="space-y-1">
      <p className="text-xs text-muted-foreground">{projectConflictReason(no, l.project_number!)}</p>
      <Button asChild size="sm" variant="outline" className="h-auto max-w-full whitespace-normal break-words py-2 text-left"><Link to={leadHref(l.id)}>Vertaa: Severa {no} ↔ {label(l.id)}<ArrowUpRight aria-hidden="true" className="ml-2 h-4 w-4 shrink-0" /></Link></Button>
    </li>)}</ul>
  </div>;
}