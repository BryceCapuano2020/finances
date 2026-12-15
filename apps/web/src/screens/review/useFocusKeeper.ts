import { type RefObject, useEffect } from "react";

const lost = (held: HTMLElement): boolean =>
  !held.isConnected || (held as HTMLButtonElement).disabled === true;

export const useFocusKeeper = (root: RefObject<HTMLElement | null>, fallback: string) => {
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let held: HTMLElement | null = null;
    const onFocusIn = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement) held = e.target;
    };
    const watcher = new MutationObserver(() => {
      if (!held || !lost(held)) return;
      const active = document.activeElement;
      if (active !== document.body && active !== held) return;
      held = null;
      el.querySelector<HTMLElement>(fallback)?.focus({ preventScroll: true });
    });
    el.addEventListener("focusin", onFocusIn);
    watcher.observe(el, { childList: true, subtree: true, attributes: true });
    return () => {
      el.removeEventListener("focusin", onFocusIn);
      watcher.disconnect();
    };
  }, [root, fallback]);
};
