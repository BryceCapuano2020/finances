export const durationMs = (value: string): number => {
  const match = /^(\d*\.?\d+)(ms|s)$/.exec(value.trim());
  if (!match) return 0;
  return Math.round(Number(match[1]) * (match[2] === "s" ? 1000 : 1));
};

export const exitMs = (): number => {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return 0;
  return durationMs(getComputedStyle(document.documentElement).getPropertyValue("--dur-fast"));
};

const LAYERS = ".palette, .scrim, .drawer, .drawer-scrim, .picker, .menu-popover, .rv-pop";
const classesOf = (el: Element) => [...el.classList].filter((c) => c !== "leaving").join(" ");

const dropLeavingTwins = (el: HTMLElement) => {
  if (!el.matches(LAYERS)) return;
  for (const ghost of document.querySelectorAll<HTMLElement>(".leaving")) {
    if (ghost.tagName === el.tagName && classesOf(ghost) === classesOf(el)) ghost.remove();
  }
};

const GHOST_ATTRIBUTES = ["id", "data-layer", "data-tx-editor", "tabindex"];

const ghostOf = (el: HTMLElement): HTMLElement => {
  const ghost = el.cloneNode(true) as HTMLElement;
  for (const name of GHOST_ATTRIBUTES) ghost.removeAttribute(name);
  ghost.classList.add("leaving");
  ghost.setAttribute("inert", "");
  ghost.setAttribute("aria-hidden", "true");
  return ghost;
};

export const leaveRef = (el: HTMLElement | null) => {
  if (!el) return;
  dropLeavingTwins(el);
  return () => {
    const ms = exitMs();
    if (!ms || !el.parentNode) return;
    const ghost = ghostOf(el);
    el.after(ghost);
    setTimeout(() => ghost.remove(), ms);
  };
};
