import { supabase } from '@/integrations/supabase/client';
import { PORTAL_PATH, type Availability, type Expert } from '@/lib/expertNetwork';
const db = supabase as any;
export type PortalProfile = Pick<Expert, 'id' | 'name' | 'email' | 'phone' | 'region' | 'kind' | 'organization' | 'status' | 'review_state' | 'review_note' | 'submitted_at' | 'specialties' | 'qualifications' | 'experience' | 'industries' | 'audiences' | 'delivery_modes' | 'languages' | 'capacity_note' | 'open_to_work' | 'verified_at' | 'recheck_fields' | 'profile_confirmed_at'> & { consent_at: string | null };
export type PortalData = { account: { email: string; confirmed: boolean; staff: boolean }; profile: PortalProfile | null; skills: { skill_id: string; level: number }[]; skill_list: { id: string; name: string }[]; availability: Pick<Availability, 'id' | 'kind' | 'starts_at' | 'ends_at' | 'note'>[] };
/** Everything the signed-in expert may see comes from this one self-scoped read; the portal never reads registry tables directly. */
export const portalQuery = (userId: string | undefined) => ({ queryKey: ['expert_portal_me', userId], enabled: !!userId, staleTime: Infinity, refetchOnWindowFocus: false, queryFn: async () => { const { data, error } = await db.rpc('exp_portal_me'); if (error) throw error; return data as PortalData; } });
export async function portalCall(fn: string, args: Record<string, unknown> = {}) { const { data, error } = await db.rpc(fn, args); if (error) throw error; return data; }
/** Only portal paths may be continued to after sign-in, so a link cannot send the user elsewhere. */
export const safeNext = (value: string | null) => value && /^\/asiantuntijat(\/[A-Za-z0-9/_-]*)?$/.test(value) ? value : `${PORTAL_PATH}/profiili`;
/** Saving and availability need an approved, active member; an applicant only edits the application. */
export const portalMember = (p: Pick<PortalProfile, 'review_state' | 'status'> | null) => !!p && p.review_state === 'hyväksytty' && p.status === 'aktiivinen';
