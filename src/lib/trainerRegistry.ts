import { supabase } from '@/integrations/supabase/client';
import { readAll } from '@/lib/crm';
export type TrainerProfile = { id: string; user_id: string | null; name: string; email: string | null; phone: string | null; region: string; kind: string; remote_ok: boolean; status: string; updated_at: string };
export const trainerRegistryQuery = { queryKey: ['registered_trainers'], queryFn: () => readAll<TrainerProfile>((from, to) => supabase.from('exp_experts').select('id,user_id,name,email,phone,region,kind,remote_ok,status,updated_at').order('name').order('id').range(from, to)) };
export function trainerError(error: unknown) {
 const message = error instanceof Error ? error.message : String(error);
 return message.includes('TRAINER_STALE') ? 'Tietoja on muutettu muualla. Sulje lomake ja päivitä lista ennen uutta muokkausta.' : message.includes('TRAINER_FORBIDDEN') ? 'Sinulla ei ole oikeutta muokata kouluttajarekisteriä.' : 'Tallennus ei onnistunut. Tarkista tiedot ja yhteys ja yritä uudelleen.';
}
