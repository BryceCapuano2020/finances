import { addDays, type ScheduleEntry, scheduleRefresh } from "@finances/core";
import { type CarryReads, hasNewDecisions } from "./ledger-schedule-carry.ts";
import { canSeed, scheduleWrites } from "./write/schedule-refresh.ts";

const HISTORY_DAYS = 730;

/**
 * A list nothing was ever written to gets its suggestions on the first read, not at the next
 * sync. One the owner emptied has been written to, so it stays empty.
 */
export const firstSchedule = async (
  db: D1Database,
  now: () => string,
  reads: CarryReads,
  entries: ScheduleEntry[],
  stored: () => Promise<ScheduleEntry[]>,
): Promise<ScheduleEntry[]> => {
  if (entries.length) return entries;
  try {
    const today = now().slice(0, 10);
    const from = addDays(today, -HISTORY_DAYS);
    // A read or sync that met this one may have written since `entries` was read.
    if (!(await canSeed(db, from, today))) return stored();
    // Old decisions still waiting to be carried may turn down what would be suggested.
    if (await hasNewDecisions(db)) return entries;
    const snapshot = await reads.snapshot(from, today);
    const { save } = scheduleRefresh(snapshot, [], today);
    if (save.length) await scheduleWrites(db, now).seedSchedule(save);
    return stored();
  } catch (error) {
    console.error("bills were not suggested on first read", error);
    return entries;
  }
};
