const PAD_SHARE = 0.15;
const FLAT_SHARE = 0.01;

export const paddedExtent = (values: number[]): [number, number] => {
  if (values.length === 0) return [0, 1];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = max === min ? Math.max(Math.abs(max) * FLAT_SHARE, 1) : (max - min) * PAD_SHARE;
  return [min - pad, max + pad];
};

export const nearestIndex = (fraction: number, count: number): number =>
  count <= 1 ? 0 : Math.round(Math.min(1, Math.max(0, fraction)) * (count - 1));

export const dateTicks = (count: number, ticks: number): number[] => {
  if (count <= 0) return [];
  if (count === 1) return [0];
  const n = Math.min(ticks, count);
  return Array.from({ length: n }, (_, i) => Math.round((i * (count - 1)) / (n - 1)));
};
