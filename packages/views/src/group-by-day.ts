import {
  addMonths,
  type Transaction as CoreTransaction,
  type IsoDate,
  type IsoMonth,
  monthOf,
  otherByDay,
  type Snapshot,
} from "@finances/core";

export interface DayGroup<T = CoreTransaction> {
  date: IsoDate;
  items: T[];
}

export const groupByDay = <T extends { date: IsoDate }>(transactions: T[]): DayGroup<T>[] => {
  const byDate = new Map<IsoDate, T[]>();
  for (const t of transactions) {
    const day = byDate.get(t.date);
    if (day) day.push(t);
    else byDate.set(t.date, [t]);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, items]) => ({ date, items }));
};

const monthsBetween = (from: IsoDate, to: IsoDate): IsoMonth[] => {
  const months: IsoMonth[] = [];
  for (let m = monthOf(from); m <= monthOf(to); m = addMonths(m, 1)) months.push(m);
  return months;
};

export const otherInRange = (
  snapshot: Snapshot,
  from: IsoDate,
  to: IsoDate,
): Map<IsoDate, CoreTransaction[]> => {
  const days = new Map<IsoDate, CoreTransaction[]>();
  for (const month of monthsBetween(from, to))
    for (const [date, rows] of otherByDay(snapshot, month))
      if (date >= from && date <= to) days.set(date, rows);
  return days;
};

export { splitTransfers as splitOther } from "@finances/core";
