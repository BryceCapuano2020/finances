export interface TransactionState {
  id: string;
  categoryId: string | null;
  merchant: string;
  tagIds?: string[];
  countAsSpending?: boolean;
}

export interface RuleRestoreWrites {
  restoreStates(rows: TransactionState[]): Promise<void>;
}

export const ruleRestoreWrites = (db: D1Database): RuleRestoreWrites => ({
  async restoreStates(rows) {
    if (!rows.length) return;
    await db.batch(
      rows.flatMap((t) => [
        db
          .prepare("UPDATE transactions SET category_id = ?, merchant = ? WHERE id = ?")
          .bind(t.categoryId, t.merchant, t.id),
        db.prepare("DELETE FROM transaction_tags WHERE transaction_id = ?").bind(t.id),
        ...(t.tagIds ?? []).map((tagId) =>
          db
            .prepare(
              `INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id)
               SELECT ?, id FROM tags WHERE id = ?`,
            )
            .bind(t.id, tagId),
        ),
        db
          .prepare(
            "UPDATE transaction_overrides SET count_as_spending = ? WHERE transaction_id = ?",
          )
          .bind(t.countAsSpending === undefined ? null : Number(t.countAsSpending), t.id),
      ]),
    );
  },
});
