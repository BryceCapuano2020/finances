import {
  type Carried,
  type ChangeRecord,
  type IsoDate,
  type MoveSources,
  type RecurringStream,
  type Snapshot,
  scheduleEntryOf,
} from "@finances/core";
import { ERASING } from "./write/schedule-refresh.ts";

export interface CarryReads {
  snapshot(from: IsoDate, to: IsoDate): Promise<Snapshot>;
  recurringDecisions(): Promise<MoveSources["decisions"]>;
}

const rows = async (db: D1Database, sql: string) =>
  (await db.prepare(sql).all<ChangeRecord>()).results;

export const hasNewDecisions = async (db: D1Database): Promise<boolean> => {
  const found = await db
    .prepare(
      `SELECT NOT EXISTS (${ERASING}) AND (NOT EXISTS (SELECT 1 FROM schedule_carry) OR EXISTS (
         SELECT 1 FROM recurring_decisions d, schedule_carry c
         WHERE d.decided_at > c.through OR (d.decided_at = c.through AND
           d.stream_key || '|' || d.decision NOT IN (SELECT value FROM json_each(c.keys_json)))
       )) AS due`,
    )
    .first<{ due: number }>();
  return found?.due === 1;
};

const streamOf = (r: ChangeRecord) =>
  ({
    id: r.id,
    source: r.source,
    merchant: r.merchant,
    cadence: r.cadence,
    amountCents: r.amount_cents,
    accountId: r.account_id,
    categoryId: r.category_id,
    lastDate: r.last_date,
    nextDate: r.next_date,
    ...(r.decision === "rejected" ? { rejected: true } : {}),
  }) as unknown as RecurringStream;

const carriedOf = async (db: D1Database): Promise<Carried | null> => {
  const found = await db
    .prepare("SELECT through, keys_json, entries_json FROM schedule_carry")
    .first<{ through: string; keys_json: string; entries_json: string }>();
  return found
    ? {
        through: found.through,
        keys: JSON.parse(found.keys_json),
        entries: JSON.parse(found.entries_json),
      }
    : null;
};

export const carrySources = async (
  db: D1Database,
  reads: CarryReads,
  today: IsoDate,
): Promise<MoveSources> => {
  const carried = await carriedOf(db);
  const [snapshot, decisions, streams, entries, deleted, merges] = await Promise.all([
    reads.snapshot("0000-01-01", today),
    reads.recurringDecisions(),
    rows(
      db,
      `SELECT s.*, d.decision FROM recurring_streams s
       LEFT JOIN recurring_decisions d ON d.stream_key = s.id ORDER BY s.id`,
    ),
    rows(db, "SELECT * FROM schedule_entries ORDER BY name, id"),
    rows(
      db,
      `SELECT r.before_json, b.at FROM change_rows r JOIN change_batches b ON b.id = r.batch_id
       WHERE r.tbl = 'schedule_entries' AND r.after_json IS NULL
         AND json_extract(r.before_json, '$.state') <> 'suggested'`,
    ),
    rows(db, "SELECT from_id, into_id FROM category_merges"),
  ]);
  return {
    snapshot,
    decisions,
    streams: streams.map(streamOf),
    entries: entries.map((r) => ({ ...scheduleEntryOf(r), updatedAt: String(r.updated_at) })),
    deleted: deleted.map((r) => ({
      entry: scheduleEntryOf(JSON.parse(String(r.before_json))),
      at: String(r.at),
    })),
    mergedCategories: Object.fromEntries(merges.map((r) => [r.from_id, String(r.into_id)])),
    carried,
    today,
  };
};
