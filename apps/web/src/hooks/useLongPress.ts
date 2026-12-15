import { type PointerEvent, useRef } from "react";

const HOLD_MS = 450;

export const useLongPress = (onPress: () => void) => {
  const timer = useRef(0);
  const stop = () => window.clearTimeout(timer.current);
  return {
    onPointerDown: (e: PointerEvent) => {
      if (e.pointerType === "mouse") return;
      stop();
      timer.current = window.setTimeout(onPress, HOLD_MS);
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
  };
};
