import { useLayoutEffect, useRef } from "react";
import { chordTarget } from "../lib/palette.ts";

const CHORD_MS = 1000;

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable);

export const Shortcuts = ({ onPalette, onHelp }: { onPalette: () => void; onHelp: () => void }) => {
  const chord = useRef(0);
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onPalette();
        return;
      }
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "?") {
        onHelp();
      } else if (e.key === "/") {
        const search = document.querySelector<HTMLInputElement>('input[type="search"]');
        if (search) {
          e.preventDefault();
          search.focus();
        } else {
          e.preventDefault();
          onPalette();
        }
      } else if (e.key === "g") {
        chord.current = Date.now();
      } else if (Date.now() - chord.current < CHORD_MS) {
        const target = chordTarget(e.key);
        chord.current = 0;
        if (target) window.location.hash = target;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPalette, onHelp]);
  return null;
};
