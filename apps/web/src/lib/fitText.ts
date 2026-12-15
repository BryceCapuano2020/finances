export const FIT_SCALES = [1, 0.9, 0.8, 0.75] as const;

export const fitStep = (scrollWidth: number, clientWidth: number, current: number): number => {
  const natural = scrollWidth / (FIT_SCALES[current] ?? 1);
  const index = FIT_SCALES.findIndex((scale) => natural * scale <= clientWidth);
  return index === -1 ? FIT_SCALES.length - 1 : index;
};

export const isCut = (scrollWidth: number, clientWidth: number): boolean =>
  scrollWidth > clientWidth;
