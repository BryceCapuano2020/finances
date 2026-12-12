import type { LedgerStore, Transaction } from "@finances/core";

export interface SyncStateWrites {
  recategorize(rows: Pick<Transaction, "id" | "categoryId" | "merchant">[]): Promise<void>;
  reopenReview(ids: string[]): Promise<void>;
}

export type SyncStore = LedgerStore & SyncStateWrites;

export const syncStateWrites = (db: D1Database): SyncStateWrites => ({
  async recategorize(rows) {
    if (!rows.length) return;
    await db.batch(
      rows.map((t) =>
        db
          .prepare("UPDATE transactions SET category_id = ?, merchant = ? WHERE id = ?")
          .bind(t.categoryId, t.merchant, t.id),
      ),
    );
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
