import { type ScheduleMove, scheduleRecord } from "@finances/core";
import { byIds, changeLog } from "../changes/capture.ts";
import { tracked } from "../changes/tracked.ts";
import { INSERT_ENTRIES } from "./schedule-refresh.ts";

export const writeCarry = async (
  db: D1Database,
  now: () => string,
  { add, change, carried }: ScheduleMove,
): Promise<void> => {
  const at = now();
  const { columns } = tracked("schedule_entries");
  const set = [...columns.filter((c) => c !== "id"), "updated_at"];
  const updates = change.map(({ entry, updatedAt }) => {
    const record = scheduleRecord(entry, at) as Record<string, unknown>;
    return db
      .prepare(
        `UPDATE schedule_entries SET ${set.map((c) => `${c} = ?`).join(", ")}
         WHERE id = ? AND updated_at = ?`,
      )
      .bind(...set.map((c) => record[c]), entry.id, updatedAt);
  });
  await changeLog(db, { kind: "sync", source: "schedule-move" }, now).write(
    [
      byIds(
        "schedule_entries",
        [...add, ...change.map((c) => c.entry)].map((e) => e.id),
      ),
    ],
    [
      db
        .prepare(`${INSERT_ENTRIES} ON CONFLICT(id) DO NOTHING`)
        .bind(JSON.stringify(add.map((e) => scheduleRecord(e, at)))),
      ...updates,
      db
        .prepare(
          `INSERT INTO schedule_carry (id, through, keys_json, entries_json)
           VALUES (1, ?1, ?2, ?3)
           ON CONFLICT(id) DO UPDATE SET through = ?1, keys_json = ?2, entries_json = ?3
           WHERE ?1 >= through`,
        )
        .bind(carried.through, JSON.stringify(carried.keys), JSON.stringify(carried.entries ?? {})),
    ],
  );
};
