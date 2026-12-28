import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { CheckCircle2, CircleAlert, PlugZap } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { netvisorCheckText, type NetvisorCheckResult } from '@/lib/netvisorCheck';

type Action = 'connection' | 'read_test_invoice';

/** Admin-only read check of the Netvisor test company. It reads; nothing is sent or changed. */
export default function NetvisorConnectionCheck() {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const run = useMutation({
    mutationFn: async (action: Action) => {
      const { data, error } = await supabase.functions.invoke('netvisor-check', { body: { action } });
      if (error) throw new Error(error instanceof FunctionsHttpError ? await error.context.text() : error.message);
      return data as NetvisorCheckResult;
    },
    onSuccess: (data) => setResult(netvisorCheckText(data)),
    onError: () => setResult({ ok: false, text: 'Tarkistusta ei voitu käynnistää. Toiminto on vain pääkäyttäjille.' }),
  });
  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-start gap-3">
        <PlugZap className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="space-y-1">
          <h3 className="font-semibold">Netvisor-yhteys (testiyritys)</h3>
          <p className="text-sm text-muted-foreground">Lukee tietoja Netvisorin testiyrityksestä Keuda Koulutuspalvelut Oy ISV Demo (4715299-2). Nämä tarkistukset vain lukevat: mitään ei lähetetä eikä muuteta. Oikeiden laskujen siirto on vielä suljettu.</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={run.isPending} onClick={() => run.mutate('connection')}>Testaa yhteys</Button>
        <Button size="sm" variant="outline" disabled={run.isPending} onClick={() => run.mutate('read_test_invoice')}>Lue testilasku 2</Button>
      </div>
      {run.isPending && <p className="text-sm text-muted-foreground" role="status">Luetaan…</p>}
      {!run.isPending && result && (
        <p role="status" className={`flex items-start gap-2 text-sm ${result.ok ? 'text-foreground' : 'text-destructive'}`}>
          {result.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
          <span>{result.text}</span>
        </p>
      )}
    </Card>
  );
}
