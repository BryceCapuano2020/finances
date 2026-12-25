import { useCallback, useEffect, useRef } from "react";
import { LAYER_CLOSE } from "../lib/keyGate.ts";

let lastOpener: Element | null = null;

const openerOf = (active: Element | null): Element | null =>
  active?.closest("[data-layer]") ? lastOpener : active;

export const useLayer = (onClose: () => unknown): (() => void) => {
  const opener = useRef<Element | null>(null);
  if (opener.current === null) {
    opener.current = openerOf(document.activeElement);
    lastOpener = opener.current;
  }
  const latest = useRef(onClose);
  latest.current = onClose;
  const dismiss = useCallback(() => {
    if (latest.current() === false) return;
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
