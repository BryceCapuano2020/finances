import type {
  BudgetLine,
  IsoMonth,
  PaybackLink,
  SavedFilter,
  Tag,
  TransferPair,
} from "@finances/core";
import {
  type BudgetLineRow,
  type BudgetSettingsInput,
  type BudgetSettingsRow,
  flag,
  type SavedFilterRow,
  type StoredBudgetSettings,
  type TagRow,
  type TransferPairRow,
  toBudgetLine,
  toBudgetSettings,
  toSavedFilter,
  toTag,
  toTransferPair,
  toViewSettings,
  type ViewSettings,
  type ViewSettingsRow,
} from "./ledger-rows.ts";

type RecurringDecisionValue = "confirmed" | "rejected";

export interface RecurringDecision {
  streamKey: string;
  decision: RecurringDecisionValue;
  decidedAt: string;
}

export interface LedgerDailyEdits {
  setRecurringDecision(
    streamKey: string,
    decision: RecurringDecisionValue,
  ): Promise<RecurringDecision>;
  confirmTransferPair(outId: string, inId: string): Promise<TransferPair | null>;
  deleteTransferPair(id: string): Promise<boolean>;
  createPaybackLink(chargeId: string, paybackId: string): Promise<PaybackLink>;
  deletePaybackLink(id: string): Promise<boolean>;
  createTag(name: string): Promise<Tag>;
  updateTag(id: string, name: string): Promise<Tag | null>;
  deleteTag(id: string): Promise<boolean>;
  setTransactionTags(transactionId: string, tagIds: string[]): Promise<boolean>;
  createSavedFilter(input: Omit<SavedFilter, "id">): Promise<SavedFilter>;
  updateSavedFilter(
    id: string,
    patch: Partial<Omit<SavedFilter, "id">>,
  ): Promise<SavedFilter | null>;
  deleteSavedFilter(id: string): Promise<boolean>;
  saveBudgetSettings(settings: BudgetSettingsInput): Promise<StoredBudgetSettings>;
  saveViewSettings(settings: ViewSettings): Promise<ViewSettings>;
  copyPreviousBudget(month: IsoMonth): Promise<BudgetLine[]>;
}

const previousMonth = (month: IsoMonth): IsoMonth => {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 7);
};

