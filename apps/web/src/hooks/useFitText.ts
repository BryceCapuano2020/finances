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

export const useFitText = (ref: RefObject<HTMLElement | null>, text: string) => {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    // No width yet: the first observation always fits, so rows never read layout in this effect.
    let width = -1;
    // Fit after delivery: resizing the observed element inside the callback makes
    // WebKit raise "ResizeObserver loop completed with undelivered notifications".
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width ?? width;
      if (next === width) return;
      width = next;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fit(el, text));
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [ref, text]);
};
