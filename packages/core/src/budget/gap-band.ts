const MIN_GAP_CENTS = 2500;
const MIN_GAP_RATIO = 0.15;

export const isMeaningfulGap = (gapCents: number, usualCents: number): boolean =>
  Math.abs(gapCents) > Math.max(MIN_GAP_CENTS, MIN_GAP_RATIO * usualCents);
