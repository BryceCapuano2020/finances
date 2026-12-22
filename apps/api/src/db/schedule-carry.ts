import { type ScheduleEntry, type ScheduleMove, scheduleMove } from "@finances/core";
import { type CarryReads, carrySources, hasNewDecisions } from "./ledger-schedule-carry.ts";
import { writeCarry } from "./write/schedule-carry.ts";

const overlaid = (entries: ScheduleEntry[], { add, change }: ScheduleMove): ScheduleEntry[] => {
  const known = new Set(entries.map((e) => e.id));
  const changed = new Map(change.map((c) => [c.entry.id, c.entry]));
  return [
    ...entries.map((e) => changed.get(e.id) ?? e),
    ...add.filter((e) => !known.has(e.id)),
  ].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
};

export const carriedSchedule = async (
  db: D1Database,
  now: () => string,
  reads: CarryReads,
  stored: () => Promise<ScheduleEntry[]>,
): Promise<ScheduleEntry[]> => {
  let move: ScheduleMove | null = null;
  try {
    if (await hasNewDecisions(db)) {
      move = scheduleMove(await carrySources(db, reads, now().slice(0, 10)));
      await writeCarry(db, now, move);
      return stored();
    }
  } catch (error) {
    console.error("bill decisions were not carried to the schedule", error);
    if (move) return overlaid(await stored(), move);
  }
  return stored();
};
