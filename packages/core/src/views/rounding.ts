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

/**
 * The only way to round a set of rows to whole dollars. Each row lands on the dollar below or
 * above its exact value, and the rows add up to `shownTotalCents`, which is the rounded exact
 * total unless the caller names a total that is shown elsewhere. Largest remainders get the extra
 * dollars. Rows of either sign work: a total below the floors takes dollars back from the
 * smallest remainders.
 */
export const apportionShown = (
  cents: number[],
  whole = true,
  shownTotalCents = totalShownCents(cents),
): number[] => {
  if (!whole) return cents;
  const floors = cents.map((c) => Math.floor(c / DOLLAR));
  const owed = Math.round(shownTotalCents / DOLLAR) - sumCents(floors);
  const byRemainder = cents
    .map((c, index) => ({ index, remainder: c - (floors[index] ?? 0) * DOLLAR }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  const order = owed >= 0 ? byRemainder : byRemainder.reverse();
  const dollars = [...floors];
  for (let step = 0; step < Math.abs(owed) && order.length > 0; step++) {
    const index = order[step % order.length]?.index ?? 0;
    dollars[index] = (dollars[index] ?? 0) + Math.sign(owed);
  }
  return dollars.map((d) => d * DOLLAR + 0);
};

// The gap between two figures as shown, so the visible arithmetic holds.
export const differenceCents = (a: number, b: number, whole = true): number =>
  shownCents(a, whole) - shownCents(b, whole);

const MAX_RATE = 100;

export const ratePercent = (savedCents: number, incomeCents: number): number | null =>
  incomeCents > 0
    ? Math.max(-MAX_RATE, Math.min(MAX_RATE, Math.round((savedCents * MAX_RATE) / incomeCents)))
    : null;
