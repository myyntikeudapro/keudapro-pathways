import type { WorkLead } from './projectImport';

// Unresolved pairs from the approved Severa import mapping. These are candidates, not links.
export const REVIEW_PROJECT_PAIRS: Readonly<Record<string, number>> = { '1539': 2000, '1537': 2003, '1497': 2006, '1548': 2002, '1425': 2005 };
type Source = { source_project_no: string; organization_id: string | null; lead_id?: string | null };
export function projectConflictCandidates(p: Source, leads: WorkLead[]) {
  if (p.lead_id) return [];
  return leads.filter(l => l.project_number != null && !l.mt_personal && (
    REVIEW_PROJECT_PAIRS[p.source_project_no] === l.project_number ||
    (p.organization_id != null && p.organization_id === l.organization_id)
  ));
}
export function projectConflictReason(no: string, number: number) {
  return REVIEW_PROJECT_PAIRS[no] === number
    ? 'Tuontikartoituksessa tunnistettu mahdollinen sama työ. Päätös on vielä vahvistamatta.'
    : 'Samalla asiakkaalla on myös Työtilan projekti. Tämä ei yksin osoita, että kyse on samasta työstä.';
}