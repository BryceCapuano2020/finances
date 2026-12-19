import { type RefObject, useLayoutEffect, useRef, useState } from "react";

/**
 * How far past the screen rows stay mounted. That is about 200 rows each way, enough for find in
 * page and a keyboard walk to reach a good way, and few enough that the page holds a fixed
 * number of nodes however many pages are loaded.
 */
const MARGIN = "10000px 0px";

/** Height of one row before any has been measured. */
const FIRST_ROW_PX = 52;
// The latest measured row height, so a day not drawn yet is guessed from the days already seen.
let rowPx = FIRST_ROW_PX;

// One observer serves every day, like `useFitText`, so the browser tracks one list.
const listeners = new Map<Element, (near: boolean) => void>();
let shared: IntersectionObserver | null = null;

const watch = (el: Element, onChange: (near: boolean) => void) => {
  shared ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) listeners.get(entry.target)?.(entry.isIntersecting);
    },
    { rootMargin: MARGIN },
  );
  listeners.set(el, onChange);
  shared.observe(el);
  return () => {
    listeners.delete(el);
    shared?.unobserve(el);
  };
};

/**
 * Tells whether a day's rows are near the screen. Days far away are not mounted, so the page keeps a
 * bounded number of nodes however many pages were loaded. Creating a node costs more the more
 * nodes the page already holds, so this is what keeps each Load older click the same speed.
 * `pinned` keeps the rows mounted, for the row the cursor, the picker or an exit animation is on.
 * While away, `height` stands in for the rows so the page keeps its length.
 */
export const useNearScreen = (
  ref: RefObject<HTMLElement | null>,
  { eager, pinned, rows }: { eager: boolean; pinned: boolean; rows: number },
) => {
  const [near, setNear] = useState(eager);
  // Height of one row in this day, so the stand-in follows the day when rows come or go.
  const measured = useRef<number | null>(null);
  const held = useRef(pinned);
  held.current = pinned;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    return watch(el, (inside) => {
      // Read the height while the rows are still there, then let them go.
      if (!inside && el.childElementCount > 0) {
        measured.current = el.offsetHeight / el.childElementCount;
        // A day with the picker open is taller than most, so it does not set the guess.
        if (!held.current) rowPx = measured.current;
      }
      setNear(inside);
    });
  }, [ref]);
  const mounted = near || pinned;
  return { mounted, height: mounted ? undefined : Math.round(rows * (measured.current ?? rowPx)) };
};
