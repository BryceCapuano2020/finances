import type { Shade } from "../budget/calendar.ts";
import { budgetFor } from "../budget/for-month.ts";
import { heroFigures } from "../budget/hero.ts";
import { countedIn, expenseTransactions, spentCents } from "../budget/spend.ts";
import { addMonths, monthEnd, monthOf } from "../dates.ts";
import type { Cents, IsoDate, Snapshot } from "../domain.ts";
import { netWorthSeries } from "../networth/index.ts";
import { reviewQueue } from "../review/queue.ts";
import { trailingDays } from "./strip.ts";

export interface RoomFigures {
  spending: { spentCents: Cents; heat: Shade[] };
  review: { count: number; doneFraction: number };
  plan: { flexLeftCents: Cents; usedFraction: number };
  wealth: { netWorthCents: Cents; line: Cents[] };
}

const HEAT_DAYS = 14;
const LINE_MONTHS = 12;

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

const wealth = (snapshot: Snapshot, today: IsoDate): RoomFigures["wealth"] => {
  const month = monthOf(today);
  const targets = Array.from({ length: LINE_MONTHS }, (_, i) => {
    const m = addMonths(month, i - (LINE_MONTHS - 1));
    return m === month ? today : monthEnd(m);
  });
  const balances = snapshot.accounts.map((a) => ({
    accountId: a.id,
    date: today,
    balanceCents: a.balanceCents,
  }));
  const input = { accounts: snapshot.accounts, balances, transactions: snapshot.transactions };
  const series = netWorthSeries(input, targets[0] ?? today, today, { backfill: true });
  const line =
    series.length === 0
      ? []
      : targets.map((date) => {
          const point = series.findLast((p) => p.date <= date) ?? series[0];
          return (point?.assetsCents ?? 0) + (point?.liabilitiesCents ?? 0);
        });
  return {
    netWorthCents: snapshot.accounts
      .filter((a) => !a.closedOn)
      .reduce((sum, a) => sum + a.balanceCents, 0),
    line,
  };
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
    wealth: wealth(snapshot, today),
  };
};
