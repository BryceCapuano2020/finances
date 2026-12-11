import type { IsoDate, Transaction } from "@finances/core";

export interface DayGroup {
  date: IsoDate;
  totalCents: number;
  items: Transaction[];
}

export const groupByDay = (transactions: Transaction[]): DayGroup[] => {
  const byDate = new Map<IsoDate, Transaction[]>();
  for (const t of transactions) byDate.set(t.date, [...(byDate.get(t.date) ?? []), t]);
  return [...byDate.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, items]) => ({
      date,
      items,
      totalCents: items.reduce((sum, t) => sum + t.amountCents, 0),
    }));
};

export const reviewCount = (transactions: Transaction[]): number =>
  transactions.filter((t) => !t.reviewed).length;
