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
const refits = new Map<Element, () => void>();
let shared: ResizeObserver | null = null;

const watch = (el: HTMLElement, refit: () => void) => {
  // Read every row first and write only the few that are cut. A write between two reads
  // makes the browser lay out the whole list again, so mixing them costs more per row as the
  // list grows.
  shared ??= new ResizeObserver((entries) => {
    const cut = entries.filter((e) => e.target instanceof HTMLElement && needsFit(e.target));
    for (const entry of cut) refits.get(entry.target)?.();
  });
  refits.set(el, refit);
  shared.observe(el);
  return () => {
    refits.delete(el);
    shared?.unobserve(el);
  };
};

export const useFitText = (ref: RefObject<HTMLElement | null>, text: string) => {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    return watch(el, () => fit(el, text));
  }, [ref, text]);
};
