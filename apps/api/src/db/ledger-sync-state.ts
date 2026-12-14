import type { LedgerStore } from "@finances/core";
import type { SyncRecategorize } from "./write/recategorize.ts";

export interface SyncStateWrites {
  reopenReview(ids: string[]): Promise<void>;
}

export type SyncStore = LedgerStore & SyncStateWrites & SyncRecategorize;

export const syncStateWrites = (db: D1Database): SyncStateWrites => ({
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
