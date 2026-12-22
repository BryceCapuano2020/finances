import type { LedgerStore } from "@finances/core";
import type { ScheduleReads } from "./ledger-schedule.ts";
import type { SyncRecategorize } from "./write/recategorize.ts";
import type { ScheduleWrites } from "./write/schedule-refresh.ts";

export interface SyncStateWrites {
  reopenReview(ids: string[]): Promise<void>;
}

export type SyncStore = LedgerStore &
  SyncStateWrites &
  SyncRecategorize &
  ScheduleWrites &
  Pick<ScheduleReads, "scheduleEntries">;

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
