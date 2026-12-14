import type { LedgerStore, Transaction } from "@finances/core";

export interface SyncStateWrites {
  recategorize(
    rows: (Pick<Transaction, "id" | "categoryId" | "merchant"> &
      Pick<Partial<Transaction>, "tagIds" | "countAsSpending">)[],
  ): Promise<void>;
  reopenReview(ids: string[]): Promise<void>;
}

export type SyncStore = LedgerStore & SyncStateWrites;

export type RecategorizedRow = Parameters<SyncStateWrites["recategorize"]>[0][number];

export const recategorizeStatements = (db: D1Database, rows: RecategorizedRow[]) => {
  const now = new Date().toISOString();
  return rows.flatMap((t) => [
    db
      .prepare("UPDATE transactions SET category_id = ?, merchant = ? WHERE id = ?")
      .bind(t.categoryId, t.merchant, t.id),
    ...(t.tagIds ?? []).map((tagId) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id)
               SELECT ?, id FROM tags WHERE id = ?`,
        )
        .bind(t.id, tagId),
    ),
    ...(t.countAsSpending === false
      ? [
          db
            .prepare(
              `INSERT INTO transaction_overrides (transaction_id, count_as_spending, updated_at)
                   SELECT id, 0, ? FROM transactions WHERE id = ?
                   ON CONFLICT(transaction_id) DO UPDATE SET
                     count_as_spending = COALESCE(count_as_spending, 0)`,
            )
            .bind(now, t.id),
        ]
      : []),
  ]);
};

export const syncStateWrites = (db: D1Database): SyncStateWrites => ({
  async recategorize(rows) {
    if (!rows.length) return;
    await db.batch(recategorizeStatements(db, rows));
  },

  async reopenReview(ids) {
    if (!ids.length) return;
    await db.batch(
      ids.flatMap((id) => [
        db.prepare("UPDATE transactions SET reviewed = 0 WHERE id = ?").bind(id),
        db
          .prepare("UPDATE transaction_overrides SET reviewed = 0 WHERE transaction_id = ?")
          .bind(id),
      ]),
    );
  },
});
