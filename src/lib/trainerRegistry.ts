import { supabase } from '@/integrations/supabase/client';
import { readAll } from '@/lib/crm';
import type { Availability, Expert, ExpertSkill } from '@/lib/expertNetwork';
export type TrainerProfile = Expert;
const db = supabase as any;
/** One registry read shared by the expert network page and every trainer choice. */
export const trainerRegistryQuery = { queryKey: ['registered_trainers'], queryFn: () => readAll<Expert>((from, to) => db.from('exp_experts').select('*').order('name').order('id').range(from, to)) };
export const expertSkillListQuery = { queryKey: ['expert_skill_list'], queryFn: () => readAll<{ id: string; name: string }>((from, to) => db.from('exp_skills').select('id,name').order('name').range(from, to)) };
export const expertIndustriesQuery = { queryKey: ['expert_industries'], queryFn: () => readAll<{ id: string; name: string; group_name: string }>((from, to) => db.from('exp_industries').select('id,name,group_name').order('name').range(from, to)) };
export const expertSkillsQuery = { queryKey: ['expert_skills'], queryFn: () => readAll<ExpertSkill>((from, to) => db.from('exp_expert_skills').select('expert_id,skill_id,level').order('expert_id').order('skill_id').range(from, to)) };
export const expertAvailabilityQuery = { queryKey: ['expert_availability'], queryFn: () => readAll<Availability>((from, to) => db.from('exp_availability').select('id,expert_id,kind,starts_at,ends_at,note').gt('ends_at', new Date().toISOString()).order('starts_at').order('id').range(from, to)) };
export type ExpertInvite = { id: string; expert_id: string; created_at: string; expires_at: string; used_at: string | null; revoked_at: string | null };
export const expertInvitesQuery = { queryKey: ['expert_invites'], queryFn: () => readAll<ExpertInvite>((from, to) => db.from('exp_invites').select('id,expert_id,created_at,expires_at,used_at,revoked_at').order('created_at', { ascending: false }).order('id').range(from, to)) };
export const openInvite = (invites: ExpertInvite[], expertId: string, now = new Date()) => invites.find(i => i.expert_id === expertId && !i.used_at && !i.revoked_at && new Date(i.expires_at) > now) ?? null;
export function trainerError(error: unknown) {
 const message = error instanceof Error ? error.message : String(error);
 return message.includes('TRAINER_STALE') ? 'Tietoja on muutettu muualla. Sulje lomake ja päivitä lista ennen uutta muokkausta.' : message.includes('TRAINER_FORBIDDEN') ? 'Sinulla ei ole oikeutta muokata kouluttajarekisteriä.' : 'Tallennus ei onnistunut. Tarkista tiedot ja yhteys ja yritä uudelleen.';
}
