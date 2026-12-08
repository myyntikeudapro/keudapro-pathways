import { useState } from 'react';
import { Button, type ButtonProps } from '@/components/ui/button';
import type { StepGap } from '@/lib/stepChecks';

/** A step button that stays clickable: with gaps it names them and moves to the first field instead of running. */
export function StepButton({ missing, onRun, onMissing, busy, children, ...props }: Omit<ButtonProps, 'onClick' | 'disabled'> & { missing: (StepGap | string)[]; onRun: () => void; onMissing?: () => void; busy?: boolean }) {
  const [shown, setShown] = useState(false);
  const gaps = [...new Map(missing.map(m => (typeof m === 'string' ? { label: m } : m)).map(m => [m.label, m])).values()];
  const click = () => {
    if (!gaps.length) { setShown(false); onRun(); return; }
    setShown(true);
    onMissing?.();
    window.setTimeout(() => {
    const id = gaps.find(g => g.focus)?.focus;
    const el = id ? document.getElementById(id) : null;
    if (!el) return;
    el.closest('details')?.setAttribute('open', '');
    el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    el.focus({ preventScroll: true });
    }, 0);
  };
  return <>
    <Button {...props} disabled={busy} onClick={click}>{children}</Button>
    {shown && gaps.length > 0 && <div role="alert" className="w-full basis-full rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
      <p className="font-semibold">Ei voi jatkaa vielä. Puuttuu:</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">{gaps.map(g => <li key={g.label} className="break-words">{g.label}</li>)}</ul>
    </div>}
  </>;
}
