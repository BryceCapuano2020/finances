import type { BudgetLine, IsoMonth } from "../domain.ts";

export const copyForward = (
  budget: BudgetLine[],
  fromMonth: IsoMonth,
  toMonth: IsoMonth,
): BudgetLine[] =>
  budget
    .filter((l) => l.month === fromMonth)
    .map((l) => ({ ...l, month: toMonth, rolloverCents: 0 }));

export const mergeBudgetLines = (lines: BudgetLine[], from: string, into: string): BudgetLine[] => {
  const byMonth = new Map<string, BudgetLine>();
  for (const line of lines) {
    const moved = line.categoryId === from ? { ...line, categoryId: into } : line;
    const key = `${moved.month}|${moved.categoryId}`;
    const held = byMonth.get(key);
    byMonth.set(
      key,
      held
        ? {
            ...held,
            plannedCents: held.plannedCents + moved.plannedCents,
            rolloverCents: held.rolloverCents + moved.rolloverCents,
          }
        : moved,
    );
  }
  return [...byMonth.values()];
};
