export const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid] ?? 0;
  return sorted.length % 2 === 1 ? upper : Math.round((upper + (sorted[mid - 1] ?? 0)) / 2);
};

export const sum = (values: number[]): number => values.reduce((a, b) => a + b, 0);

export const roundTo = (value: number, step: number): number => Math.round(value / step) * step;
