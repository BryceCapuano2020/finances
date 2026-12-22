import { type RefObject, useLayoutEffect } from "react";
import { FIT_SCALES, fitStep, isCut } from "../lib/fitText.ts";

const reset = (el: HTMLElement) => {
  el.style.fontSize = "";
  el.style.lineHeight = "";
  el.removeAttribute("title");
};

const widths = (el: HTMLElement) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  return { text: range.getBoundingClientRect().width, box: el.getBoundingClientRect().width };
};

const needsFit = (el: HTMLElement) => {
  if (el.style.fontSize !== "") return true;
  const { text, box } = widths(el);
  return isCut(text, box);
};

const fit = (el: HTMLElement, text: string) => {
  const shrunk = el.style.fontSize !== "";
  const before = widths(el);
  if (!shrunk && !isCut(before.text, before.box)) return;
  const current = shrunk ? FIT_SCALES.indexOf(Number(el.dataset.fit) as 1) : 0;
  const step = fitStep(before.text, before.box, Math.max(current, 0));
  reset(el);
  const base = Number.parseFloat(getComputedStyle(el).fontSize);
  const line = el.offsetHeight;
  el.dataset.fit = String(FIT_SCALES[step]);
  if (step > 0) {
    el.style.fontSize = `${base * (FIT_SCALES[step] ?? 1)}px`;
    el.style.lineHeight = `${line}px`;
  }
  const after = widths(el);
  if (isCut(after.text, after.box)) el.title = text;
};

// One observer serves every FitText, so the browser keeps a single observation list
// no matter how many rows are mounted.
type Watched = { refit: () => void; width: number };
const watched = new Map<Element, Watched>();
let shared: ResizeObserver | null = null;
let frame = 0;
let pending = new Set<Element>();

const flush = () => {
  const batch = pending;
  pending = new Set();
  const cut = [...batch].filter((el) => el instanceof HTMLElement && needsFit(el));
  for (const target of cut) watched.get(target)?.refit();
};

// A font that arrives after the first fit changes the text width but not the box, so the
// observer stays quiet. Each batch of font loads ends when the font set is ready again.
// WebKit can finish a batch without a loadingdone event, so ready is the signal.
const refitAll = () => {
  for (const target of watched.keys()) pending.add(target);
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(flush);
};

const onFontsLoading = () => void document.fonts.ready.then(refitAll);

const watch = (el: HTMLElement, refit: () => void) => {
  // Read every row first and write only the few that are cut. A write between two reads
  // makes the browser lay out the whole list again, so mixing them costs more per row as the
  // list grows. Both wait for a frame: resizing an observed element inside the callback, or
  // laying out there while a style sheet arrives, makes WebKit raise "ResizeObserver loop
  // completed with undelivered notifications".
  shared ??= new ResizeObserver((entries) => {
    for (const entry of entries) {
      const item = watched.get(entry.target);
      if (!item || entry.contentRect.width === item.width) continue;
      item.width = entry.contentRect.width;
      pending.add(entry.target);
    }
    if (pending.size === 0) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(flush);
  });
  // No width yet: the first observation always checks, so rows never read layout when they mount.
  watched.set(el, { refit, width: -1 });
  shared.observe(el);
  if (watched.size === 1) {
    document.fonts.addEventListener("loading", onFontsLoading);
    if (document.fonts.status === "loading") onFontsLoading();
  }
  return () => {
    watched.delete(el);
    pending.delete(el);
    shared?.unobserve(el);
    if (watched.size === 0) document.fonts.removeEventListener("loading", onFontsLoading);
  };
};

export const useFitText = (ref: RefObject<HTMLElement | null>, text: string) => {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    return watch(el, () => fit(el, text));
  }, [ref, text]);
};
