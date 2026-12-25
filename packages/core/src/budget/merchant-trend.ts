import { addMonths, monthOf } from "../dates.ts";
import type { Cents, IsoMonth, Snapshot } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { CATEGORY_MONTHS } from "./category-view.ts";
import { countedSpending } from "./spend.ts";

const MIN_FULL_MONTHS = 3;

export const merchantTrends = (
  snapshot: Snapshot,
  categoryId: string,
  month: IsoMonth,
): Map<string, (Cents | null)[]> => {
  const first = snapshot.transactions.map((t) => t.date).sort()[0];
  const months = Array.from({ length: CATEGORY_MONTHS }, (_, i) =>
    addMonths(month, i + 1 - CATEGORY_MONTHS),
  ).filter((m) => m < monthOf(snapshot.asOf));
  const blank = months.map((m) => (first && m >= monthOf(first) ? 0 : null));
  const trends = new Map<string, (Cents | null)[]>();
  const tooNew = new Set<string>();
  months.forEach((m, i) => {
    for (const row of countedSpending(snapshot, m, true)) {
      if (row.categoryId !== categoryId) continue;
      const id = sourceMerchantOf(row);
      if (!trends.has(id) && months.length - i < MIN_FULL_MONTHS) tooNew.add(id);
      const trend = trends.get(id) ?? [...blank];
      trend[i] = (trend[i] ?? 0) - row.amountCents;
      trends.set(id, trend);
    }
  });
  for (const id of tooNew) trends.delete(id);
  return trends;
};
