import { type RefObject, useLayoutEffect } from "react";

const EDGE = 16;

export const usePanelBesideRow = (grid: RefObject<HTMLElement | null>, openedId?: string) => {
  useLayoutEffect(() => {
    const host = grid.current;
    if (!host || !openedId) return;
    const filters = document.querySelector(".filters-block")?.getBoundingClientRect().top ?? 0;
    let top = Math.max(EDGE, filters);
    // The vars go on the card, not the grid host: a custom property set on the host restyles
    // every row in the list, and a place runs several times as the card settles. panel-place.css
    // keeps them from being inherited, so the card's own contents are not restyled either.
    const place = () => {
      const card = host.querySelector<HTMLElement>(".drawer:not(.leaving)");
      if (!card) return;
      const height = Math.min(card.scrollHeight + 2, window.innerHeight - 2 * EDGE);
      top = Math.max(EDGE, Math.min(top, window.innerHeight - EDGE - height));
      card.style.setProperty("--panel-max", `${window.innerHeight - top - EDGE}px`);
      card.style.setProperty("--panel-top", `${top}px`);
      card.style.setProperty(
        "--panel-right",
        `${document.documentElement.clientWidth - host.getBoundingClientRect().right}px`,
      );
    };
    place();
    const card = host.querySelector<HTMLElement>(".drawer:not(.leaving)");
    const watcher = new ResizeObserver(place);
    watcher.observe(host);
    window.addEventListener("resize", place);
    if (!card)
      return () => {
        watcher.disconnect();
        window.removeEventListener("resize", place);
      };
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
      window.removeEventListener("resize", place);
      grew.disconnect();
      changes.disconnect();
      card.removeEventListener("scroll", track);
    };
  }, [grid, openedId]);
};
