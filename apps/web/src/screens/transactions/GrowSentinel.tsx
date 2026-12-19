import { useEffect, useRef } from "react";

export const GrowSentinel = ({ onNear }: { onNear: () => void }) => {
  const mark = useRef<HTMLDivElement>(null);
  const latest = useRef(onNear);
  latest.current = onNear;
  useEffect(() => {
    const el = mark.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (hits) => {
        if (hits.some((h) => h.isIntersecting)) latest.current();
      },
      { rootMargin: "0px 0px 1500px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return <div ref={mark} aria-hidden="true" data-grow-sentinel="" />;
};
