import { useMemo, useState } from 'react';
import { ChevronDown, ClipboardList, FileText, Plus, Search, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { OfferImportDialog } from './OfferImportDialog';
import { NewSalesWorkForm } from './NewSalesWorkForm';
import type { Lead, TeamMember } from '@/lib/crm';
import { unlinkedLeads } from '@/lib/customerRegister';

const isOpen = (l: Lead) => !['koulutukseen', 'ei jatkoon'].includes(l.status);

/** Severan "Lisää myyntityö" + "Lisää uusi" -valikko: päätoiminnot näkyvät myynnin kaikilla välilehdillä. */
export function SalesActionBar({ leads, team, me, service, onSaved, onOpenLead }: { leads: Lead[]; team: TeamMember[]; me: string; service: string; onSaved: () => void; onOpenLead: (id: string, extra?: Record<string, string>) => void }) {
  const [dialog, setDialog] = useState<null | 'work' | 'offer' | 'task' | 'import'>(null);
  return <div className="flex flex-wrap items-center gap-2">
    <Button variant="secondary" onClick={() => setDialog('work')} className="h-10 font-semibold"><Plus className="mr-2 h-4 w-4" />Lisää myyntityö</Button>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button variant="outline" className="h-10 text-foreground">Lisää uusi<ChevronDown className="ml-2 h-4 w-4" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Lisää uusi</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => setDialog('work')}><Plus className="mr-2 h-4 w-4" />Myyntityö</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setDialog('offer')}><FileText className="mr-2 h-4 w-4" />Tarjous</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setDialog('task')}><ClipboardList className="mr-2 h-4 w-4" />Tehtävä</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setDialog('import')}><Sparkles className="mr-2 h-4 w-4" />Tuo tarjous tai keskustelu</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    <Dialog open={dialog === 'work'} onOpenChange={o => !o && setDialog(null)}>
      <DialogContent className="ws-dialog ws-area-sales max-w-xl max-h-[90dvh] overflow-y-auto">
        {dialog === 'work' && <NewSalesWorkForm team={team} me={me} service={service} onCreated={id => { setDialog(null); onSaved(); onOpenLead(id); }} />}
      </DialogContent>
    </Dialog>
    <Dialog open={dialog === 'offer' || dialog === 'task'} onOpenChange={o => !o && setDialog(null)}>
      <DialogContent className="ws-dialog ws-area-sales max-w-lg max-h-[90dvh] overflow-y-auto">
        {(dialog === 'offer' || dialog === 'task') && <PickSalesWork mode={dialog} leads={leads.filter(isOpen)} onPick={id => { const mode = dialog; setDialog(null); onOpenLead(id, mode === 'offer' ? { tehtava: 'offers' } : { kortti: 'yhteenveto' }); }} />}
      </DialogContent>
    </Dialog>
    <OfferImportDialog open={dialog === 'import'} onOpenChange={o => setDialog(o ? 'import' : null)} leads={unlinkedLeads(leads)} onImported={onSaved} />
  </div>;
}

function PickSalesWork({ mode, leads, onPick }: { mode: 'offer' | 'task'; leads: Lead[]; onPick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const rows = useMemo(() => leads.filter(l => `${l.name} ${l.organization ?? ''} ${l.email}`.toLowerCase().includes(q.toLowerCase())).slice(0, 50), [leads, q]);
  return <>
    <DialogHeader><DialogTitle>{mode === 'offer' ? 'Uusi tarjous' : 'Uusi tehtävä'}</DialogTitle><DialogDescription>Valitse ensin myyntityö. Sen myyntikortti avautuu {mode === 'offer' ? 'tarjouksen kohtaan' : 'tehtävien kohtaan'}.</DialogDescription></DialogHeader>
    <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input aria-label="Hae myyntityötä" className="pl-9" placeholder="Hae asiakas tai yritys" value={q} onChange={e => setQ(e.target.value)} /></div>
    <div className="max-h-[50vh] overflow-y-auto divide-y rounded-md border">
      {rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Ei avoimia myyntitöitä. Lisää ensin myyntityö.</p> : rows.map(l => <button key={l.id} type="button" onClick={() => onPick(l.id)} className="w-full text-left px-3 py-2 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="block text-sm font-medium">{l.organization || l.name}</span><span className="block text-xs text-muted-foreground">{l.organization ? l.name : l.email} · {l.status}</span></button>)}
    </div>
  </>;
}
