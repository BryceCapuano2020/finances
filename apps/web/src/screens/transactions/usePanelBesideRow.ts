import { type RefObject, useLayoutEffect } from "react";

const GAP = 12;
const EDGE = 16;
const COMFORTABLE = 440;
const MIN_HEIGHT = 240;

export const usePanelBesideRow = (grid: RefObject<HTMLElement | null>, openedId?: string) => {
  useLayoutEffect(() => {
    const host = grid.current;
    if (!host || !openedId) return;
    const place = () => {
      const row = host.querySelector(`[data-tx-id="${openedId}"]`);
      const card = host.querySelector<HTMLElement>(".drawer");
      if (!row || !card) return;
      const r = row.getBoundingClientRect();
      const g = host.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - GAP - EDGE;
      const above = r.top - GAP - EDGE;
      const useBelow = below >= Math.min(card.scrollHeight, COMFORTABLE) || below >= above;
      const room = Math.max(MIN_HEIGHT, useBelow ? below : above);
      const height = Math.min(card.scrollHeight + 2, room);
      const top = useBelow ? r.bottom + GAP : r.top - GAP - height;
      host.style.setProperty("--panel-max", `${room}px`);
      host.style.setProperty("--panel-top", `${top - g.top}px`);
    };
    host.querySelector(`[data-tx-id="${openedId}"]`)?.scrollIntoView({ block: "nearest" });
    place();
    const watcher = new ResizeObserver(place);
    watcher.observe(host);
    const card = host.querySelector(".drawer:not(.leaving)");
    if (card) watcher.observe(card);
    return () => watcher.disconnect();
  }, [grid, openedId]);
};
