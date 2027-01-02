import type { ReactNode } from "react";

const ghost = "text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground";

/** Yhtenäinen tumma työtilan yläpalkki kaikille hallintasivuille: vain sivun otsikko, brändi on vasemmassa valikossa (WorkspaceNav). Käyttäjä- ja uloskirjautumistoiminnot ovat vasemman valikon alareunassa (WorkspaceUserMenu). */
export function WorkspaceHeader({ title, actions, children }: {
  title: string; onSignOut?: () => void; home?: boolean; actions?: ReactNode; children?: ReactNode;
}) {
  return <header className="bg-keuda-hero-surface text-primary-foreground">
    <div className="container mx-auto px-4 pt-5 pb-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold text-primary-foreground">{title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-1 shrink-0">
          {actions}
        </div>
      </div>
      {children}
    </div>
  </header>;
}
export const headerGhost = ghost;
