import { addDays } from "../dates.ts";
import type { Transaction } from "../domain.ts";

const LOOK_BACK_DAYS = 30;

const byDate = (a: Transaction, b: Transaction): number =>
  a.date.localeCompare(b.date) || a.id.localeCompare(b.id);

export const paybackTargets = (transactions: Transaction[]): Map<string, string> => {
  const expenses = transactions.filter((t) => t.amountCents < 0);
  const room = new Map(expenses.map((t) => [t.id, -t.amountCents]));
  const targets = new Map<string, string>();
  for (const credit of transactions.filter((t) => t.amountCents > 0).sort(byDate)) {
    const earliest = addDays(credit.date, -LOOK_BACK_DAYS);
    const target = expenses
      .filter(
        (e) =>
          e.categoryId === credit.categoryId &&
          e.date <= credit.date &&
          e.date >= earliest &&
          (room.get(e.id) ?? 0) >= credit.amountCents,
      )
      .sort(byDate)
      .at(-1);
    if (!target) continue;
    room.set(target.id, (room.get(target.id) ?? 0) - credit.amountCents);
    targets.set(credit.id, target.id);
  }
  return targets;
};

export const linkPaybacks = (transactions: Transaction[]): Transaction[] => {
  const targets = paybackTargets(transactions);
  const dates = new Map(transactions.map((t) => [t.id, t.date]));
  return transactions.map((t) => {
    const date = dates.get(targets.get(t.id) ?? "");
    return date ? { ...t, date } : t;
  });
};
