import type { IsoDate, Snapshot } from "../domain.ts";
import { countedTransactions } from "../flows/counted.ts";
import { pairedIds } from "../flows/net.ts";
import {
  isCarried,
  isQuiet,
  normalizePayee,
  type ScheduleEntry,
  suggest,
} from "../schedule/index.ts";
import { MAX_NAME } from "./schedule-input.ts";
import { scheduleRecord } from "./schedule-row.ts";

export interface ScheduleRefresh {
  save: ScheduleEntry[];
  remove: string[];
}

const synced = (e: ScheduleEntry) =>
  JSON.stringify(scheduleRecord({ ...e, dismissedEdits: [] }, ""));

const same = (a: ScheduleEntry, b: ScheduleEntry) => synced(a) === synced(b);

/** Bank text can be longer, and hold one payee under many store numbers. */
export const savable = (entry: ScheduleEntry): ScheduleEntry => ({
  ...entry,
  name: entry.name
    .slice(0, MAX_NAME)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trim(),
  payees: [...new Map(entry.payees.map((p) => [normalizePayee(p), p.trim()])).values()],
});

export const chargesOf = (snapshot: Snapshot) => {
  const counted = new Set(countedTransactions(snapshot).map((t) => t.splitOf ?? t.id));
  return snapshot.transactions.filter((t) => counted.has(t.id));
};

/** What sync changes: new and refreshed suggestions, and ones no longer found. */
export const scheduleRefresh = (
  snapshot: Snapshot,
  entries: ScheduleEntry[],
  today: IsoDate,
): ScheduleRefresh => {
  const charges = chargesOf(snapshot);
  const { categories, transactions } = snapshot;
  const found = suggest(charges, entries, today, categories, transactions, pairedIds(snapshot)).map(
    savable,
  );
  const stored = new Map(entries.map((e) => [e.id, e]));
  const ids = new Set(found.map((e) => e.id));
  return {
    save: found.filter((next) => {
      const current = stored.get(next.id);
      return !current || (current.state === "suggested" && !same(current, next));
    }),
    remove: entries
      .filter(
        (e) =>
          e.state === "suggested" && (isCarried(e) ? isQuiet(e, charges, today) : !ids.has(e.id)),
      )
      .map((e) => e.id),
  };
};
