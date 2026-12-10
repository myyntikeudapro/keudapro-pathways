import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { companyErrorText } from '@/lib/companyTrainingWorkflow';
import { RESPONSIBILITY_LABEL, type EditAccess, type ResponsibilitySide } from '@/lib/responsibility';

/** Asked every time a non-owner opens the form: take the project over, or edit while the owner stays. */
export function ResponsibilityGate({ access, side, caseId, ownerName, onAct, onTaken }: { access: EditAccess; side: ResponsibilitySide; caseId: string; ownerName: string | null; onAct: () => void; onTaken: () => Promise<unknown> | void }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  if (access === 'owner') return null;
  const what = RESPONSIBILITY_LABEL[side];
  const who = ownerName ?? 'ei vielä kenelläkään';
  const take = async () => {
    setBusy(true); setError('');
    try {
      const { error: e } = await (supabase as any).rpc('company_take_responsibility', { p_case: caseId, p_side: side });
      if (e) throw new Error(e.message);
      await onTaken();
    } catch (e) { setError(companyErrorText(e)); } finally { setBusy(false); }
  };
  return <div role="status" data-testid={`responsibility-${side}`} className="space-y-2 rounded-md border border-dashed bg-muted/40 p-3 text-sm">
    {access === 'ask'
      ? <p><strong>Olet muuttamassa projektia, jonka {what} on: {who}.</strong> Otatko projektin vastuullesi vai teetkö muutoksen niin, että vastuu pysyy ennallaan?</p>
      : <p>Muokkaat projektia. Projektin {what} pysyy: {who}.</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" disabled={busy} onClick={take}>Ota projekti vastuullesi</Button>
      {access === 'ask' && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onAct}>Muokkaa – vastuu pysyy ennallaan</Button>}
    </div>
    {error && <p role="alert" className="text-destructive">{error}</p>}
  </div>;
}
