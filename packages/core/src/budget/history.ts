import type { IsoMonth, Snapshot, Transaction } from "../domain.ts";
import { monthSpendByCategory } from "./older.ts";
import { firstLoadedMonth } from "./older-range.ts";
import { completeMonthsBefore, inMonth, spentCents } from "./spend.ts";

export const spendHistory = (snapshot: Snapshot, month: IsoMonth, count: number) => {
  const months = completeMonthsBefore(snapshot, month, count, firstLoadedMonth(snapshot));
  const before = snapshot.older?.before ?? "";
  const older = new Map(
    months.filter((m) => `${m}-01` < before).map((m) => [m, monthSpendByCategory(snapshot, m)]),
  );
  const spentIn = (m: IsoMonth, rows: Transaction[], of: (categoryId: string) => boolean) => {
    const totals = older.get(m);
    return totals
      ? [...totals].reduce((sum, [id, cents]) => (of(id) ? sum + cents : sum), 0)
      : spentCents(inMonth(rows, m));
  };
  const spentBefore = (categoryId: string) => months.some((m) => older.get(m)?.has(categoryId));
  return { months, spentIn, spentBefore };
};

export const hasSpendHistory = (snapshot: Snapshot, month: IsoMonth, count: number): boolean =>
  spendHistory(snapshot, month, count).months.length > 0;
