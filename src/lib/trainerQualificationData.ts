import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { readAll } from '@/lib/crm';
import { selectable } from '@/lib/expertNetwork';
import { trainerRegistryQuery } from '@/lib/trainerRegistry';
import { reqQueries, todayIso } from '@/lib/expertRequirementsData';
import type { Approval, Evidence, Judgment } from '@/lib/expertRequirements';
import { expertFor, publishedVersion, qualificationSummary, readScope, scopeParams, type QualificationScope, type Summary } from '@/lib/trainerQualification';

const db = supabase as any;
/** Paged read limited to the assessed people, in chunks so the address of the request stays short. */
const forPeople = <T,>(table: string, order: string, ids: string[], cardId?: string) => async () => {
  const rows: T[] = [];
  for (let i = 0; i < ids.length; i += 80) { const part = ids.slice(i, i + 80); rows.push(...await readAll<T>((from, to) => { let q = db.from(table).select('*').in('expert_id', part); if (cardId) q = q.eq('card_id', cardId); return q.order(order).order(table === 'exp_judgments' ? 'requirement_id' : 'id').range(from, to); })); }
  return rows;
};

/**
 * Qualification data for the trainer choices of one training. One set of cached reads serves every list and menu of the view: the keys start
 * with the expert network's own keys, so a new decision, evidence or judgment refreshes the trainings too. Staff only, like the tables it reads.
 */
export function useTrainerQualification(q: { trainingKey: string | null | undefined; templateKey?: string | null; productId?: string | null; named?: (string | null | undefined)[]; enabled?: boolean }) {
  const on = q.enabled !== false && !!q.trainingKey; const key = q.trainingKey ?? '';
  const [params, setParams] = useSearchParams();
  const live = { enabled: on, refetchOnWindowFocus: true } as const;
  const registry = useQuery({ ...trainerRegistryQuery, ...live }); const cards = useQuery({ ...reqQueries.cards, ...live }); const versions = useQuery({ ...reqQueries.versions, ...live }); const contracts = useQuery({ ...reqQueries.contracts, ...live });
  const data = { cards: cards.data ?? [], versions: versions.data ?? [], contracts: contracts.data ?? [] };
  const scope = readScope(params, key, data, { templateKey: q.templateKey, productId: q.productId });
  const version = publishedVersion(data.versions, scope.cardId);
  const namedKey = (q.named ?? []).filter(Boolean).join(',');
  const ids = useMemo(() => { const reg = registry.data ?? []; return [...new Set([...reg.filter(selectable).map(e => e.id), ...namedKey.split(',').map(r => expertFor(reg, r)?.id).filter(Boolean) as string[]])].sort(); }, [registry.data, namedKey]);
  const scoped = { enabled: on && !!version && ids.length > 0, refetchOnWindowFocus: true } as const;
  const requirements = useQuery({ ...reqQueries.requirements, enabled: on && !!version, refetchOnWindowFocus: true });
  const evidence = useQuery({ queryKey: ['exp_evidence', 'people', ids], queryFn: forPeople<Evidence>('exp_evidence', 'created_at', ids), ...scoped });
  const judgments = useQuery({ queryKey: ['exp_judgments', 'people', ids], queryFn: forPeople<Judgment>('exp_judgments', 'decided_at', ids), ...scoped });
  const approvals = useQuery({ queryKey: ['exp_approvals', 'people', scope.cardId, ids], queryFn: forPeople<Approval>('exp_approvals', 'created_at', ids, scope.cardId ?? undefined), ...scoped });
  const base = [registry, cards, versions, contracts]; const detail = version ? [requirements, ...(ids.length ? [evidence, judgments, approvals] : [])] : [];
  const failed = [...base, ...detail].some(x => x.isError); const loading = [...base, ...detail].some(x => x.isPending);
  const today = todayIso();
  const summary = (ref: string | null | undefined, day: string = today): Summary => qualificationSummary({ ref, registry: registry.data ?? [], scope, versions: data.versions, requirements: requirements.data ?? [], evidence: evidence.data ?? [], judgments: judgments.data ?? [], approvals: approvals.data ?? [], day, loading, failed });
  const setScope = (next: QualificationScope) => setParams(scopeParams(params, key, next), { replace: true });
  return { on, scope, setScope, version, today, loading, failed, summary, cards: data.cards.filter(c => !c.archived_at), contracts: data.contracts.filter(k => k.card_id === scope.cardId && !k.archived_at), roles: version?.roles ?? [], card: data.cards.find(c => c.id === scope.cardId) ?? null, contract: data.contracts.find(k => k.id === scope.contractId) ?? null };
}
export type TrainerQualification = ReturnType<typeof useTrainerQualification>;
