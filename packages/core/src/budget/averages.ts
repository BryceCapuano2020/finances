import { monthEnd, monthOf } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { categoryNormals } from "./normals.ts";

export interface CategoryAverage {
  categoryId: string;
  avgMonthCents: number;
  avgToDateCents: number;
}

const shareOfMonth = (month: IsoMonth, today: IsoDate): number => {
  if (month < monthOf(today)) return 1;
  if (month > monthOf(today)) return 0;
  return Number(today.slice(8, 10)) / Number(monthEnd(month).slice(8, 10));
};

export const categoryAverages = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
): CategoryAverage[] => {
  const share = shareOfMonth(month, today);
  return categoryNormals(snapshot, month).map((n) => ({
    categoryId: n.categoryId,
    avgMonthCents: n.normalCents,
    avgToDateCents: Math.round(n.normalCents * share),
  }));
};
