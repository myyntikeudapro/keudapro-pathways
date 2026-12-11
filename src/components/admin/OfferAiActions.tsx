import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Mic, Sparkles } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { customerLinkHref } from '@/lib/workspaceNextStep';
import type { Lead } from '@/lib/crm';
import { OfferImportDialog } from './OfferImportDialog';

/** "Täytä tekoälyllä" on the sales card: import or dictation locked to this card's linked customer. */
export function OfferAiActions({ lead, onSaved }: { lead: Lead; onSaved: () => void }) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<null | 'document' | 'call'>(null);
  const org = useQuery({
    queryKey: ['crm_org_basic', lead.organization_id],
    enabled: !!lead.organization_id,
    queryFn: async () => {
      const { data, error } = await supabase.from('crm_organizations').select('id,name,business_id').eq('id', lead.organization_id!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  if (lead.mt_personal) return null;

  const saved = () => {
    qc.invalidateQueries({ queryKey: ['crm_interactions', lead.id] });
    qc.invalidateQueries({ queryKey: ['sales_card_facts', lead.id] });
    qc.invalidateQueries({ queryKey: ['sales_conflicts'] });
    onSaved();
  };

  const ready = !!org.data?.business_id;
  return <div className="space-y-2 rounded-md border border-dashed p-3" aria-label="Täytä tekoälyllä" role="group">
    <p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="h-4 w-4" />Täytä tekoälyllä</p>
    {!lead.organization_id ? <div className="flex flex-wrap items-center gap-2">
      <p className="text-sm text-muted-foreground">Valitse ensin kortin asiakas, niin tuonti ja sanelu kirjaavat tiedot oikealle asiakkaalle.</p>
      <Button asChild variant="outline" size="sm"><Link to={customerLinkHref(lead.id)}>Valitse asiakas</Link></Button>
    </div> : <>
      <div className="grid gap-2 sm:flex sm:flex-wrap">
        <Button type="button" variant="secondary" className="h-11 justify-start" disabled={!ready} onClick={() => setMode('document')}><Sparkles className="mr-2 h-4 w-4" />Tuo tarjous tai keskustelu</Button>
        <Button type="button" variant="secondary" className="h-11 justify-start" disabled={!ready} onClick={() => setMode('call')}><Mic className="mr-2 h-4 w-4" />Sanele puhelun muistiinpanot</Button>
      </div>
      {org.isError && <p role="alert" className="text-sm text-destructive">Asiakkaan tietoja ei voitu hakea.</p>}
      <p className="text-xs text-muted-foreground">Tekoäly ehdottaa tiedot lähdelainauksineen; mitään ei tallenneta ennen vahvistustasi.</p>
      {ready && org.data && <OfferImportDialog
        key={mode ?? 'closed'}
        open={mode !== null}
        onOpenChange={o => { if (!o) setMode(null); }}
        mode={mode ?? 'document'}
        leads={[]}
        lockedLead={{ id: lead.id, organizationName: org.data.name, businessId: org.data.business_id!, contactName: lead.name, contactEmail: lead.email }}
        onImported={saved}
      />}
    </>}
  </div>;
}
