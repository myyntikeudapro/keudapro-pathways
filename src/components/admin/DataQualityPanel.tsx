import { QUALITY_EXPORT_HEADERS, qualityExportRows } from '@/lib/customerExports';
import { ListExport } from './ListExport';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { QUALITY_KINDS, type QualityIssue } from '@/lib/dataQuality';

/** Review list for the customer register. Rows only navigate to the place where a person fixes the record. */
export function DataQualityPanel({ issues }: { issues: QualityIssue[] }) {
  if (!issues.length) return <div className="flex items-center gap-3 rounded-xl border bg-card p-5 shadow-card"><CheckCircle2 className="h-5 w-5 text-ws-ok" aria-hidden /><p className="text-sm">Tarkistettavaa ei löytynyt. Rekisterissä ei ole tunnistettuja kaksoiskappaleita tai puuttuvia perustietoja.</p></div>;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><p className="min-w-0 flex-1 text-sm text-muted-foreground">Säännöillä löydetyt tarkistettavat kohdat. Mitään ei yhdistetä tai muuteta automaattisesti – jokainen rivi vie paikkaan, jossa korjaus tehdään.</p><ListExport size="default" title="Tiedonlaatu" headers={QUALITY_EXPORT_HEADERS} criteria={`Kaikki tarkistettavat kohdat: ${issues.length.toLocaleString('fi-FI')} riviä.`} rows={() => qualityExportRows(issues)} /></div>
    {QUALITY_KINDS.map(([kind, label]) => { const rows = issues.filter(i => i.kind === kind); if (!rows.length) return null;
      return <section key={kind} aria-label={label} className="rounded-xl border bg-card shadow-card">
        <h2 className="border-b px-4 py-3 text-base font-semibold text-keuda-navy-section">{label} <span className="text-xs font-normal text-muted-foreground">{rows.length} kpl</span></h2>
        <ul className="divide-y">{rows.map(i => <li key={i.key} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0"><p className="break-words text-sm font-medium">{i.title}</p><p className="text-xs text-muted-foreground">{i.detail}</p></div>
          <div className="flex shrink-0 flex-wrap gap-2">{i.links.map(l => <Button key={l.href} asChild size="sm" variant="outline" className="h-auto whitespace-normal py-1.5 text-left"><Link to={l.href}>{l.label}<ArrowRight className="ml-2 h-4 w-4 shrink-0" aria-hidden /></Link></Button>)}</div>
        </li>)}</ul>
      </section>; })}
  </div>;
}
