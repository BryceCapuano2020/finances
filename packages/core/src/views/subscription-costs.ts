import type { IsoDate, Snapshot } from "../domain.ts";
import { type ScheduleEntry, yearlyEntryCents } from "../schedule/index.ts";
import { shownCents, sumCents, type ViewOptions } from "./rounding.ts";

const counts = (entry: ScheduleEntry, today: IsoDate): boolean =>
  entry.kind === "subscription" &&
  (entry.state === "confirmed" || (entry.state === "suggested" && entry.strength === "strong")) &&
  (entry.endsOn === null || entry.endsOn > today) &&
  entry.cadence.every !== "unknown";

const billedYearly = ({ cadence }: ScheduleEntry) =>
  cadence.every === "month" && cadence.interval === 12;

export const subscriptionCosts = (
  snapshot: Snapshot,
  today: IsoDate,
  { whole = true }: ViewOptions = {},
) => {
  const costs = (snapshot.schedule ?? [])
    .filter((e) => counts(e, today))
    .map((entry) => ({ entry, cents: shownCents(Math.abs(yearlyEntryCents(entry)), whole) }));
  return {
    rows: new Map(costs.filter((c) => !billedYearly(c.entry)).map((c) => [c.entry.id, c.cents])),
    totalCents: costs.length > 0 ? sumCents(costs.map((c) => c.cents)) : null,
  };
};
