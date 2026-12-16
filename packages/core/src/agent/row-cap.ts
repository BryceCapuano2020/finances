const HOT_PERCENT = 90;

export const rowCapUse = (rows: number, cap: number): { percent: number; hot: boolean } => {
  const percent = cap <= 0 ? 100 : Math.min(100, Math.round((rows / cap) * 100));
  return { percent, hot: percent >= HOT_PERCENT };
};
