import {
  type ChangeActor,
  type IsoDate,
  type ScheduleEntry,
  type ScheduleRefresh,
  scheduleRecord,
} from "@finances/core";
import { byIds, changeLog } from "../changes/capture.ts";
import { tracked } from "../changes/tracked.ts";

const SYNC: ChangeActor = { kind: "sync", source: "schedule" };

export interface ScheduleWrites {
  refreshSchedule(refresh: ScheduleRefresh, seen: ScheduleEntry[]): Promise<boolean>;
  /** The first suggestions. Writes nothing once the list has ever held an entry. */
  seedSchedule(entries: ScheduleEntry[]): Promise<void>;
}

// A batch logs its own rows with neither side before it writes, so those do not count.
const EVER_LISTED = `SELECT 1 FROM schedule_entries UNION ALL SELECT 1 FROM change_rows
  WHERE tbl = 'schedule_entries' AND (before_json IS NOT NULL OR after_json IS NOT NULL)`;

export const ERASING = "SELECT 1 FROM plaid_locks WHERE name = 'erase'";

/** Cheap, so a read that has nothing to seed does not load a snapshot. */
export const canSeed = async (db: D1Database, from: IsoDate, to: IsoDate): Promise<boolean> =>
  (await db
    .prepare(
      `SELECT 1 WHERE EXISTS (SELECT 1 FROM transactions WHERE date BETWEEN ? AND ?)
         AND NOT EXISTS (${EVER_LISTED}) AND NOT EXISTS (${ERASING})`,
    )
    .bind(from, to)
    .first()) !== null;

/**
 * Sync's only way into the schedule. Each statement checks the state itself, so a row the owner
 * confirmed or dismissed since it was read is left alone. The log has no agent call, so a sync an
 * assistant started is still logged as sync.
 */
const ALL = [...tracked("schedule_entries").columns, "updated_at"];
const PICKED = ALL.map((c) => `json_extract(value, '$.${c}')`).join(", ");

export const INSERT_ENTRIES = `INSERT INTO schedule_entries (${ALL.join(", ")})
  SELECT ${PICKED} FROM json_each(?) WHERE true`;

const UNSEEN = `SELECT 1 FROM schedule_entries o WHERE o.state <> 'suggested' AND NOT EXISTS (
    SELECT 1 FROM json_each(?) s WHERE json_extract(s.value, '$.id') = o.id
      AND json_extract(s.value, '$.payees_json') = o.payees_json
      AND json_extract(s.value, '$.amount_cents') = o.amount_cents)`;

export const scheduleWrites = (db: D1Database, now: () => string): ScheduleWrites => {
  const log = changeLog(db, SYNC, now);
  const kept = new Set(["id", "dismissed_edits_json"]);
  const set = ALL.filter((c) => !kept.has(c)).map((c) => `${c} = excluded.${c}`);
  return {
    async seedSchedule(entries) {
      const at = now();
      await log.write(
        [
          byIds(
            "schedule_entries",
            entries.map((e) => e.id),
          ),
        ],
        [
          db
            .prepare(`${INSERT_ENTRIES} AND NOT EXISTS (${EVER_LISTED}) ON CONFLICT(id) DO NOTHING`)
            .bind(JSON.stringify(entries.map((e) => scheduleRecord(e, at)))),
        ],
      );
    },
    async refreshSchedule({ save, remove }, seen) {
      const ids = [...save.map((e) => e.id), ...remove];
      if (!ids.length) return true;
      const at = now();
      const read = JSON.stringify(seen.map((e) => scheduleRecord(e, at)));
      await log.write(
        [byIds("schedule_entries", ids)],
        [
          db
            .prepare(
              `${INSERT_ENTRIES} AND NOT EXISTS (${UNSEEN})
               ON CONFLICT(id) DO UPDATE SET ${set.join(", ")}
               WHERE schedule_entries.state = 'suggested'`,
            )
            .bind(JSON.stringify(save.map((e) => scheduleRecord(e, at))), read),
          db
            .prepare(
              `DELETE FROM schedule_entries
               WHERE state = 'suggested' AND id IN (SELECT value FROM json_each(?))`,
            )
            .bind(JSON.stringify(remove)),
        ],
      );
      return !(await db.prepare(UNSEEN).bind(read).first());
    },
  };
};
