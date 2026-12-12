const PAD_SHARE = 0.15;
const FLAT_SHARE = 0.01;

export const paddedExtent = (values: number[]): [number, number] => {
  if (values.length === 0) return [0, 1];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = max === min ? Math.max(Math.abs(max) * FLAT_SHARE, 1) : (max - min) * PAD_SHARE;
  return [min - pad, max + pad];
};

export const spreadLabels = (ys: number[], gap: number, lo: number, hi: number): number[] => {
  const order = ys.map((_, i) => i).sort((a, b) => (ys[a] ?? 0) - (ys[b] ?? 0));
  const out = [...ys];
  let floor = lo - gap;
  for (const i of order) {
    out[i] = Math.max(ys[i] ?? 0, floor + gap);
    floor = out[i] ?? 0;
  }
  let ceil = hi + gap;
  for (const i of order.toReversed()) {
    out[i] = Math.min(out[i] ?? 0, ceil - gap);
    ceil = out[i] ?? 0;
  }
  return out;
};

export const indexTicks = (last: number, count: number): number[] =>
  last <= 1 || count < 2
    ? [1]
    : [
        ...new Set(
          Array.from({ length: count }, (_, i) => 1 + Math.round((i * (last - 1)) / (count - 1))),
        ),
      ];
