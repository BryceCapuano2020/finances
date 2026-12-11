const PAD_SHARE = 0.15;
const FLAT_SHARE = 0.01;

export const paddedExtent = (values: number[]): [number, number] => {
  if (values.length === 0) return [0, 1];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = max === min ? Math.max(Math.abs(max) * FLAT_SHARE, 1) : (max - min) * PAD_SHARE;
  return [min - pad, max + pad];
};
