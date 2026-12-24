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

// Each step runs over every row before the next one starts, so the browser lays the list out a
// few times in all and not once per row.
const fitAll = (els: HTMLElement[]) => {
  for (const el of els) reset(el);
  const cut = els.flatMap((el) => {
    const { text, box } = widths(el);
    return isCut(text, box) ? [{ el, scale: FIT_SCALES[fitStep(text, box, 0)] ?? 1 }] : [];
  });
  const sized = cut.map(({ el, scale }) => ({
    el,
    size: Number.parseFloat(getComputedStyle(el).fontSize) * scale,
    line: el.offsetHeight,
  }));
  for (const { el, size, line } of sized) {
    el.style.fontSize = `${size}px`;
    el.style.lineHeight = `${line}px`;
  }
  const stillCut = sized.filter(({ el }) => {
    const { text, box } = widths(el);
    return isCut(text, box);
  });
  for (const { el } of stillCut) el.title = watched.get(el)?.text ?? "";
};

// One observer serves every FitText, so the browser keeps a single observation list
// no matter how many rows are mounted.
type Watched = { text: string; width: number };
const watched = new Map<Element, Watched>();
let shared: ResizeObserver | null = null;
let frame = 0;
let windowWidth = 0;
let pending = new Set<Element>();

const flush = () => {
  const batch = pending;
  pending = new Set();
  fitAll([...batch].filter((el) => el instanceof HTMLElement).filter(needsFit));
};

const schedule = () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(flush);
};

// A font that arrives after the first fit changes the text width but not the box, so the
// observer stays quiet. Each batch of font loads ends when the font set is ready again.
// WebKit can finish a batch without a loadingdone event, so ready is the signal.
const refitAll = () => {
  for (const target of watched.keys()) pending.add(target);
  schedule();
};

const onFontsLoading = () => void document.fonts.ready.then(refitAll);

// A name can need another size while its box keeps its width: a shrunk name whose row widens, or
// a row content-visibility skipped through a resize. Observing again reports each once it is drawn.
const onWindowResize = () => {
  if (window.innerWidth === windowWidth) return;
  windowWidth = window.innerWidth;
  for (const [target, item] of watched) {
    item.width = -1;
    shared?.unobserve(target);
    shared?.observe(target);
  }
};

const watch = (el: HTMLElement, text: string) => {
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
    if (pending.size > 0) schedule();
  });
  // No width yet: the first observation always checks, so rows never read layout when they mount.
  watched.set(el, { text, width: -1 });
  shared.observe(el);
  if (watched.size === 1) {
    document.fonts.addEventListener("loading", onFontsLoading);
    windowWidth = window.innerWidth;
    window.addEventListener("resize", onWindowResize);
    if (document.fonts.status === "loading") onFontsLoading();
  }
  return () => {
    watched.delete(el);
    pending.delete(el);
    shared?.unobserve(el);
    if (watched.size > 0) return;
    document.fonts.removeEventListener("loading", onFontsLoading);
    window.removeEventListener("resize", onWindowResize);
  };
};

export const useFitText = (ref: RefObject<HTMLElement | null>, text: string) => {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    return watch(el, text);
  }, [ref, text]);
};
