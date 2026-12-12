import { addDays } from "../dates.ts";
import type { Transaction } from "../domain.ts";

const LOOK_BACK_DAYS = 30;

const byDate = (a: Transaction, b: Transaction): number =>
  a.date.localeCompare(b.date) || a.id.localeCompare(b.id);

export const paybackTargets = (transactions: Transaction[]): Map<string, string> => {
  const expenses = new Map(transactions.filter((t) => t.amountCents < 0).map((t) => [t.id, t]));
  const room = new Map([...expenses].map(([id, t]) => [id, -t.amountCents]));
  const targets = new Map<string, string>();
  const credits = transactions.filter((t) => t.amountCents > 0).sort(byDate);

  const link = (credit: Transaction, expense: Transaction): void => {
    room.set(expense.id, (room.get(expense.id) ?? 0) - credit.amountCents);
    targets.set(credit.id, expense.id);
  };

  for (const credit of credits) {
    const named = typeof credit.paybackOf === "string" ? expenses.get(credit.paybackOf) : undefined;
    if (named) link(credit, named);
  }
  for (const credit of credits) {
    if (credit.paybackOf === null || targets.has(credit.id)) continue;
    const earliest = addDays(credit.date, -LOOK_BACK_DAYS);
    const target = [...expenses.values()]
      .filter(
        (e) =>
          e.categoryId === credit.categoryId &&
          e.date <= credit.date &&
          e.date >= earliest &&
          (room.get(e.id) ?? 0) >= credit.amountCents,
      )
      .sort(byDate)
      .at(-1);
    if (target) link(credit, target);
  }
  return targets;
};

export const linkPaybacks = (transactions: Transaction[]): Transaction[] => {
  const targets = paybackTargets(transactions);
  const dates = new Map(transactions.map((t) => [t.id, t.date]));
  return transactions.map((t) => {
    const target = targets.get(t.id);
    const date = target ? dates.get(target) : undefined;
    return date ? { ...t, date } : t;
  });
};
