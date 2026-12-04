import type { LucideIcon } from 'lucide-react';
import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

export type RowAction = { key: string; label: string; icon?: LucideIcon; onSelect: () => void; /** Why the action is unavailable; shown under the label. */ blocked?: string | null; destructive?: boolean };

/** Shared three-dot menu of a row or card: every edit, copy and delete tool of the workspace opens from here. */
export function RowActions({ label, actions, className = '' }: { label: string; actions: RowAction[]; className?: string }) {
  if (!actions.length) return null;
  return <DropdownMenu>
    <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className={`h-8 w-8 shrink-0 ${className}`} aria-label={`Toiminnot: ${label}`} onClick={e => e.stopPropagation()}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-64" onClick={e => e.stopPropagation()}>
      {actions.map(a => <DropdownMenuItem key={a.key} disabled={!!a.blocked} onSelect={a.onSelect} className={`items-start ${a.destructive && !a.blocked ? 'text-destructive focus:text-destructive' : ''}`}>
        {a.icon && <a.icon className="mr-2 mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
        <span className="min-w-0"><span className="block">{a.label}</span>{a.blocked && <span className="block whitespace-normal text-xs font-normal">{a.blocked}</span>}</span>
      </DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>;
}
