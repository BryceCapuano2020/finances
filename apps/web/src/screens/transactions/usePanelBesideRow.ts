import { type RefObject, useLayoutEffect } from "react";

const EDGE = 16;

export const usePanelBesideRow = (grid: RefObject<HTMLElement | null>, openedId?: string) => {
  useLayoutEffect(() => {
    const host = grid.current;
    if (!host || !openedId) return;
    const place = () => {
      const card = host.querySelector<HTMLElement>(".drawer:not(.leaving)");
      if (!card) return;
      const g = host.getBoundingClientRect();
      const room = window.innerHeight - 2 * EDGE;
      const height = Math.min(card.scrollHeight + 2, room);
      const top = Math.max(EDGE, Math.min(g.top, window.innerHeight - EDGE - height));
      host.style.setProperty("--panel-max", `${room}px`);
      host.style.setProperty("--panel-top", `${top - g.top}px`);
    };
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
