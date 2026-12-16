const CANDIDATES =
  'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]';

const isTabbable = (el: HTMLElement): boolean => {
  if (el.matches(":disabled") || el.closest("[inert]")) return false;
  if (Number(el.getAttribute("tabindex") ?? 0) < 0) return false;
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
};

const tabbables = (layer: HTMLElement): HTMLElement[] =>
  [...layer.querySelectorAll<HTMLElement>(CANDIDATES)].filter(isTabbable);

export const trapTab = (
  event: { key: string; shiftKey: boolean; preventDefault: () => void },
  layer: HTMLElement,
): void => {
  if (event.key !== "Tab") return;
  event.preventDefault();
  const items = tabbables(layer);
  if (items.length === 0) {
    layer.focus();
    return;
  }
  const at = items.indexOf(document.activeElement as HTMLElement);
  const next = event.shiftKey
    ? (at <= 0 ? items.length : at) - 1
    : at < 0 || at === items.length - 1
      ? 0
      : at + 1;
  items[next]?.focus();
};
