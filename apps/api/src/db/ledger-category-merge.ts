import type { SinkingFund, TransactionQuery } from "@finances/core";
import { byKey, type ChangeLog, capture } from "./changes/index.ts";
import { moveScheduleCategory } from "./write/schedule-category.ts";

type MergeOutcome = "merged" | "same" | "missing" | "kind";

export interface LedgerCategoryMerge {
  mergeCategory(fromId: string, intoId: string): Promise<MergeOutcome>;
  mergeCategoryLogged(
    fromId: string,
    intoId: string,
  ): Promise<{ outcome: MergeOutcome; changeId: string | null }>;
}

const swap = (ids: string[], from: string, into: string) => [
  ...new Set(ids.map((id) => (id === from ? into : id))),
];

const captures = (from: string, into: string) => [
  capture("transactions", "SELECT id AS k0 FROM transactions WHERE category_id = ?", from),
  capture(
    "transaction_overrides",
    "SELECT transaction_id AS k0 FROM transaction_overrides WHERE category_id = ?",
    from,
  ),
  capture(
    "budget_lines",
    `SELECT month AS k0, category_id AS k1 FROM budget_lines WHERE category_id = ?
     UNION SELECT month, ? FROM budget_lines WHERE category_id = ?`,
    from,
    into,
    from,
  ),
  capture(
    "transaction_splits",
    `SELECT transaction_id AS k0 FROM transaction_splits
     WHERE EXISTS (SELECT 1 FROM json_each(lines_json) WHERE json_extract(value, '$.categoryId') = ?)`,
    from,
  ),
  capture("rules", "SELECT id AS k0 FROM rules"),
  capture("budget_settings", "SELECT id AS k0 FROM budget_settings"),
  capture("saved_filters", "SELECT id AS k0 FROM saved_filters"),
  capture("schedule_entries", "SELECT id AS k0 FROM schedule_entries WHERE category_id = ?", from),
  capture(
    "category_merges",
    "SELECT from_id AS k0 FROM category_merges WHERE into_id = ? UNION SELECT ?",
    from,
    from,
  ),
  byKey("categories", from),
];

export const ledgerCategoryMerge = (db: D1Database, log: ChangeLog): LedgerCategoryMerge => {
  const kindOf = async (id: string) =>
    (
      await db
        .prepare("SELECT kind FROM categories WHERE id = ?")
        .bind(id)
        .first<{ kind: string }>()
    )?.kind;
  const rows = async <Row>(sql: string) => (await db.prepare(sql).all<Row>()).results;
  const update = (sql: string, ...params: unknown[]) => db.prepare(sql).bind(...params);

  const rewrites = async (from: string, into: string) => {
    const [rules, settings, filters] = await Promise.all([
      rows<{ id: string; actions_json: string }>("SELECT id, actions_json FROM rules"),
      rows<{ off_category_ids_json: string; sinking_funds_json: string }>(
        "SELECT off_category_ids_json, sinking_funds_json FROM budget_settings",
      ),
      rows<{ id: string; query_json: string }>("SELECT id, query_json FROM saved_filters"),
    ]);
    return [
      ...rules.map((r) => {
        const actions = JSON.parse(r.actions_json) as Record<string, unknown>;
        for (const key of ["setCategoryId", "paybackCategoryId"])
          if (actions[key] === from) actions[key] = into;
        return update(
          "UPDATE rules SET actions_json = ? WHERE id = ?",
          JSON.stringify(actions),
          r.id,
        );
      }),
      ...settings.map((s) => {
        const funds = (JSON.parse(s.sinking_funds_json) as SinkingFund[]).map((f) =>
          f.categoryId === from ? { ...f, categoryId: into } : f,
        );
        return update(
          "UPDATE budget_settings SET off_category_ids_json = ?, sinking_funds_json = ?",
          JSON.stringify(swap(JSON.parse(s.off_category_ids_json), from, into)),
          JSON.stringify(funds),
        );
      }),
      ...filters.map((f) => {
        const query = JSON.parse(f.query_json) as TransactionQuery;
        const next = {
          ...query,
          ...(query.categoryIds ? { categoryIds: swap(query.categoryIds, from, into) } : {}),
          ...(query.exceptCategoryIds
            ? { exceptCategoryIds: swap(query.exceptCategoryIds, from, into) }
            : {}),
        };
        return update(
          "UPDATE saved_filters SET query_json = ? WHERE id = ?",
          JSON.stringify(next),
          f.id,
        );
      }),
    ];
  };

  const merge: LedgerCategoryMerge["mergeCategoryLogged"] = async (fromId, intoId) => {
    if (fromId === intoId) return { outcome: "same", changeId: null };
    const [fromKind, intoKind] = await Promise.all([kindOf(fromId), kindOf(intoId)]);
    if (fromKind === undefined || intoKind === undefined)
      return { outcome: "missing", changeId: null };
    if (fromKind !== intoKind) return { outcome: "kind", changeId: null };
    const changeId = log.callBatch ?? crypto.randomUUID();
    await log.write(
      captures(fromId, intoId),
      [
        update("UPDATE transactions SET category_id = ? WHERE category_id = ?", intoId, fromId),
        update(
          "UPDATE transaction_overrides SET category_id = ? WHERE category_id = ?",
          intoId,
          fromId,
        ),
        update(
          `UPDATE transaction_splits SET lines_json = (
             SELECT json_group_array(
               CASE WHEN json_extract(value, '$.categoryId') = ?1
                 THEN json_set(value, '$.categoryId', ?2) ELSE json(value) END)
             FROM json_each(lines_json))
           WHERE EXISTS (SELECT 1 FROM json_each(lines_json) WHERE json_extract(value, '$.categoryId') = ?1)`,
          fromId,
          intoId,
        ),
        update(
          "UPDATE recurring_streams SET category_id = ? WHERE category_id = ?",
          intoId,
          fromId,
        ),
        update(
          `INSERT INTO budget_lines (month, category_id, planned_cents, rollover_cents)
           SELECT month, ?1, planned_cents, rollover_cents FROM budget_lines WHERE category_id = ?2
           ON CONFLICT(month, category_id) DO UPDATE SET
             planned_cents = planned_cents + excluded.planned_cents,
             rollover_cents = rollover_cents + excluded.rollover_cents,
             source = NULL`,
          intoId,
          fromId,
        ),
        update("DELETE FROM budget_lines WHERE category_id = ?", fromId),
        ...(await rewrites(fromId, intoId)),
        moveScheduleCategory(db, fromId, intoId),
        update("UPDATE category_merges SET into_id = ? WHERE into_id = ?", intoId, fromId),
        update(
          "INSERT OR REPLACE INTO category_merges (from_id, into_id) VALUES (?, ?)",
          fromId,
          intoId,
        ),
        update("DELETE FROM categories WHERE id = ?", fromId),
      ],
      { id: changeId },
    );
    return { outcome: "merged", changeId };
  };

  return {
    mergeCategory: async (fromId, intoId) => (await merge(fromId, intoId)).outcome,
    mergeCategoryLogged: merge,
  };
};
