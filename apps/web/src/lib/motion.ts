export const exitMs = (): number => {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return 0;
  const value = getComputedStyle(document.documentElement).getPropertyValue("--dur-fast");
  return Number.parseFloat(value) || 0;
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
  return () => {
    const ms = exitMs();
    if (!ms || !el.parentNode) return;
    const ghost = ghostOf(el);
    el.after(ghost);
    setTimeout(() => ghost.remove(), ms);
  };
};
