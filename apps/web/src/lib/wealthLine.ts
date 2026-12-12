import { addMonths, type IsoDate, monthEnd, monthOf } from "@finances/core";
import type { SeriesPoint } from "./networth.ts";

const MONTHS = 12;

export const monthEndLine = (series: SeriesPoint[], today: IsoDate): number[] => {
  const first = series[0];
  if (!first) return [];
  const month = monthOf(today);
  return Array.from({ length: MONTHS }, (_, i) => {
    const m = addMonths(month, i - (MONTHS - 1));
    const target = m === month ? today : monthEnd(m);
    return (series.findLast((p) => p.date <= target) ?? first).cents;
  });
};
