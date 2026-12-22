import { dayNumber } from "../dates.ts";
import type { Transaction } from "../domain.ts";
import { SHIFT_DAYS } from "./calendar.ts";
import type { DueCalendar } from "./due-calendar.ts";
import { normalizePayee } from "./payee.ts";
import type { ScheduleEntry } from "./types.ts";

const FILLER = new Set(
  "the and of bill payment pay autopay online monthly subscription membership service services".split(
    " ",
  ),
);

const mainWords = (name: string): string[] =>
  normalizePayee(name)
    .split(" ")
    .filter((word) => word && !FILLER.has(word));

/** Every main word of the shorter name is in the longer one. */
export const sharesMainWords = (a: string, b: string): boolean => {
  const [short, long] = [mainWords(a), mainWords(b)].sort((x, y) => x.length - y.length) as [
    string[],
    string[],
  ];
  return short.length > 0 && short.every((word) => long.includes(word));
};

export const onDueDate = (calendar: DueCalendar, entry: ScheduleEntry, t: Transaction) => {
  const day = dayNumber(t.date);
  return calendar(entry, day - SHIFT_DAYS, day + SHIFT_DAYS).length > 0;
};
