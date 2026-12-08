import { useContext, useEffect, useRef } from 'react';
import { UNSAFE_NavigationContext, type Navigator } from 'react-router-dom';

const pending = new Set<() => boolean>();
const message = 'Sinulla on tallentamattomia muutoksia. Poistutaanko tallentamatta?';
export const confirmDiscard = () => ![...pending].some(isDirty => isDirty()) || window.confirm(message);
const installed = new WeakMap<Navigator, { count: number; release: () => void }>();

/** One shared router guard, even with multiple offer/programme/capacity forms mounted together. */
export function useUnsavedChanges(dirty: boolean) {
  const latest = useRef(dirty); latest.current = dirty;
  const { navigator } = useContext(UNSAFE_NavigationContext);
  useEffect(() => {
    const check = () => latest.current;
    pending.add(check);
    let instance = installed.get(navigator);
    if (!instance) {
      const push = navigator.push, replace = navigator.replace, go = navigator.go;
      navigator.push = (...args) => { if (confirmDiscard()) push.apply(navigator, args); };
      navigator.replace = (...args) => { if (confirmDiscard()) replace.apply(navigator, args); };
      navigator.go = (...args) => { if (confirmDiscard()) go.apply(navigator, args); };
      const unload = (e: BeforeUnloadEvent) => { if ([...pending].some(f => f())) { e.preventDefault(); e.returnValue = ''; } };
      const tabs = (e: MouseEvent) => {
        const target = e.target instanceof Element ? e.target.closest('[role="tab"]') : null;
        if (target && target.getAttribute('aria-selected') !== 'true' && !confirmDiscard()) { e.preventDefault(); e.stopPropagation(); }
      };
      window.addEventListener('beforeunload', unload); document.addEventListener('click', tabs, true);
      instance = { count: 0, release: () => {
        navigator.push = push; navigator.replace = replace; navigator.go = go;
        window.removeEventListener('beforeunload', unload); document.removeEventListener('click', tabs, true);
      } };
      installed.set(navigator, instance);
    }
    instance.count++;
    return () => {
      pending.delete(check);
      const active = installed.get(navigator);
      if (active && --active.count === 0) { active.release(); installed.delete(navigator); }
    };
  }, [navigator]);
  return () => { latest.current = false; };
}
