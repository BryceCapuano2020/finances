import { type RefObject, useLayoutEffect } from "react";

const GAP = 12;
const EDGE = 16;
const MIN_HEIGHT = 240;

export const usePanelBesideRow = (grid: RefObject<HTMLElement | null>, openedId?: string) => {
  useLayoutEffect(() => {
    const host = grid.current;
    if (!host || !openedId) return;
    const place = () => {
      const row = host.querySelector(`[data-tx-id="${openedId}"]`);
      const card = host.querySelector<HTMLElement>(".drawer:not(.leaving)");
      if (!row || !card) return;
      const r = row.getBoundingClientRect();
      const g = host.getBoundingClientRect();
      const full = card.scrollHeight + 2;
      const above = r.top - GAP - EDGE;
      let below = window.innerHeight - r.bottom - GAP - EDGE;
      const useBelow = full > above && below > above;
      if (useBelow && Math.min(full, MIN_HEIGHT) > below) {
        const scrollable =
          document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
        const shift = Math.floor(
          Math.min(Math.min(full, MIN_HEIGHT) - below, scrollable, Math.max(0, r.top - EDGE)),
        );
        if (shift > 0) {
          window.scrollBy({ top: shift, behavior: "instant" });
          below += shift;
        }
      }
      const room = Math.max(MIN_HEIGHT, useBelow ? below : above);
      const height = Math.min(full, room);
      const top = Math.max(EDGE, useBelow ? r.bottom + GAP : r.top - GAP - height);
      host.style.setProperty("--panel-max", `${room}px`);
      host.style.setProperty("--panel-top", `${top - g.top}px`);
    };
    host.querySelector(`[data-tx-id="${openedId}"]`)?.scrollIntoView({ block: "nearest" });
    place();
    const card = host.querySelector<HTMLElement>(".drawer:not(.leaving)");
    const watcher = new ResizeObserver(place);
    watcher.observe(host);
    if (!card) return () => watcher.disconnect();
    watcher.observe(card);
    card.scrollTop = 0;
    let atBottom = card.scrollHeight - card.clientHeight < 4;
    let pinnedAt = -1;
    const track = () => {
      if (card.scrollTop === pinnedAt) return;
      atBottom = card.scrollHeight - card.scrollTop - card.clientHeight < 4;
    };
    const grew = new ResizeObserver(() => {
      place();
      if (!atBottom) return;
      card.scrollTop = card.scrollHeight;
      pinnedAt = card.scrollTop;
    });
    const watchChildren = () => {
      grew.disconnect();
      for (const child of card.children) grew.observe(child);
    };
    const changes = new MutationObserver(watchChildren);
    watchChildren();
    changes.observe(card, { childList: true });
    card.addEventListener("scroll", track, { passive: true });
    if (!card.hasAttribute("data-placed"))
      requestAnimationFrame(() => card.setAttribute("data-placed", ""));
    return () => {
      watcher.disconnect();
      grew.disconnect();
      changes.disconnect();
      card.removeEventListener("scroll", track);
    };
  }, [grid, openedId]);
};
