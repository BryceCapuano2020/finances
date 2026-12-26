export interface SyncRun {
  id: string;
  itemId: string;
  cursorBefore: string | null;
  cursorAfter: string | null;
  startedAt: string;
  finishedAt: string | null;
  undoneAt: string | null;
  counts: Record<string, number>;
}

interface Row {
  id: string;
  item_id: string;
  cursor_before: string | null;
  cursor_after: string | null;
  started_at: string;
  finished_at: string | null;
  undone_at: string | null;
  counts_json: string | null;
}

const toRun = (r: Row): SyncRun => ({
  id: r.id,
  itemId: r.item_id,
  cursorBefore: r.cursor_before,
  cursorAfter: r.cursor_after,
  startedAt: r.started_at,
  finishedAt: r.finished_at,
  undoneAt: r.undone_at,
  counts: r.counts_json ? (JSON.parse(r.counts_json) as Record<string, number>) : {},
});

const undoneAt = (db: D1Database, id: string, now: string) =>
  db.prepare("UPDATE plaid_sync_runs SET undone_at = ? WHERE id = ?").bind(now, id);

export const syncRuns = (db: D1Database) => ({
  async start(id: string, itemId: string, cursorBefore: string | null, now: string) {
    await db
      .prepare(
        "INSERT INTO plaid_sync_runs (id, item_id, cursor_before, started_at) VALUES (?, ?, ?, ?)",
      )
      .bind(id, itemId, cursorBefore, now)
      .run();
  },
  async finish(id: string, cursorAfter: string, counts: Record<string, number>, now: string) {
    await db
      .prepare(
        "UPDATE plaid_sync_runs SET cursor_after = ?, counts_json = ?, finished_at = ? WHERE id = ?",
      )
      .bind(cursorAfter, JSON.stringify(counts), now, id)
      .run();
  },
  async get(id: string): Promise<SyncRun | null> {
    const row = await db
      .prepare("SELECT * FROM plaid_sync_runs WHERE id = ?")
      .bind(id)
      .first<Row>();
    return row ? toRun(row) : null;
  },
  async newest(itemId: string): Promise<SyncRun | null> {
    const row = await db
      .prepare(
        `SELECT * FROM plaid_sync_runs WHERE item_id = ? AND undone_at IS NULL
           AND EXISTS (SELECT 1 FROM change_batches WHERE session_id = plaid_sync_runs.id)
         ORDER BY started_at DESC, rowid DESC LIMIT 1`,
      )
      .bind(itemId)
      .first<Row>();
    return row ? toRun(row) : null;
  },
  async pending(itemId: string): Promise<SyncRun[]> {
    const { results } = await db
      .prepare(
        "SELECT * FROM plaid_sync_runs WHERE item_id = ? AND undone_at IS NULL ORDER BY started_at DESC, rowid DESC",
      )
      .bind(itemId)
      .all<Row>();
    return results.map(toRun);
  },
  /** Every run of the item, undone or not: a redo brings an undone run's rows back without clearing `undone_at`. */
  async all(itemId: string): Promise<SyncRun[]> {
    const { results } = await db
      .prepare(
        "SELECT * FROM plaid_sync_runs WHERE item_id = ? ORDER BY started_at DESC, rowid DESC",
      )
      .bind(itemId)
      .all<Row>();
    return results.map(toRun);
  },
  async finishedSince(stamp: string): Promise<SyncRun[]> {
    const { results } = await db
      .prepare(
        `SELECT * FROM plaid_sync_runs WHERE started_at >= ? AND finished_at IS NOT NULL
         ORDER BY started_at, rowid`,
      )
      .bind(stamp)
      .all<Row>();
    return results.map(toRun);
  },
  undone: (id: string, now: string) => undoneAt(db, id, now),
  async markUndone(id: string, now: string) {
    await undoneAt(db, id, now).run();
  },
  async discard(id: string) {
    await db.prepare("DELETE FROM plaid_sync_runs WHERE id = ?").bind(id).run();
  },
  async forget(itemId: string) {
    await db.prepare("DELETE FROM plaid_sync_runs WHERE item_id = ?").bind(itemId).run();
  },
});

export type SyncRuns = ReturnType<typeof syncRuns>;
