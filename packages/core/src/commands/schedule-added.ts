import type { IsoDate, Transaction } from "../domain.ts";
import { addedAnchor, type ScheduleEntry } from "../schedule/index.ts";
import { merged, type SaveSchedule, saveScheduleEntry } from "./schedule.ts";

type Item = SaveSchedule["entries"][number];

const fromNextDate = (
  item: Item,
  stored: ScheduleEntry[],
  transactions: Transaction[],
  today: IsoDate,
): Item => {
  const checked = item.create && merged(item, null, today);
  if (!checked || "problem" in checked) return item;
  const anchor = addedAnchor(checked.entry, stored, transactions, today);
  return anchor === checked.entry.anchor ? item : { ...item, anchor };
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
    entries: entries.map((item) => fromNextDate(item, stored, transactions, today)),
  };
};
