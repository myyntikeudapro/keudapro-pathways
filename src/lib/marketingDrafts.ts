/** Draft states and transitions; mirrors mkt_set_draft_status / mkt_update_draft on the server, which stay the authority. */
export type DraftStatus = 'luonnos' | 'tarkistettu' | 'hyvaksytty' | 'julkaistu';
export const DRAFT_STATUS_LABEL: Record<DraftStatus, string> = { luonnos: 'Luonnos', tarkistettu: 'Tarkistettu', hyvaksytty: 'Hyväksytty', julkaistu: 'Julkaistu' };
export const DRAFT_KIND_LABEL: Record<string, string> = { article: 'Artikkeli', linkedin: 'LinkedIn-julkaisu' };
const NEXT: Record<DraftStatus, { to: DraftStatus; label: string; back?: boolean }[]> = {
  luonnos: [{ to: 'tarkistettu', label: 'Merkitse tarkistetuksi' }],
  tarkistettu: [{ to: 'hyvaksytty', label: 'Hyväksy' }, { to: 'luonnos', label: 'Palauta luonnokseksi', back: true }],
  hyvaksytty: [{ to: 'julkaistu', label: 'Merkitse julkaistuksi' }, { to: 'luonnos', label: 'Palauta luonnokseksi', back: true }],
  julkaistu: [],
};
export const draftTransitions = (status: DraftStatus) => NEXT[status] ?? [];
export const canTransition = (from: DraftStatus, to: DraftStatus) => draftTransitions(from).some(t => t.to === to);
/** Approved and published texts are locked; a reviewed text returns to draft when edited. */
export const canEditDraft = (status: DraftStatus) => status === 'luonnos' || status === 'tarkistettu';
export function draftGaps(title: string, body: string, kind: string): string[] {
  const gaps: string[] = [];
  if (kind === 'article' && title.trim().length < 3) gaps.push('Otsikko puuttuu');
  if (!body.trim()) gaps.push('Teksti puuttuu');
  if (body.length > 20000) gaps.push('Teksti on liian pitkä (enintään 20 000 merkkiä)');
  return gaps;
}
