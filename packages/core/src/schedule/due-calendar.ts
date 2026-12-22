import { addDays, dayNumber } from "../dates.ts";
import type { IsoDate, Transaction } from "../domain.ts";
import { dueDates } from "./cadence.ts";
import type { ScheduleEntry } from "./types.ts";

export interface DueDay {
  dueOn: IsoDate;
  day: number;
}

const DAYS_BACK = 400;
const DAYS_AHEAD = 40;

const firstFrom = (dues: DueDay[], day: number): number => {
  let low = 0;
  let high = dues.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((dues[middle] as DueDay).day < day) low = middle + 1;
    else high = middle;
  }
  return low;
};

export const dueCalendar = (rows: Transaction[], today: IsoDate) => {
  const start = addDays(rows[0]?.date ?? today, -DAYS_BACK);
  const end = addDays(today, DAYS_AHEAD);
  const known = new Map<ScheduleEntry, DueDay[]>();
  const allFor = (entry: ScheduleEntry): DueDay[] => {
    let dues = known.get(entry);
    if (!dues) {
      dues = dueDates(entry, start, end).map((dueOn) => ({ dueOn, day: dayNumber(dueOn) }));
      known.set(entry, dues);
    }
    return dues;
  };
  return (entry: ScheduleEntry, fromDay: number, toDay: number): DueDay[] => {
    const dues = allFor(entry);
    return dues.slice(firstFrom(dues, fromDay), firstFrom(dues, toDay + 1));
  };
};

export type DueCalendar = ReturnType<typeof dueCalendar>;
