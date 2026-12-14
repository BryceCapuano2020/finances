export interface SeriesPoint {
  date: string;
  cents: number;
}

export const alignEnd = (series: SeriesPoint[], endCents: number): SeriesPoint[] => {
  const last = series.at(-1);
  if (!last) return series;
  const shift = endCents - last.cents;
  return shift === 0 ? series : series.map((p) => ({ ...p, cents: p.cents + shift }));
};
