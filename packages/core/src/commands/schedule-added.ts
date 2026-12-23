import type { IsoDate, Transaction } from "../domain.ts";
import { addedCountsFrom, type ScheduleEntry } from "../schedule/index.ts";
import { merged, type SaveSchedule, saveScheduleEntry } from "./schedule.ts";

type Item = SaveSchedule["entries"][number];

const withCountsFrom = (
  item: Item,
  stored: ScheduleEntry[],
  transactions: Transaction[],
  today: IsoDate,
): Item => {
  if (!item.create) return item;
  const { countsFrom: _, ...typed } = item;
  const checked = merged(typed, null, today);
  if ("problem" in checked) return typed;
  const countsFrom = addedCountsFrom(checked.entry, stored, transactions, today);
  return countsFrom ? { ...typed, countsFrom } : typed;
};

export const asAdded = (
  raw: unknown,
  stored: ScheduleEntry[],
  transactions: Transaction[],
): unknown => {
  const parsed = saveScheduleEntry.parse(raw);
  if (!parsed.ok || !parsed.value.today) return raw;
  const { entries, today } = parsed.value;
  return {
    ...parsed.value,
    entries: entries.map((item) => withCountsFrom(item, stored, transactions, today)),
  };
};
