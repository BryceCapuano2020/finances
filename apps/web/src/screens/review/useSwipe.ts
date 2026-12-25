import { type PointerEvent, useLayoutEffect, useRef } from "react";
import { exitMs } from "../../lib/motion.ts";
import { confirms, intent, startsSwipe } from "./swipe.ts";

interface Drag {
  pointer: number;
  x: number;
  y: number;
  id: string;
  card: HTMLElement;
  stage: HTMLElement | null;
  slides: boolean;
  swiping: boolean;
}

const rest = ({ card, stage }: Drag) => {
  card.style.transform = "";
  card.style.transition = "";
  delete stage?.dataset.swiping;
};

export const useSwipe = (
  id: string | undefined,
  onSwipe: (id: string, card: HTMLElement, at: number) => void,
) => {
  const drag = useRef<Drag | null>(null);
  useLayoutEffect(() => {
    if (!drag.current || drag.current.id === id) return;
    rest(drag.current);
    drag.current = null;
  }, [id]);
  const own = (e: PointerEvent) => (drag.current?.pointer === e.pointerId ? drag.current : null);
  return {
    onPointerDown: (e: PointerEvent) => {
      const card = (e.target as Element).closest<HTMLElement>(".rv-card:not(.leaving)");
      if (!card || !id || !e.isPrimary || !startsSwipe(e.pointerType, e.clientX)) return;
      if (drag.current) rest(drag.current);
      drag.current = {
        pointer: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        id,
        card,
        stage: card.parentElement,
        slides: exitMs() > 0,
        swiping: false,
      };
    },
    onPointerMove: (e: PointerEvent) => {
      const d = own(e);
      if (!d) return;
      const dx = e.clientX - d.x;
      if (!d.swiping) {
        const meant = intent(dx, e.clientY - d.y);
        if (meant === "leave") drag.current = null;
        if (meant !== "swipe") return;
        d.swiping = true;
      }
      if (!d.slides) return;
      d.card.style.transition = "none";
      d.card.style.transform = `translateX(${Math.max(0, dx)}px)`;
      if (d.stage) d.stage.dataset.swiping = "";
    },
    onPointerUp: (e: PointerEvent) => {
      const d = own(e);
      if (!d) return;
      drag.current = null;
      if (d.swiping && confirms(e.clientX - d.x, d.card.offsetWidth))
        onSwipe(d.id, d.card, e.timeStamp);
      rest(d);
    },
    onPointerCancel: (e: PointerEvent) => {
      const d = own(e);
      if (!d) return;
      drag.current = null;
      rest(d);
    },
  };
};
