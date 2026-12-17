const isRealOpener = (el: Element | null | undefined): el is HTMLElement =>
  el instanceof HTMLElement &&
  el.isConnected &&
  el !== document.body &&
  el !== document.documentElement;

/** Return focus to the element that opened something, or to the page heading when it is gone. */
export const restoreFocus = (opener: Element | null | undefined): void => {
  const target = isRealOpener(opener) ? opener : document.querySelector<HTMLElement>("main h1");
  target?.focus({ preventScroll: true });
};
