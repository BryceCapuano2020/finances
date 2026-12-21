const DOLLAR = 100;

export interface ViewOptions {
  whole?: boolean;
}

export const shownCents = (cents: number, whole = true): number => {
  if (!whole) return cents;
  const rounded = Math.round(Math.abs(cents) / DOLLAR) * DOLLAR;
  return cents < 0 && rounded > 0 ? -rounded : rounded;
};

export const sumCents = (cents: number[]): number => cents.reduce((total, c) => total + c, 0);

export const totalShownCents = (cents: number[], whole = true): number =>
  shownCents(sumCents(cents), whole);

export const apportionShown = (cents: number[], whole = true): number[] => {
  if (!whole) return cents;
  const floors = cents.map((c) => Math.floor(c / DOLLAR));
  const extra = Math.round(totalShownCents(cents) / DOLLAR) - sumCents(floors);
  const byRemainder = cents
    .map((c, index) => ({ index, remainder: c - Math.floor(c / DOLLAR) * DOLLAR }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  const dollars = [...floors];
  for (const { index } of byRemainder.slice(0, extra)) dollars[index] = (dollars[index] ?? 0) + 1;
  return dollars.map((d) => d * DOLLAR);
};

// The gap between two figures as shown, so the visible arithmetic holds.
export const differenceCents = (a: number, b: number, whole = true): number =>
  shownCents(a, whole) - shownCents(b, whole);

const MAX_RATE = 100;

export const ratePercent = (savedCents: number, incomeCents: number): number | null =>
  incomeCents > 0
    ? Math.max(-MAX_RATE, Math.min(MAX_RATE, Math.round((savedCents * MAX_RATE) / incomeCents)))
    : null;
