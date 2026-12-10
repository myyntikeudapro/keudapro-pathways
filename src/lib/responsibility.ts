// Project responsibility: anyone in the staff may edit, but a non-owner is asked every time
// whether to take the project over or to edit while the responsibility stays where it is.
export type EditAccess = 'owner' | 'acting' | 'ask';
export type ResponsibilitySide = 'sales' | 'production';

/** `acting` is the user's choice for this visit only; it is never stored, so the question returns next time. */
export function editAccess(userId: string | null | undefined, ownerId: string | null | undefined, acting: boolean): EditAccess {
  if (userId && ownerId === userId) return 'owner';
  return userId && acting ? 'acting' : 'ask';
}

export const canEditProject = (access: EditAccess) => access !== 'ask';

export const RESPONSIBILITY_LABEL: Record<ResponsibilitySide, string> = { sales: 'myyntivastuu', production: 'tuotantovastuu' };
