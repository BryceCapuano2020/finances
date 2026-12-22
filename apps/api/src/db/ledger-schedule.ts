import { type ChangeRecord, type ScheduleEntry, scheduleEntryOf } from "@finances/core";

export interface ScheduleReads {
  scheduleEntries(): Promise<ScheduleEntry[]>;
  /** The entry's account now, or when it was deleted. */
  scheduleAccount(id: string): Promise<string | null>;
  /** Which of these ids an entry holds now or held before. */
  takenScheduleIds(ids: string[]): Promise<string[]>;
}

export const scheduleReads = (db: D1Database): ScheduleReads => ({
  async scheduleEntries() {
    const found = await db
      .prepare("SELECT * FROM schedule_entries ORDER BY name, id")
      .all<ChangeRecord>();
    return found.results.map(scheduleEntryOf);
  },
  async takenScheduleIds(ids) {
    const found = await db
      .prepare(
        `WITH asked AS (SELECT value AS id FROM json_each(?))
         SELECT id FROM asked WHERE id IN (SELECT id FROM schedule_entries)
           OR json_array(id) IN
             (SELECT key_json FROM change_rows WHERE tbl = 'schedule_entries')`,
      )
      .bind(JSON.stringify(ids))
      .all<{ id: string }>();
    return found.results.map((r) => r.id);
  },
  async scheduleAccount(id) {
    const current = await db
      .prepare("SELECT account_id FROM schedule_entries WHERE id = ?")
      .bind(id)
      .first<{ account_id: string | null }>();
    if (current) return current.account_id;
    const deleted = await db
      .prepare(
        `SELECT json_extract(before_json, '$.account_id') AS account_id FROM change_rows
         WHERE tbl = 'schedule_entries' AND key_json = json_array(?) AND after_json IS NULL
         ORDER BY rowid DESC LIMIT 1`,
      )
      .bind(id)
      .first<{ account_id: string | null }>();
    return deleted?.account_id ?? null;
  },
});
