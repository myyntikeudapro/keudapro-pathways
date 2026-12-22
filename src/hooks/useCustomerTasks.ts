import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { readAll } from '@/lib/crm';
import type { CustomerTask } from '@/lib/customerTasks';

/** Open customer tasks with their customer's name, for Päivän työt. Read-only; failures surface as an error, never as an empty list. */
export function useOpenCustomerTasks(enabled: boolean) {
  return useQuery<{ tasks: CustomerTask[]; names: Record<string, string> }>({ queryKey: ['customer_tasks'], enabled, refetchInterval: 60000, queryFn: async () => {
    const tasks = await readAll((f, t) => supabase.from('crm_customer_tasks').select('*').is('completed_at', null).order('due_at').order('id').range(f, t));
    const ids = [...new Set(tasks.map(t => t.organization_id))]; const names: Record<string, string> = {};
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await supabase.from('crm_organizations').select('id,name').in('id', ids.slice(i, i + 100));
      if (error) throw error;
      for (const o of data ?? []) names[o.id] = o.name;
    }
    return { tasks, names };
  } });
}
