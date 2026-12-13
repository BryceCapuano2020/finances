import { chordHash } from "./palette.ts";

export const LAYER_CLOSE = "layer-close";
const LAYER_SELECTOR = "[data-layer]";

const CHORD_MS = 1000;
const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

let chordAt = 0;

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable);

const ownsKeys = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.closest("[data-owns-keys]") !== null;

const swallow = (e: KeyboardEvent) => {
  e.preventDefault();
  e.stopImmediatePropagation();
};

const trap = (e: KeyboardEvent, layer: HTMLElement) => {
  const items = [...layer.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const first = items[0] ?? layer;
  const last = items.at(-1) ?? layer;
  const active = document.activeElement;
  if (
    !layer.contains(active) ||
    (e.shiftKey ? active === first : active === last) ||
    !items.length
  ) {
    swallow(e);
    (e.shiftKey ? last : first).focus();
  }
};

const layerKey = (e: KeyboardEvent, layer: HTMLElement) => {
  if (e.key === "Escape") {
    swallow(e);
    window.dispatchEvent(new Event(LAYER_CLOSE));
  } else if (e.key === "Tab") trap(e, layer);
  else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") return;
  else if (e.key === "?" && !isTyping(e.target)) return;
  else if (!(isTyping(e.target) && layer.contains(e.target as Node))) e.stopImmediatePropagation();
};

const chordKey = (e: KeyboardEvent) => {
  if (isTyping(e.target) || ownsKeys(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "g") {
    chordAt = Date.now();
    return;
  }
  const armed = Date.now() - chordAt < CHORD_MS;
  chordAt = 0;
  const target = armed ? chordHash(e.key, window.location.hash) : null;
  if (!target) return;
  swallow(e);
  window.location.hash = target;
};

export const installKeyGate = (): void => {
  window.addEventListener(
    "keydown",
    (e) => {
      const layer = document.querySelector<HTMLElement>(LAYER_SELECTOR);
      if (layer) layerKey(e, layer);
      else chordKey(e);
    },
    true,
  );
};
