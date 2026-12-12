import type { IsoDate, Transaction } from "@finances/core";

export interface DayGroup {
  date: IsoDate;
  items: Transaction[];
}

export const groupByDay = (transactions: Transaction[]): DayGroup[] => {
  const byDate = new Map<IsoDate, Transaction[]>();
  for (const t of transactions) byDate.set(t.date, [...(byDate.get(t.date) ?? []), t]);
  return [...byDate.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, items]) => ({ date, items }));
};

export const reviewCount = (transactions: Transaction[]): number =>
  transactions.filter((t) => !t.reviewed).length;
