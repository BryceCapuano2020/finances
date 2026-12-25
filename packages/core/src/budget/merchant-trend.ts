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
  const seasoned = new Set<string>();
  const start = first && monthOf(first) < (months[0] ?? month) ? monthOf(first) : months[0];
  const lastSeasoned = months.at(-MIN_FULL_MONTHS) ?? "";
  for (let m = start; m && m <= (months.at(-1) ?? ""); m = addMonths(m, 1)) {
    const i = months.indexOf(m);
    for (const row of countedSpending(snapshot, m, true)) {
      if (row.categoryId !== categoryId) continue;
      const id = sourceMerchantOf(row);
      if (m <= lastSeasoned) seasoned.add(id);
      if (i < 0) continue;
      const trend = trends.get(id) ?? [...blank];
      trend[i] = (trend[i] ?? 0) - row.amountCents;
      trends.set(id, trend);
    }
  }
  return new Map([...trends].filter(([id]) => seasoned.has(id)));
};
