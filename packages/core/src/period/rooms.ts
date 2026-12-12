import type { Shade } from "../budget/calendar.ts";
import { flexBudget, heroFigures } from "../budget/hero.ts";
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

const doneFraction = (snapshot: Snapshot, today: IsoDate): number => {
  const settled = snapshot.transactions.filter(
    (t) => !t.pending && monthOf(t.date) === monthOf(today),
  );
  return settled.length === 0 ? 1 : settled.filter((t) => t.reviewed).length / settled.length;
};

export const roomFigures = (snapshot: Snapshot, today: IsoDate): RoomFigures => {
  const month = monthOf(today);
  const hero = heroFigures(snapshot, month, today);
  const flex = flexBudget(snapshot, month);
  return {
    spending: {
      spentCents: hero.spentCents,
      heat: trailingDays(snapshot, today, HEAT_DAYS).map((d) => d.shade),
    },
    review: { count: reviewQueue(snapshot).length, doneFraction: doneFraction(snapshot, today) },
    plan: { flexLeftCents: flex.leftCents, usedFraction: flex.usedFraction },
    wealth: {
      netWorthCents: snapshot.accounts
        .filter((a) => !a.closedOn)
        .reduce((sum, a) => sum + a.balanceCents, 0),
    },
  };
};
