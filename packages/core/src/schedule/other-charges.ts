import { addDays, dayNumber } from "../dates.ts";
import type { IsoDate, Transaction } from "../domain.ts";
import { SETTLES_PERCENT, within } from "./amounts.ts";
import { cycleDays, windowDays } from "./cadence.ts";
import type { DueCalendar } from "./due-calendar.ts";
import type { ScheduleEntry } from "./types.ts";

const RECENT_CYCLES = 3;

const nearestDue = (
  entry: ScheduleEntry,
  date: IsoDate,
  window: number,
  calendar: DueCalendar,
): IsoDate | undefined => {
  const day = dayNumber(date);
  let nearest: IsoDate | undefined;
  let away = Number.POSITIVE_INFINITY;
  for (const due of calendar(entry, day - window, day + window)) {
    if (Math.abs(due.day - day) >= away) continue;
    away = Math.abs(due.day - day);
    nearest = due.dueOn;
  }
  return nearest;
};

/**
 * Whether the payee also charges for other things: a recent amount far off the bill's that has no
 * due date of its own, because none is near or other payments already cover the nearest one.
 */
export const chargesForOtherThings = (
  entry: ScheduleEntry,
  charges: Transaction[],
  today: IsoDate,
  calendar: DueCalendar,
): boolean => {
  const since = addDays(today, -Math.ceil(RECENT_CYCLES * cycleDays(entry.cadence)));
  const window = windowDays(entry.cadence);
  const named = charges.map((t) => ({ t, due: nearestDue(entry, t.date, window, calendar) }));
  const paidOn = new Map<IsoDate | undefined, number>();
  for (const { t, due } of named) paidOn.set(due, (paidOn.get(due) ?? 0) + t.amountCents);
  return named.some(({ t, due }) => {
    if (t.date < since || within(t.amountCents, entry.amountCents, SETTLES_PERCENT)) return false;
    const others = (paidOn.get(due) ?? 0) - t.amountCents;
    const covered = others * 4 <= entry.amountCents * 3;
    return due === undefined || covered;
  });
};
