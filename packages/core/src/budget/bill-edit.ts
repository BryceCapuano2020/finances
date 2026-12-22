import type { BudgetLine, IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import type { ScheduleEntry } from "../schedule/index.ts";
import { monthBills, scheduleOf } from "./dues.ts";
import { budgetFor } from "./for-month.ts";

export interface BillAmountEdit {
  entry: ScheduleEntry;
  lines: BudgetLine[];
}

export const billAmountEdit = (
  snapshot: Snapshot,
  entryId: string,
  amountCents: number,
  month: IsoMonth,
  today: IsoDate,
): BillAmountEdit | null => {
  const found = scheduleOf(snapshot).find((e) => e.id === entryId);
  if (!found) return null;
  const cents = Math.sign(found.amountCents) * Math.abs(amountCents);
  const entry: ScheduleEntry = {
    ...found,
    amountCents: cents,
    ...(cents === found.amountCents ? {} : { amountFrom: today }),
    state: "confirmed",
    strength: null,
  };
  const due = monthBills(snapshot, month, today).filter(
    (d) => d.entry.categoryId !== null && d.entry.categoryId === found.categoryId,
  );
  const planned = due.reduce((sum, d) => sum + Math.abs(d.entry.amountCents), 0);
  const line = budgetFor(snapshot, month).find((l) => l.categoryId === found.categoryId);
  if (!line || line.plannedCents !== planned) return { entry, lines: [] };
  const own = due.filter((d) => d.entryId === entryId).length;
  const moved = planned + own * (Math.abs(amountCents) - Math.abs(found.amountCents));
  const later = snapshot.budget.filter(
    (l) => l.categoryId === line.categoryId && l.month > month && l.plannedCents === planned,
  );
  const lines = [{ ...line, month }, ...later].map((l) => ({ ...l, plannedCents: moved }));
  return { entry, lines: moved === planned ? [] : lines };
};

export interface BillAmount {
  id: string;
  amountCents: number;
}

export const billPlanMoves = (
  snapshot: Snapshot,
  amounts: BillAmount[],
  month: IsoMonth,
  today: IsoDate,
): BudgetLine[] => {
  const moved = new Map<string, BudgetLine>();
  let current = snapshot;
  for (const { id, amountCents } of amounts) {
    const edit = billAmountEdit(current, id, amountCents, month, today);
    if (!edit) continue;
    for (const line of edit.lines) moved.set(`${line.month}|${line.categoryId}`, line);
    current = {
      ...current,
      schedule: scheduleOf(current).map((e) => (e.id === id ? edit.entry : e)),
      budget: [
        ...current.budget.filter((l) => !moved.has(`${l.month}|${l.categoryId}`)),
        ...moved.values(),
      ],
    };
  }
  return [...moved.values()];
};
