import { useLayoutEffect, useRef } from "react";

const RISE = 8;

export interface TipAnchor {
  x: number;
  y: number;
}

export const StripTip = ({
  text,
  anchor,
  bounds,
}: {
  text: string;
  anchor: TipAnchor;
  bounds: DOMRect;
}) => {
  const bubble = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = bubble.current;
    if (!el) return;
    const half = el.offsetWidth / 2;
    const left = Math.min(Math.max(anchor.x, bounds.left + half), bounds.right - half);
    el.style.left = `${left}px`;
    el.style.top = `${anchor.y - RISE}px`;
  }, [anchor, bounds]);
  return (
    <div ref={bubble} role="tooltip" className="strip-tip">
      {text}
    </div>
  );
};
