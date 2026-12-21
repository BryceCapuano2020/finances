import { useLayoutEffect, useRef, useState } from "react";

const DEFAULT_WIDTH = 640;

// The third value is false only on the first render, before the layout effect has measured. That
// render never reaches the screen, so a chart can skip its marks there and draw them once.
export const useWidth = (): [React.RefObject<HTMLDivElement | null>, number, boolean] => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [measured, setMeasured] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(Math.round(el.getBoundingClientRect().width) || DEFAULT_WIDTH);
    setMeasured(true);
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry?.contentRect.width ?? 0);
      if (next > 0) setWidth(next);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width, measured];
};
