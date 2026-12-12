import { addDays } from "../dates.ts";
import type { Transaction } from "../domain.ts";

const LOOK_BACK_DAYS = 30;

const byDate = (a: Transaction, b: Transaction): number =>
  a.date.localeCompare(b.date) || a.id.localeCompare(b.id);

export const linkPaybacks = (transactions: Transaction[]): Transaction[] => {
  const room = new Map<string, number>();
  const moved = new Map<string, Transaction>();
  for (const t of [...transactions].sort(byDate)) {
    if (t.amountCents < 0) {
      room.set(t.id, -t.amountCents);
      continue;
    }
    const earliest = addDays(t.date, -LOOK_BACK_DAYS);
    const target = transactions
      .filter(
        (e) =>
          e.amountCents < 0 &&
          e.categoryId === t.categoryId &&
          e.date <= t.date &&
          e.date >= earliest &&
          (room.get(e.id) ?? 0) >= t.amountCents,
      )
      .sort(byDate)
      .at(-1);
    if (!target) continue;
    room.set(target.id, (room.get(target.id) ?? 0) - t.amountCents);
    moved.set(t.id, { ...t, date: target.date });
  }
  return transactions.map((t) => moved.get(t.id) ?? t);
};
