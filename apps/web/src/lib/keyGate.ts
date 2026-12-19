import { trapTab } from "./focusTrap.ts";
import { chordHash } from "./palette.ts";

export const LAYER_CLOSE = "layer-close";
const LAYER_SELECTOR = "[data-layer]";

export const CHORD_MS = 1000;

let chordAt = Number.NEGATIVE_INFINITY;

const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable);

const ownsKeys = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && target.closest("[data-owns-keys]") !== null;

const swallow = (e: KeyboardEvent) => {
  e.preventDefault();
  e.stopImmediatePropagation();
};

const layerKey = (e: KeyboardEvent, layer: HTMLElement) => {
  if (e.key === "Escape") {
    swallow(e);
    window.dispatchEvent(new Event(LAYER_CLOSE));
  } else if (e.key === "Tab") return;
  else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") return;
  else if (e.key === "?" && !isTyping(e.target)) return;
  else if (!(isTyping(e.target) && layer.contains(e.target as Node))) e.stopImmediatePropagation();
};

const chordKey = (e: KeyboardEvent) => {
  if (isTyping(e.target) || ownsKeys(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "g") {
    chordAt = e.timeStamp;
    return;
  }
  const armed = e.timeStamp - chordAt < CHORD_MS;
  chordAt = Number.NEGATIVE_INFINITY;
  const target = armed ? chordHash(e.key, window.location.hash) : null;
  if (!target) return;
  swallow(e);
  window.location.hash = target;
};

const tabKey = (e: KeyboardEvent) => {
  const layer = document.querySelector<HTMLElement>(LAYER_SELECTOR);
  if (layer && !e.defaultPrevented) trapTab(e, layer);
};

export const installKeyGate = (): void => {
  window.addEventListener("keydown", tabKey);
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
