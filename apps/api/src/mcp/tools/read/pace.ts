import {
  type CompareTo,
  comparePeriod,
  differenceCents,
  heroFigures,
  type IsoDate,
  includedFlexible,
  invalidInput,
  lacksCompared,
  landedCurve,
  longerStart,
  monthOf,
  type PeriodKind,
  periodCompareAvailability,
  periodLimits,
  periodOf,
  periodThrough,
  projectedCurve,
  projectedFlexibleCents,
  projectionShown,
  type Snapshot,
  arg as s,
} from "@finances/core";
import type { ToolContext } from "../../contract.ts";
import { historyFrom } from "./load.ts";

export const PACE_KINDS = ["day", "week", "month", "year"] as const;
export const COMPARE_TO = ["usual", "previous", "lastYear"] as const;

export const pace = s.obj({
  from: s.date(),
  to: s.date(),
  compare: s.str(),
  spent_cents: s.cents(),
  current_cents: s.arr(s.cents()),
  reference_cents: s.arr(s.cents()),
  difference_cents: s.opt(s.cents()),
  projected_cents: s.opt(s.arr(s.cents())),
  plan_cents: s.opt(s.cents()),
  left_cents: s.opt(s.cents()),
  days_left: s.opt(s.int(0)),
});

/** A period the app can open is drawn from its window, so it matches. An older one reads all history. */
export const paceOf = async (
  ctx: ToolContext,
  app: Snapshot,
  history: Snapshot,
  kind: PeriodKind,
  date: IsoDate,
  compare: CompareTo | undefined,
) => {
  const period = periodOf(kind, date);
  const limits = periodLimits(history, ctx.today);
  if (period.end < limits.first || period.start > limits.last)
    throw invalidInput(
      "the pace chart runs from the first transaction to next month",
      "Pass a date in that range.",
      {
        pace: "month",
        date: "2030-01-15",
      },
    );
  const onApp = period.end >= periodLimits(app, ctx.today).first;
  const wanted = compare ?? (await ctx.ledger.preferences()).compareTo;
  const longer = onApp && lacksCompared(app, period, wanted);
  const snapshot = onApp && !longer ? app : history;
  const since = longer ? longerStart(ctx.today) : onApp ? historyFrom(ctx) : undefined;
  const to = periodCompareAvailability(snapshot, period, ctx.today, since)[wanted]
    ? wanted
    : "usual";
  const cmp = comparePeriod(includedFlexible(snapshot), period, ctx.today, to, since);
  const reference = cmp.referenceComplete ? cmp.reference : [];
  const last = cmp.current.length - 1;
  const month = monthOf(period.start);
  const hero = kind === "month" ? heroFigures(snapshot, month, ctx.today) : null;
  const curve =
    hero && hero.daysLeft > 0 && projectionShown(periodThrough(period, ctx.today))
      ? projectedCurve(cmp.current, reference)
      : null;
  const end = curve ? projectedFlexibleCents(snapshot, month, ctx.today, to, since) : null;
  return {
    from: period.start,
    to: period.end,
    compare: to,
    spent_cents: cmp.current[last] ?? cmp.spentCents,
    current_cents: cmp.current,
    reference_cents: reference,
    ...(reference.length
      ? { difference_cents: differenceCents(cmp.current[last] ?? 0, reference[last] ?? 0, false) }
      : {}),
    ...(curve ? { projected_cents: end === null ? curve : landedCurve(curve, end) } : {}),
    ...(hero ? { days_left: hero.daysLeft } : {}),
    ...(hero && hero.flexPlanCents > 0
      ? { plan_cents: hero.flexPlanCents, left_cents: hero.flexLeftCents }
      : {}),
  };
};
