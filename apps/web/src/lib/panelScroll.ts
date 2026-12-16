export const panelScrollBy = (panel: { top: number; bottom: number }, visibleBottom: number) => {
  if (panel.bottom - panel.top > visibleBottom || panel.top < 0) return Math.floor(panel.top);
  return Math.max(0, Math.ceil(panel.bottom - visibleBottom));
};
