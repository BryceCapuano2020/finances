import { type MouseEvent, type PointerEvent, useRef } from "react";

const HOLD_MS = 500;
const SLACK_PX = 10;

export const useHold = (onHold: (id: string) => void) => {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const from = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const cancel = () => clearTimeout(timer.current);
  return {
    onPointerDown: (e: PointerEvent) => {
      held.current = false;
      cancel();
      if (e.pointerType !== "touch" || !e.isPrimary) return;
      const row = (e.target as Element).closest(".tx-main")?.closest("[data-tx-id]");
      const id = row?.getAttribute("data-tx-id");
      if (!id) return;
      from.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => {
        held.current = true;
        onHold(id);
      }, HOLD_MS);
    },
    onPointerMove: (e: PointerEvent) => {
      if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > SLACK_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onClickCapture: (e: MouseEvent) => {
      if (!held.current) return;
      held.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
    onContextMenu: (e: MouseEvent) => {
      if (held.current) e.preventDefault();
    },
  };
};
