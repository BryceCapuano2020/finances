import { useCallback, useEffect, useRef } from "react";
import { LAYER_CLOSE } from "../lib/keyGate.ts";

export const useLayer = (onClose: () => void): (() => void) => {
  const opener = useRef(document.activeElement);
  const latest = useRef(onClose);
  latest.current = onClose;
  const dismiss = useCallback(() => {
    latest.current();
    const target = opener.current;
    if (target instanceof HTMLElement && target.isConnected)
      setTimeout(() => target.focus({ preventScroll: true }), 0);
  }, []);
  useEffect(() => {
    window.addEventListener(LAYER_CLOSE, dismiss);
    return () => window.removeEventListener(LAYER_CLOSE, dismiss);
  }, [dismiss]);
  return dismiss;
};
