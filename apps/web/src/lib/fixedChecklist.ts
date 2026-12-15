import {
  billDueDates,
  budgetFor,
  calendarMonth,
  extraBills,
  type IsoDate,
  type IsoMonth,
  type Snapshot,
  type Transaction,
} from "@finances/core";
import { movedToFlexible } from "./budget.ts";

export interface ChecklistRow {
  id: string;
  name: string;
  group: string;
  date: IsoDate | null;
  plannedCents: number;
  spentCents: number;
  unpaidCents: number;
}

const dueFigures = (snapshot: Snapshot, month: IsoMonth, today: IsoDate) => {
  const due = new Map<string, IsoDate>();
  const paid = new Map<string, IsoDate>();
  const owed = new Map<string, number>();
  for (const day of calendarMonth(snapshot, month, today))
    for (const bill of day.bills) {
      const dates = bill.paid ? paid : due;
      if (!bill.paid)
        owed.set(bill.categoryId, (owed.get(bill.categoryId) ?? 0) + bill.amountCents);
      if (!bill.paid && dates.has(bill.categoryId)) continue;
      dates.set(bill.categoryId, day.date);
    }
  const scheduled = billDueDates(snapshot, month, today);
  return {
    dateOf: (categoryId: string): IsoDate | null =>
      due.get(categoryId) ?? paid.get(categoryId) ?? scheduled.get(categoryId) ?? null,
    owedOf: (categoryId: string): number => owed.get(categoryId) ?? 0,
  };
};

export const billRows = (
  snapshot: Snapshot,
  month: IsoMonth,
  today: IsoDate,
  off: string[],
  spending: Transaction[],
  showAll: boolean,
): ChecklistRow[] => {
  const lines = budgetFor(snapshot, month);
  const planned = new Map(lines.map((l) => [l.categoryId, l.plannedCents]));
  const fixedIds = new Set(
    snapshot.categories.filter((c) => c.variability === "fixed").map((c) => c.id),
  );
  const unplanned = !lines.some((l) => fixedIds.has(l.categoryId));
  const current = today.slice(0, 7);
  if (unplanned && month > current)
    for (const day of calendarMonth(snapshot, month, today))
      for (const bill of day.bills)
        planned.set(bill.categoryId, (planned.get(bill.categoryId) ?? 0) + bill.amountCents);
  const hasPlan = new Set(lines.map((l) => l.categoryId));
  const spent = new Map<string, number>();
  const charged = new Map<string, number>();
  for (const t of spending) {
    const id = t.categoryId ?? "";
    spent.set(id, (spent.get(id) ?? 0) - t.amountCents);
    if (t.amountCents < 0) charged.set(id, (charged.get(id) ?? 0) - t.amountCents);
  }
  if (unplanned && month < current)
    for (const [id, cents] of charged)
      if (fixedIds.has(id)) {
        planned.set(id, cents);
        spent.set(id, cents);
      }
  const { dateOf, owedOf } = dueFigures(snapshot, month, today);
  const extra = [...extraBills(snapshot, month, today)].flatMap(([id, bill]) => {
    const c = snapshot.categories.find((x) => x.id === id);
    return !c || c.disabled || off.includes(id)
      ? []
      : [
          {
            id,
            name: c.name,
            group: c.group,
            date: dateOf(id),
            plannedCents: bill.paidCents + bill.dueCents,
            spentCents: bill.paidCents,
            unpaidCents: bill.dueCents,
          },
        ];
  });
  return [
    ...snapshot.categories
      .filter((c) => c.variability === "fixed" && c.kind === "expense" && !c.disabled)
      .filter((c) => !off.includes(c.id))
      .flatMap((c) => {
        const plannedCents = planned.get(c.id) ?? 0;
        const spentCents = spent.get(c.id) ?? 0;
        const shown =
          hasPlan.has(c.id) ||
          plannedCents > 0 ||
          (showAll && !movedToFlexible(lines.length > 0, false, spentCents));
        if (!shown) return [];
        return [
          {
            id: c.id,
            name: c.name,
            group: c.group,
            date: dateOf(c.id),
            plannedCents,
            spentCents,
            unpaidCents: owedOf(c.id),
          },
        ];
      }),
    ...extra,
  ].sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9") || a.name.localeCompare(b.name));
};

export const billStatus = (row: ChecklistRow, today: IsoDate): "late" | "paid" | null => {
  if (row.plannedCents === 0) return null;
  if (row.unpaidCents > 0) return row.date !== null && row.date < today ? "late" : null;
  return row.spentCents > 0 ? "paid" : null;
};
