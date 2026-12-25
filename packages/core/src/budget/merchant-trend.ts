import { addMonths, monthOf } from "../dates.ts";
import type { Cents, IsoMonth, Snapshot } from "../domain.ts";
import { sourceMerchantOf } from "../merchant/source.ts";
import { CATEGORY_MONTHS } from "./category-view.ts";
import { countedSpending } from "./spend.ts";

export const merchantTrends = (
  snapshot: Snapshot,
  categoryId: string,
  month: IsoMonth,
): Map<string, (Cents | null)[]> => {
  const first = snapshot.transactions.map((t) => t.date).sort()[0];
  const months = Array.from({ length: CATEGORY_MONTHS }, (_, i) =>
    addMonths(month, i + 1 - CATEGORY_MONTHS),
  );
  const blank = months.map((m) => (first && m >= monthOf(first) ? 0 : null));
  const trends = new Map<string, (Cents | null)[]>();
  months.forEach((m, i) => {
    for (const row of countedSpending(snapshot, m, true)) {
      if (row.categoryId !== categoryId) continue;
      const id = sourceMerchantOf(row);
      const trend = trends.get(id) ?? [...blank];
      trend[i] = (trend[i] ?? 0) - row.amountCents;
      trends.set(id, trend);
    }
  });
  return trends;
};
