import { addDays } from "../dates.ts";
import type { IsoDate } from "../domain.ts";
import { SETTLES_PERCENT, within } from "./amounts.ts";
import { cycleDays, windowDays } from "./cadence.ts";
import type { Lookups, NearDue } from "./lookups.ts";
import type { ScheduleEntry } from "./types.ts";

const RECENT_CYCLES = 3;

const nearestDue = (entry: ScheduleEntry, date: IsoDate, found: Lookups): IsoDate | undefined => {
  const window = windowDays(entry.cadence);
  // The closest, and the earlier of two as close: they come oldest first.
  return found
    .near(entry, date, window, window)
    .reduce<NearDue | undefined>(
      (best, due) => (best && Math.abs(best.days) <= Math.abs(due.days) ? best : due),
      undefined,
    )?.dueOn;
};

/**
 * Whether the payee also charges for other things: a recent amount far off the bill's that has no
 * due date of its own, because none is near or other payments already cover the nearest one.
 */
export const chargesForOtherThings = (
  entry: ScheduleEntry,
  found: Lookups,
  today: IsoDate,
): boolean => {
  const since = addDays(today, -Math.ceil(RECENT_CYCLES * cycleDays(entry.cadence)));
  const named = found
    .named(entry.payees)
    .filter((t) => t.amountCents < 0)
    .map((t) => ({ t, due: nearestDue(entry, t.date, found) }));
  return named.some(({ t, due }) => {
    if (t.date < since || within(t.amountCents, entry.amountCents, SETTLES_PERCENT)) return false;
    const others = named
      .filter((other) => other.t !== t && other.due === due)
      .reduce((sum, other) => sum + other.t.amountCents, 0);
    const covered = others * 4 <= entry.amountCents * 3;
    return due === undefined || covered;
  });
};
