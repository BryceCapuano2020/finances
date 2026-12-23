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

export { indexTicks } from "@finances/views/hero-hover";
