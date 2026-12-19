import { type RefObject, useEffect, useState } from "react";

/** How far past the viewport a day group stays mounted, in pixels. */
const NEAR_PX = 3000;

/**
 * Finds day groups far from the viewport so the list can swap them for an empty box of the same
 * height. The mounted rows then stay about one screen's worth however many pages are loaded,
 * which keeps style and layout work per Load older click flat. Returns date -> height in pixels.
 * A group in `keep` (cursor, open row, picker) never collapses.
 */
export const useFarGroups = (
  list: RefObject<HTMLElement | null>,
  dates: string[],
  keep: ReadonlySet<string>,
) => {
  const [far, setFar] = useState<ReadonlyMap<string, number>>(new Map());
  const key = dates.join("|");

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `dates`
  useEffect(() => {
    const root = list.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        setFar((current) => {
          const next = new Map(current);
          for (const { target, isIntersecting, boundingClientRect } of entries) {
            const day = (target as HTMLElement).dataset.day;
            if (!day) continue;
            if (isIntersecting || keep.has(day)) next.delete(day);
            else next.set(day, Math.round(boundingClientRect.height));
          }
          return next.size === current.size && [...next].every(([d, h]) => current.get(d) === h)
            ? current
            : next;
        });
      },
      { rootMargin: `${NEAR_PX}px 0px` },
    );
    for (const el of root.querySelectorAll("[data-day]")) observer.observe(el);
    const reset = () => setFar(new Map());
    window.addEventListener("resize", reset);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", reset);
    };
  }, [list, key, keep]);

  return far;
};
