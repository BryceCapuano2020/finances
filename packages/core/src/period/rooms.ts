import type { Shade } from "../budget/calendar.ts";
import { budgetFor } from "../budget/for-month.ts";
import { heroFigures } from "../budget/hero.ts";
import { countedIn, expenseTransactions, spentCents } from "../budget/spend.ts";
import { monthOf } from "../dates.ts";
import type { Cents, IsoDate, Snapshot } from "../domain.ts";
import { reviewQueue } from "../review/queue.ts";
import { trailingDays } from "./strip.ts";

export interface RoomFigures {
  spending: { spentCents: Cents; heat: Shade[] };
  review: { count: number; doneFraction: number };
  plan: { flexLeftCents: Cents; usedFraction: number };
  wealth: { netWorthCents: Cents };
}

const HEAT_DAYS = 14;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

const doneFraction = (snapshot: Snapshot, today: IsoDate): number => {
  const settled = snapshot.transactions.filter(
    (t) => !t.pending && monthOf(t.date) === monthOf(today),
  );
  return settled.length === 0 ? 1 : settled.filter((t) => t.reviewed).length / settled.length;
};

const usedFraction = (snapshot: Snapshot, today: IsoDate): number => {
  const month = monthOf(today);
  const flexible = new Set(
    snapshot.categories.filter((c) => c.variability === "flexible").map((c) => c.id),
  );
  const lines = budgetFor(snapshot, month).filter((l) => flexible.has(l.categoryId));
  const budget = lines.reduce((sum, l) => sum + l.plannedCents + l.rolloverCents, 0);
  const ids = new Set(lines.map((l) => l.categoryId));
  const counted = countedIn(snapshot, expenseTransactions(snapshot), month);
  const spent = spentCents(counted.filter((t) => ids.has(t.categoryId ?? "")));
  return budget <= 0 ? 0 : clamp01(spent / budget);
};

export const roomFigures = (snapshot: Snapshot, today: IsoDate): RoomFigures => {
  const hero = heroFigures(snapshot, monthOf(today), today);
  return {
    spending: {
      spentCents: hero.spentCents,
      heat: trailingDays(snapshot, today, HEAT_DAYS).map((d) => d.shade),
    },
    review: { count: reviewQueue(snapshot).length, doneFraction: doneFraction(snapshot, today) },
    plan: { flexLeftCents: hero.flexLeftCents, usedFraction: usedFraction(snapshot, today) },
    wealth: {
      netWorthCents: snapshot.accounts
        .filter((a) => !a.closedOn)
        .reduce((sum, a) => sum + a.balanceCents, 0),
    },
  };
};
