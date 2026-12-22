import { isIsoMonth, monthEnd } from "../dates.ts";
import type { IsoDate, IsoMonth, Snapshot } from "../domain.ts";
import { dueDates, type ScheduleEntry } from "../schedule/index.ts";
import { countedEntries } from "./dues.ts";

const EXTRA_PAYCHECK_MONTH = 3;

export interface ThirdPaycheck {
  paydays: IsoDate[];
  routeToSavingsCents: number;
}

export const extraPaychecks = (
  snapshot: Snapshot,
  month: IsoMonth,
): { entry: ScheduleEntry; paydays: IsoDate[] }[] =>
  countedEntries(snapshot)
    .filter((e) => e.kind === "paycheck" && e.cadence.every === "week")
    .map((entry) => ({ entry, paydays: dueDates(entry, `${month}-01`, monthEnd(month)) }))
    .filter((found) => found.paydays.length === EXTRA_PAYCHECK_MONTH);

export const thirdPaycheck = (snapshot: Snapshot, month: IsoMonth): ThirdPaycheck | null => {
  if (!isIsoMonth(month)) return null;
  const [found] = extraPaychecks(snapshot, month);
  return found ? { paydays: found.paydays, routeToSavingsCents: found.entry.amountCents } : null;
};
