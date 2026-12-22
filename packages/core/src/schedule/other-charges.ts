import { addDays, daysBetween } from "../dates.ts";
import type { IsoDate, Transaction } from "../domain.ts";
import { SETTLES_PERCENT, within } from "./amounts.ts";
import { cycleDays, dueDates, windowDays } from "./cadence.ts";
import { payeeMatches } from "./payee.ts";
import type { ScheduleEntry } from "./types.ts";

const RECENT_CYCLES = 3;

const nearestDue = (entry: ScheduleEntry, date: IsoDate): IsoDate | undefined => {
  const window = windowDays(entry.cadence);
  const away = (due: IsoDate) => Math.abs(daysBetween(date, due));
  return dueDates(entry, addDays(date, -window), addDays(date, window)).sort(
    (a, b) => away(a) - away(b) || a.localeCompare(b),
  )[0];
};

/**
 * Whether the payee also charges for other things: a recent amount far off the bill's that has no
 * due date of its own, because none is near or other payments already cover the nearest one.
 */
export const chargesForOtherThings = (
  entry: ScheduleEntry,
  rows: Transaction[],
  today: IsoDate,
): boolean => {
  const since = addDays(today, -Math.ceil(RECENT_CYCLES * cycleDays(entry.cadence)));
  const named = rows
    .filter((t) => t.amountCents < 0 && payeeMatches(entry.payees, t))
    .map((t) => ({ t, due: nearestDue(entry, t.date) }));
  return named.some(({ t, due }) => {
    if (t.date < since || within(t.amountCents, entry.amountCents, SETTLES_PERCENT)) return false;
    const others = named
      .filter((other) => other.t !== t && other.due === due)
      .reduce((sum, other) => sum + other.t.amountCents, 0);
    const covered = others * 4 <= entry.amountCents * 3;
    return due === undefined || covered;
  });
};
