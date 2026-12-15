import { type ChangeBatch, WHOLE_RECORD } from "../changes/types.ts";
import { addDays, addMonths, daysBetween, monthEnd, monthOf } from "../dates.ts";
import type { Cents, DatedBalance, Goal, IsoDate, IsoMonth } from "../domain.ts";
import { MAX_PROJECTED_MONTHS } from "./progress.ts";

export interface SavedPoint {
  date: IsoDate;
  cents: Cents;
}

export type PaceStatus = "ahead" | "behind";

export interface GoalPace {
  saved: SavedPoint[];
  pace: SavedPoint[];
  status: PaceStatus | null;
  gapCents: Cents | null;
  projected: SavedPoint | null;
  projectedMonth: IsoMonth | null;
  late: boolean;
}

const DAYS_PER_MONTH = 30.4375;

const monthsBetween = (from: IsoDate, to: IsoDate): number =>
  Math.max(0, daysBetween(from, to) / DAYS_PER_MONTH);

const ratePerMonth = (goal: Goal, start: SavedPoint): number => {
  if (goal.monthlyPlannedCents > 0) return goal.monthlyPlannedCents;
  if (!goal.targetMonth) return 0;
  const months = Math.max(1, monthsBetween(start.date, monthEnd(goal.targetMonth)));
  return Math.max(0, (goal.targetCents - start.cents) / months);
};

export const goalPace = (
  goal: Goal,
  history: SavedPoint[],
  savedCents: Cents,
  today: IsoDate,
): GoalPace => {
  const earlier = history
    .filter((p) => p.date < today)
    .sort((a, b) => a.date.localeCompare(b.date));
  const saved = [...earlier, { date: today, cents: savedCents }];
  const start = saved[0] as SavedPoint;
  const rate = ratePerMonth(goal, start);
  const remaining = goal.targetCents - savedCents;
  const monthsLeft = rate > 0 && remaining > 0 ? Math.ceil(remaining / rate) : 0;
  const projectedMonth =
    monthsLeft > 0 && monthsLeft <= MAX_PROJECTED_MONTHS
      ? addMonths(monthOf(today), monthsLeft)
      : null;
  const projected = projectedMonth
    ? { date: `${projectedMonth}-15`, cents: goal.targetCents }
    : null;
  const late = !!projectedMonth && !!goal.targetMonth && projectedMonth > goal.targetMonth;
  const none = { saved, pace: [], status: null, gapCents: null, projected, projectedMonth, late };
  if (!goal.targetMonth || saved.length < 2 || rate <= 0 || monthOf(start.date) === monthOf(today))
    return none;
  const expected = Math.min(
    goal.targetCents,
    Math.round(start.cents + rate * monthsBetween(start.date, today)),
  );
  const reach = Math.max(0, goal.targetCents - start.cents) / rate;
  const finish = addDays(start.date, Math.round(reach * DAYS_PER_MONTH));
  return {
    ...none,
    pace: [start, { date: finish, cents: goal.targetCents }],
    status: savedCents >= expected ? "ahead" : "behind",
    gapCents: savedCents - expected,
  };
};

export const accountSavedSeries = (rows: DatedBalance[], accountIds: string[]): SavedPoint[] => {
  const linked = new Set(accountIds);
  const byDate = new Map<IsoDate, Cents>();
  for (const r of rows)
    if (linked.has(r.accountId)) byDate.set(r.date, (byDate.get(r.date) ?? 0) + r.balanceCents);
  const dates = [...byDate.keys()].sort();
  return dates
    .filter((date, i) => monthOf(date) !== monthOf(dates[i + 1] ?? "") || i === dates.length - 1)
    .map((date) => ({ date, cents: Math.max(0, byDate.get(date) ?? 0) }));
};

const savedAfter = (field: string, after: unknown): number | null => {
  if (field === "current_cents") return typeof after === "number" ? after : null;
  if (field === WHOLE_RECORD && typeof after === "object" && after !== null) {
    const value = (after as Record<string, unknown>).current_cents;
    return typeof value === "number" ? value : null;
  }
  return null;
};

export const changeSavedSeries = (batches: ChangeBatch[], goalId: string): SavedPoint[] =>
  batches
    .filter((b) => !b.undoneBy)
    .flatMap((b) =>
      b.rows.flatMap((r) => {
        const cents =
          r.entity === "goal" && r.entityId === goalId ? savedAfter(r.field, r.after) : null;
        return cents === null ? [] : [{ date: b.at.slice(0, 10), cents }];
      }),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
