import {
  addMonths,
  type Transaction as CoreTransaction,
  type IsoDate,
  type IsoMonth,
  monthOf,
  otherByDay,
  type Snapshot,
} from "@finances/core";
import type { Transaction } from "./merchant.ts";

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

export const takeRows = (groups: DayGroup[], limit: number): DayGroup[] => {
  const taken: DayGroup[] = [];
  let left = limit;
  for (const group of groups) {
    if (left <= 0) return taken;
    taken.push(group.items.length > left ? { ...group, items: group.items.slice(0, left) } : group);
    left -= group.items.length;
  }
  return groups.length === taken.length && left >= 0 ? groups : taken;
};

export const shouldGrow = (limit: number, total: number, loading: boolean): boolean =>
  !loading && limit < total;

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

export const splitOther = <T extends { categoryId: string | null }>(
  rows: T[],
  kinds: Map<string, string>,
): { transfers: T[]; rest: T[] } => ({
  transfers: rows.filter((t) => kinds.get(t.categoryId ?? "") === "transfer"),
  rest: rows.filter((t) => kinds.get(t.categoryId ?? "") !== "transfer"),
});
