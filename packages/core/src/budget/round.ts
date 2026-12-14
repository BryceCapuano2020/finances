const DOLLAR = 100;

export const roundedToDollars = (cents: number[]): number[] => {
  const total = Math.round(cents.reduce((sum, c) => sum + c, 0) / DOLLAR);
  const floors = cents.map((c) => Math.floor(c / DOLLAR));
  const extra = total - floors.reduce((sum, d) => sum + d, 0);
  const order = cents
    .map((c, index) => ({ index, remainder: c - Math.floor(c / DOLLAR) * DOLLAR }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  const dollars = [...floors];
  for (const { index } of order.slice(0, Math.max(0, extra)))
    dollars[index] = (dollars[index] ?? 0) + 1;
  return dollars.map((d) => d * DOLLAR);
};

export const roundedByKey = (cents: Map<string, number>): Map<string, number> => {
  const keys = [...cents.keys()].sort();
  const dollars = roundedToDollars(keys.map((key) => cents.get(key) ?? 0));
  return new Map(keys.map((key, i) => [key, dollars[i] ?? 0]));
};