export const ledgerDailyEdits = (
  db: D1Database,
  newId: () => string,
  now: () => string,
): LedgerDailyEdits => {
  const run = (sql: string, ...params: unknown[]) =>
    db
      .prepare(sql)
      .bind(...params)
      .run();
  const first = <Row>(sql: string, ...params: unknown[]) =>
    db
      .prepare(sql)
      .bind(...params)
      .first<Row>();
  const removed = async (sql: string, id: string) => (await run(sql, id)).meta.changes > 0;
  const manualId = () => `manual:${newId()}`;

  const filterById = async (id: string) => {
    const row = await first<SavedFilterRow>("SELECT * FROM saved_filters WHERE id = ?", id);
    return row && toSavedFilter(row);
  };

  return {
    async setRecurringDecision(streamKey, decision) {
      const decidedAt = now();
      await run(
        `INSERT INTO recurring_decisions (stream_key, decision, decided_at) VALUES (?, ?, ?)
         ON CONFLICT(stream_key) DO UPDATE SET decision = excluded.decision, decided_at = excluded.decided_at`,
        streamKey,
        decision,
        decidedAt,
      );
      return { streamKey, decision, decidedAt };
    },

    async confirmTransferPair(outId, inId) {
      const r = await run(
        `INSERT INTO transfer_pairs (id, out_id, in_id, confirmed)
         SELECT ?, ?, ?, 1 WHERE EXISTS (SELECT 1 FROM transactions WHERE id = ?)
           AND EXISTS (SELECT 1 FROM transactions WHERE id = ?)
         ON CONFLICT(out_id, in_id) DO UPDATE SET confirmed = 1, dismissed = 0`,
        manualId(),
        outId,
        inId,
        outId,
        inId,
      );
      if (r.meta.changes === 0) return null;
      const row = await first<TransferPairRow>(
        "SELECT * FROM transfer_pairs WHERE out_id = ? AND in_id = ?",
        outId,
        inId,
      );
      return row && toTransferPair(row);
    },

    deleteTransferPair: (id) =>
      removed(
        "UPDATE transfer_pairs SET dismissed = 1, confirmed = 0 WHERE id = ? AND dismissed = 0",
        id,
      ),

    async createPaybackLink(chargeId, paybackId) {
      const link = { id: manualId(), chargeId, paybackId, confirmed: true };
      await db.batch([
        db.prepare("DELETE FROM payback_links WHERE payback_id = ?").bind(paybackId),
        db
          .prepare(
            "INSERT INTO payback_links (id, charge_id, payback_id, confirmed) VALUES (?, ?, ?, 1)",
          )
          .bind(link.id, chargeId, paybackId),
      ]);
      return link;
    },

    deletePaybackLink: (id) =>
      removed(
        "UPDATE payback_links SET dismissed = 1, confirmed = 0 WHERE id = ? AND dismissed = 0",
        id,
      ),

    async createTag(name) {
      const tag = { id: manualId(), name };
      await run("INSERT INTO tags (id, name) VALUES (?, ?)", tag.id, tag.name);
      return tag;
    },

    async updateTag(id, name) {
      await run("UPDATE tags SET name = ? WHERE id = ?", name, id);
      const row = await first<TagRow>("SELECT * FROM tags WHERE id = ?", id);
      return row && toTag(row);
    },

    deleteTag: (id) => removed("DELETE FROM tags WHERE id = ?", id),

    async setTransactionTags(transactionId, tagIds) {
      const known = await first("SELECT 1 FROM transactions WHERE id = ?", transactionId);
      if (!known) return false;
      await db.batch([
        db.prepare("DELETE FROM transaction_tags WHERE transaction_id = ?").bind(transactionId),
        ...tagIds.map((tagId) =>
          db
            .prepare(
              `INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id)
               SELECT ?, id FROM tags WHERE id = ?`,
            )
            .bind(transactionId, tagId),
        ),
      ]);
      return true;
    },

    async createSavedFilter(input) {
      const filter = { ...input, id: manualId() };
      await run(
        "INSERT INTO saved_filters (id, name, query_json) VALUES (?, ?, ?)",
        filter.id,
        filter.name,
        JSON.stringify(filter.query),
      );
      return filter;
    },

    async updateSavedFilter(id, patch) {
      const current = await filterById(id);
      if (!current) return null;
      const next = { ...current, ...patch };
      await run(
        "UPDATE saved_filters SET name = ?, query_json = ? WHERE id = ?",
        next.name,
        JSON.stringify(next.query),
        id,
      );
      return next;
    },

    deleteSavedFilter: (id) => removed("DELETE FROM saved_filters WHERE id = ?", id),

    async saveBudgetSettings(settings) {
      await run(
        `INSERT INTO budget_settings (id, savings_target_cents, capped_category_ids_json, off_category_ids_json, sinking_funds_json, buffer_target_cents)
         VALUES (1, ?, '[]', ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET savings_target_cents = excluded.savings_target_cents,
           off_category_ids_json = excluded.off_category_ids_json,
           sinking_funds_json = excluded.sinking_funds_json,
           buffer_target_cents = CASE WHEN ? THEN excluded.buffer_target_cents ELSE buffer_target_cents END`,
        settings.savingsTargetCents,
        JSON.stringify(settings.offCategoryIds),
        JSON.stringify(settings.sinkingFunds),
        settings.bufferTargetCents ?? null,
        flag(settings.bufferTargetCents !== undefined),
      );
      return toBudgetSettings(await first<BudgetSettingsRow>("SELECT * FROM budget_settings"));
    },

    async saveViewSettings(settings) {
      await run(
        `INSERT INTO view_settings (id, spending_chart, compare_to) VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET spending_chart = excluded.spending_chart, compare_to = excluded.compare_to`,
        settings.spendingChart,
        settings.compareTo,
      );
      return toViewSettings(
        (await first<ViewSettingsRow>("SELECT * FROM view_settings")) as ViewSettingsRow,
      );
    },

    async copyPreviousBudget(month) {
      await run(
        `INSERT INTO budget_lines (month, category_id, planned_cents, rollover_cents)
         SELECT ?, category_id, planned_cents, 0 FROM budget_lines
         WHERE month = ? AND NOT EXISTS (SELECT 1 FROM budget_lines WHERE month = ?)`,
        month,
        previousMonth(month),
        month,
      );
      const rows = await db
        .prepare("SELECT * FROM budget_lines WHERE month = ? ORDER BY category_id")
        .bind(month)
        .all<BudgetLineRow>();
      return rows.results.map(toBudgetLine);
    },
  };
};
