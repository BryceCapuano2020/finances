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

export const differenceCents = (a: number, b: number, whole = true): number =>
  shownCents(a - b, whole);

const MAX_RATE = 100;

export const ratePercent = (savedCents: number, incomeCents: number): number | null =>
  incomeCents > 0
    ? Math.max(-MAX_RATE, Math.min(MAX_RATE, Math.round((savedCents * MAX_RATE) / incomeCents)))
    : null;
