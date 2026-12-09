import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { readAll } from '@/lib/crm';
import { expertError } from '@/lib/expertNetwork';
import { fileGap, requirementError, safeFileName, type Approval, type CardVersion, type Contract, type Evidence, type Judgment, type ReqTemplate, type Requirement, type ServiceCard } from '@/lib/expertRequirements';

const db = supabase as any;
const BUCKET = 'exp-evidence';
const all = <T,>(table: string, order: string) => () => readAll<T>((from, to) => db.from(table).select('*').order(order).order('id').range(from, to));
/** Staff reads of the requirement model. Every write goes through a role-checked exp_* function (reqCall). */
export const reqQueries = {
  templates: { queryKey: ['exp_req_templates'], queryFn: all<ReqTemplate>('exp_req_templates', 'name') },
  cards: { queryKey: ['exp_service_cards'], queryFn: all<ServiceCard>('exp_service_cards', 'name') },
  versions: { queryKey: ['exp_card_versions'], queryFn: all<CardVersion>('exp_card_versions', 'version') },
  contracts: { queryKey: ['exp_contracts'], queryFn: all<Contract>('exp_contracts', 'name') },
  requirements: { queryKey: ['exp_requirements'], queryFn: all<Requirement>('exp_requirements', 'sort') },
  evidence: { queryKey: ['exp_evidence'], queryFn: all<Evidence>('exp_evidence', 'created_at') },
  judgments: { queryKey: ['exp_judgments'], queryFn: all<Judgment>('exp_judgments', 'decided_at') },
  approvals: { queryKey: ['exp_approvals'], queryFn: all<Approval>('exp_approvals', 'created_at') },
};
export type RequirementData = { templates: ReqTemplate[]; cards: ServiceCard[]; versions: CardVersion[]; contracts: Contract[]; requirements: Requirement[]; evidence: Evidence[]; judgments: Judgment[]; approvals: Approval[] };
export function useRequirementData(): { data: RequirementData; loading: boolean; failed: boolean } {
  const q = { templates: useQuery(reqQueries.templates), cards: useQuery(reqQueries.cards), versions: useQuery(reqQueries.versions), contracts: useQuery(reqQueries.contracts), requirements: useQuery(reqQueries.requirements), evidence: useQuery(reqQueries.evidence), judgments: useQuery(reqQueries.judgments), approvals: useQuery(reqQueries.approvals) };
  const list = Object.values(q);
  return { data: { templates: q.templates.data ?? [], cards: q.cards.data ?? [], versions: q.versions.data ?? [], contracts: q.contracts.data ?? [], requirements: q.requirements.data ?? [], evidence: q.evidence.data ?? [], judgments: q.judgments.data ?? [], approvals: q.approvals.data ?? [] }, loading: list.some(x => x.isPending), failed: list.some(x => x.isError) };
}
export function useRequirementRefresh() { const qc = useQueryClient(); return () => Promise.all(Object.values(reqQueries).map(q => qc.invalidateQueries({ queryKey: q.queryKey }))); }
export async function reqCall(fn: string, args: Record<string, unknown>) { const { data, error } = await db.rpc(fn, args); if (error) throw error; return data; }
export const reqError = (error: unknown) => requirementError(error, expertError);

/** The version a card is read by: the one in force, or the draft while nothing is published yet. */
export const cardVersion = (versions: CardVersion[], cardId: string) => versions.find(v => v.card_id === cardId && v.state === 'voimassa') ?? versions.find(v => v.card_id === cardId && v.state === 'luonnos') ?? null;
export const todayIso = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Helsinki' }).format(new Date());

/** Private evidence files: `<expert id>/…` for a person's own proof, `paatokset/<expert id>/…` for decision documents (staff only). */
export async function uploadEvidenceFile(folder: string, file: File): Promise<{ path: string; name: string }> {
  const gap = fileGap(file); if (gap) throw new Error(gap);
  const path = `${folder}/${crypto.randomUUID()}-${safeFileName(file.name)}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error('Tiedoston lataus ei onnistunut. Tarkista yhteys ja yritä uudelleen.');
  return { path, name: file.name.slice(0, 200) };
}
/** Removes a file that no row refers to any more; the storage rule refuses a listed one. */
export const removeEvidenceFile = (path: string | null | undefined) => path ? supabase.storage.from(BUCKET).remove([path]).then(() => undefined, () => undefined) : Promise.resolve();
export async function downloadEvidenceFile(path: string, name: string | null) {
  const { data, error } = await supabase.storage.from(BUCKET).download(path);
  if (error || !data) throw new Error('Liitettä ei voitu avata.');
  const url = URL.createObjectURL(data); const a = document.createElement('a'); a.href = url; a.download = name || 'liite'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export const EXPERTS_PATH = '/admin/asiantuntijat';
/** Deep link to one person's comparison against one service, contract and role. */
export const fitLink = (q: { card: string; role?: string; contract?: string | null; expert?: string }) => `${EXPERTS_PATH}?${new URLSearchParams(Object.entries({ nakyma: 'arviot', palvelu: q.card, rooli: q.role ?? '', sopimus: q.contract ?? '', henkilo: q.expert ?? '' }).filter(([, v]) => v)).toString()}`;
