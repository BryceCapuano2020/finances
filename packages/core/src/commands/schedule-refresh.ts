import type { IsoDate, Snapshot } from "../domain.ts";
import { countedTransactions } from "../flows/counted.ts";
import { normalizePayee, type ScheduleEntry, suggest } from "../schedule/index.ts";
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
const savable = (entry: ScheduleEntry): ScheduleEntry => ({
  ...entry,
  name: entry.name
    .slice(0, MAX_NAME)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trim(),
  payees: [...new Map(entry.payees.map((p) => [normalizePayee(p), p.trim()])).values()],
});

/** What sync changes: new and refreshed suggestions, and ones no longer found. */
export const scheduleRefresh = (
  snapshot: Snapshot,
  entries: ScheduleEntry[],
  today: IsoDate,
): ScheduleRefresh => {
  // Which rows count, at their full charge: a payback does not change what a bill costs.
  const counted = new Set(countedTransactions(snapshot).map((t) => t.splitOf ?? t.id));
  const found = suggest(
    snapshot.transactions.filter((t) => counted.has(t.id)),
    entries,
    today,
  ).map(savable);
  const stored = new Map(entries.map((e) => [e.id, e]));
  const ids = new Set(found.map((e) => e.id));
  return {
    save: found.filter((next) => {
      const current = stored.get(next.id);
      return !current || (current.state === "suggested" && !same(current, next));
    }),
    remove: entries.filter((e) => e.state === "suggested" && !ids.has(e.id)).map((e) => e.id),
  };
};
