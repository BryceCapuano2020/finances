import { useLayoutEffect } from "react";
import { cancelScrollRestore, pendingRestoreY } from "../../router.ts";

interface Anchor {
  id: string;
  top: number;
  scrollY: number;
}

const NEAR_PX = 200;
const SETTLED_PX = 1;
const WINDOW_MS = 1500;
let saved: Anchor | null = null;

const firstVisible = (): Anchor | null => {
  for (const row of document.querySelectorAll<HTMLElement>(".tx-block")) {
    const { top, bottom } = row.getBoundingClientRect();
    if (bottom > 0) return { id: row.dataset.txId ?? "", top, scrollY: window.scrollY };
  }
  return null;
};

export const useScrollAnchor = () => {
  useLayoutEffect(() => {
    const anchor = saved;
    saved = null;
    let frame = 0;
    const until = performance.now() + WINDOW_MS;
    const settle = (now: number) => {
      const row = document.querySelector(`[data-tx-id="${anchor?.id}"]`);
      if (row) {
        cancelScrollRestore();
        const delta = row.getBoundingClientRect().top - (anchor?.top ?? 0);
        if (Math.abs(delta) <= SETTLED_PX) return;
        window.scrollBy({ top: delta, behavior: "instant" });
      }
      if (now < until) frame = requestAnimationFrame(settle);
    };
    const start = () => {
      const target = pendingRestoreY();
      if (anchor && target !== null && Math.abs(target - anchor.scrollY) < NEAR_PX)
        settle(performance.now());
    };
    frame = requestAnimationFrame(start);
    return () => {
      cancelAnimationFrame(frame);
      saved = firstVisible();
    };
  }, []);
};
