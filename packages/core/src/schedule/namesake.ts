import type { Transaction } from "../domain.ts";
import { SHIFT_DAYS } from "./calendar.ts";
import { dayOf } from "./days.ts";
import type { DueCalendar } from "./due-calendar.ts";
import { normalizePayee } from "./payee.ts";
import type { ScheduleEntry } from "./types.ts";

const FILLER = new Set(
  "the and of bill payment pay autopay online monthly subscription membership service services".split(
    " ",
  ),
);

const MOST_REMEMBERED = 20_000;
const remembered = new Map<string, string[]>();

const mainWords = (name: string): string[] => {
  const known = remembered.get(name);
  if (known) return known;
  if (remembered.size >= MOST_REMEMBERED) remembered.clear();
  const words = normalizePayee(name)
    .split(" ")
    .filter((word) => word && !FILLER.has(word));
  remembered.set(name, words);
  return words;
};

export const sharesMainWords = (a: string, b: string): boolean => {
  const [first, second] = [mainWords(a), mainWords(b)];
  const [short, long] = first.length <= second.length ? [first, second] : [second, first];
  return short.length > 0 && short.every((word) => long.includes(word));
};

export const onDueDate = (calendar: DueCalendar, entry: ScheduleEntry, t: Transaction) => {
  const day = dayOf(t.date);
  return calendar(entry, day - SHIFT_DAYS, day + SHIFT_DAYS).length > 0;
};
