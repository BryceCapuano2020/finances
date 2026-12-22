import { type ChangeActor, type ScheduleRefresh, scheduleRecord } from "@finances/core";
import { byIds, changeLog } from "../changes/capture.ts";
import { tracked } from "../changes/tracked.ts";

const SYNC: ChangeActor = { kind: "sync", source: "schedule" };

export interface ScheduleWrites {
  refreshSchedule(refresh: ScheduleRefresh): Promise<void>;
}

/**
 * Sync's only way into the schedule. Each statement checks the state itself, so a row the owner
 * confirmed or dismissed since it was read is left alone. The log has no agent call, so a sync an
 * assistant started is still logged as sync.
 */
const ALL = [...tracked("schedule_entries").columns, "updated_at"];
const PICKED = ALL.map((c) => `json_extract(value, '$.${c}')`).join(", ");

export const INSERT_ENTRIES = `INSERT INTO schedule_entries (${ALL.join(", ")})
  SELECT ${PICKED} FROM json_each(?) WHERE true`;

export const scheduleWrites = (db: D1Database, now: () => string): ScheduleWrites => {
  const log = changeLog(db, SYNC, now);
  const kept = new Set(["id", "dismissed_edits_json"]);
  const set = ALL.filter((c) => !kept.has(c)).map((c) => `${c} = excluded.${c}`);
  return {
    async refreshSchedule({ save, remove }) {
      const ids = [...save.map((e) => e.id), ...remove];
      if (!ids.length) return;
      const at = now();
      await log.write(
        [byIds("schedule_entries", ids)],
        [
          db
            .prepare(
              `${INSERT_ENTRIES}
               ON CONFLICT(id) DO UPDATE SET ${set.join(", ")}
               WHERE schedule_entries.state = 'suggested'`,
            )
            .bind(JSON.stringify(save.map((e) => scheduleRecord(e, at)))),
          db
            .prepare(
              `DELETE FROM schedule_entries
               WHERE state = 'suggested' AND id IN (SELECT value FROM json_each(?))`,
            )
            .bind(JSON.stringify(remove)),
        ],
      );
    },
  };
};
