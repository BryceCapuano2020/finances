import type { LedgerStore, LedgerWriter, TransferPair } from "@finances/core";
import { recordCheckSnapshots } from "../checks/snapshots.ts";
import { byKey, type ChangeLog, pruneChanges } from "./changes/index.ts";
import { flag } from "./ledger-rows.ts";
import { type SyncStateWrites, syncStateWrites } from "./ledger-sync-state.ts";
import { monthSnapshot, startPlanAgainIfChanged } from "./write/plan-history.ts";

export type LedgerWrites = LedgerWriter &
  SyncStateWrites &
  Pick<LedgerStore, "recordSync" | "saveInsights"> & {
    replaceAutoTransferPairs(pairs: TransferPair[]): Promise<void>;
    dismissInsight(key: string): Promise<boolean>;
  };

const mergedCategory = (n: number) =>
  `COALESCE((SELECT into_id FROM category_merges WHERE from_id = ?${n}), ?${n})`;

const UPSERT_COLUMNS = [
  "account_id",
  "date",
  "amount_cents",
  "merchant",
  "raw_description",
  "category_id",
  "provider_category",
  "category_confidence",
  "logo_url",
  "counterparty",
  "notes",
  "pending",
  "reviewed",
];

const changedOnUpsert = UPSERT_COLUMNS.map((c) => `transactions.${c} IS NOT excluded.${c}`).join(
  " OR ",
);

const withoutRemoved = async <T extends { id: string }>(db: D1Database, rows: T[]) => {
  const { results } = await db
    .prepare(
      "SELECT transaction_id FROM removed_bank_rows WHERE transaction_id IN (SELECT value FROM json_each(?))",
    )
    .bind(JSON.stringify(rows.map((r) => r.id)))
    .all<{ transaction_id: string }>();
  const removed = new Set(results.map((r) => r.transaction_id));
  return rows.filter((r) => !removed.has(r.id));
};

export const ledgerWrites = (db: D1Database, now: () => string, log: ChangeLog): LedgerWrites => {
  const counts = { added: 0, updated: 0, removed: 0 };
  const replace = (cleared: D1PreparedStatement, inserts: D1PreparedStatement[]) =>
    db.batch([cleared, ...inserts]);

  return {
    ...syncStateWrites(db),

    async upsertAccounts(accounts) {
      if (!accounts.length) return;
      await db.batch(
        accounts.map((a) =>
          db
            .prepare(
              `INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at, mask, official_name)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET source = excluded.source, external_id = excluded.external_id,
                 name = excluded.name, institution = excluded.institution, type = excluded.type,
                 subtype = excluded.subtype, balance_cents = excluded.balance_cents, updated_at = excluded.updated_at,
                 mask = excluded.mask, official_name = excluded.official_name`,
            )
            .bind(
              a.id,
              a.source,
              a.externalId,
              a.name,
              a.institution,
              a.type,
              a.subtype,
              a.balanceCents,
              a.updatedAt,
              a.mask ?? null,
              a.officialName ?? null,
            ),
        ),
      );
    },

    async upsertCategories(categories) {
      if (!categories.length) return;
      await db.batch(
        categories.map((c) =>
          db
            .prepare(
              `INSERT INTO categories (id, name, grp, kind, variability, rollover, emoji, disabled)
               SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8
               WHERE NOT EXISTS (SELECT 1 FROM category_merges WHERE from_id = ?1)
               ON CONFLICT(id) DO UPDATE SET name = excluded.name, grp = excluded.grp,
                 kind = CASE WHEN categories.kind_from_user = 1 THEN categories.kind ELSE excluded.kind END,
                 variability = excluded.variability, rollover = excluded.rollover, emoji = excluded.emoji,
                 disabled = excluded.disabled`,
            )
            .bind(
              c.id,
              c.name,
              c.group,
              c.kind,
              c.variability,
              flag(c.rollover),
              c.emoji,
              flag(c.disabled),
            ),
        ),
      );
    },

    async upsertTransactions(incoming) {
      const rows = await withoutRemoved(db, incoming);
      if (!rows.length) return;
      const existing = await db
        .prepare(
          "SELECT COUNT(*) AS n FROM transactions WHERE id IN (SELECT value FROM json_each(?))",
        )
        .bind(JSON.stringify(rows.map((t) => t.id)))
        .first<number>("n");
      const results = await db.batch([
        ...rows.map((t) =>
          db
            .prepare(
              `INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, category_id, provider_category, category_confidence, logo_url, counterparty, notes, pending, reviewed)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ${mergedCategory(7)}, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
               ON CONFLICT(id) DO UPDATE SET account_id = excluded.account_id, date = excluded.date,
                 amount_cents = excluded.amount_cents, merchant = excluded.merchant,
                 raw_description = excluded.raw_description, category_id = excluded.category_id,
                 provider_category = excluded.provider_category,
                 category_confidence = excluded.category_confidence, logo_url = excluded.logo_url,
                 counterparty = excluded.counterparty,
                 notes = excluded.notes, pending = excluded.pending, reviewed = excluded.reviewed
               WHERE ${changedOnUpsert}`,
            )
            .bind(
              t.id,
              t.accountId,
              t.date,
              t.amountCents,
              t.merchant,
              t.rawDescription,
              t.categoryId,
              t.providerCategory ?? null,
              t.categoryConfidence ?? null,
              t.logoUrl ?? null,
              t.counterparty ?? null,
              t.notes,
              flag(t.pending),
              flag(t.reviewed),
            ),
        ),
        ...rows.flatMap((t) =>
          (t.tagIds ?? []).map((tagId) =>
            db
              .prepare(
                `INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id)
                 SELECT ?, id FROM tags WHERE id = ?`,
              )
              .bind(t.id, tagId),
          ),
        ),
      ]);
      const written = results.slice(0, rows.length).reduce((n, r) => n + r.meta.changes, 0);
      const added = rows.length - (existing ?? 0);
      counts.added += added;
      counts.updated += written - added;
    },

    async recordBalances(balances) {
      if (!balances.length) return;
      await db.batch(
        balances.map((b) =>
          db
            .prepare(
              `INSERT INTO account_balances (account_id, date, balance_cents) VALUES (?, ?, ?)
               ON CONFLICT(account_id, date) DO UPDATE SET balance_cents = excluded.balance_cents`,
            )
            .bind(b.accountId, b.date, b.balanceCents),
        ),
      );
      await recordCheckSnapshots(db, balances).catch((e: unknown) =>
        console.error("check snapshot failed", e),
      );
    },
    async closeAccounts(ids, on) {
      if (!ids.length) return;
      await db.batch(
        ids.map((id) =>
          db
            .prepare(
              `UPDATE accounts SET closed_on = ?, bank_last_reported_on = NULL
               WHERE id = ? AND closed_on IS NULL`,
            )
            .bind(on, id),
        ),
      );
    },

    async replaceBudget(month, lines) {
      const was = await monthSnapshot(db, month);
      await db.batch([
        db.prepare("DELETE FROM budget_lines WHERE month = ? AND source = 'monarch'").bind(month),
        ...lines.map((l) =>
          db
            .prepare(
              `INSERT OR IGNORE INTO budget_lines (month, category_id, planned_cents, rollover_cents, source)
               VALUES (?1, ${mergedCategory(2)}, ?3, ?4, 'monarch')`,
            )
            .bind(l.month, l.categoryId, l.plannedCents, l.rolloverCents),
        ),
        startPlanAgainIfChanged(db, month, was),
      ]);
    },

    async replaceRecurring(source, streams) {
      await replace(
        db.prepare("DELETE FROM recurring_streams WHERE source = ?").bind(source),
        streams.map((s) =>
          db
            .prepare(
              `INSERT INTO recurring_streams (id, source, merchant, cadence, amount_cents, account_id, category_id, last_date, next_date)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ${mergedCategory(7)}, ?8, ?9)`,
            )
            .bind(
              s.id,
              source,
              s.merchant,
              s.cadence,
              s.amountCents,
              s.accountId,
              s.categoryId,
              s.lastDate,
              s.nextDate,
            ),
        ),
      );
    },

    async replaceRules(source, rules) {
      await replace(
        db.prepare("DELETE FROM rules WHERE source = ?").bind(source),
        rules.map((r, position) =>
          db
            .prepare(
              "INSERT INTO rules (id, source, criteria_json, actions_json, position) VALUES (?, ?, ?, ?, ?)",
            )
            .bind(r.id, source, JSON.stringify(r.criteria), JSON.stringify(r.actions), position),
        ),
      );
    },

    async replaceHoldings(accountId, holdings) {
      await replace(
        db.prepare("DELETE FROM holdings WHERE account_id = ?").bind(accountId),
        holdings.map((h) =>
          db
            .prepare(
              `INSERT INTO holdings (account_id, symbol, quantity, value_cents, cost_basis_cents,
                 quantity_unknown, value_unknown) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              accountId,
              h.symbol,
              h.quantity ?? 0,
              h.valueCents ?? 0,
              h.costBasisCents,
              h.quantity === null ? 1 : 0,
              h.valueCents === null ? 1 : 0,
            ),
        ),
      );
    },

    async replaceNetWorth(source, points) {
      if (!points.length) return;
      const dates = points.map((p) => p.date).sort();
      await db.batch([
        db
          .prepare("DELETE FROM net_worth_history WHERE source = ? AND date >= ? AND date <= ?")
          .bind(source, dates[0], dates[dates.length - 1]),
        ...points.map((p) =>
          db
            .prepare(
              `INSERT INTO net_worth_history (source, date, assets_cents, liabilities_cents)
               VALUES (?, ?, ?, ?)`,
            )
            .bind(source, p.date, p.assetsCents, p.liabilitiesCents),
        ),
      ]);
    },

    async recordSync(r) {
      const synced = { ...counts };
      Object.assign(counts, { added: 0, updated: 0, removed: 0 });
      const changed = synced.added + synced.updated + synced.removed > 0;
      await db.batch([
        ...pruneChanges(db, now()),
        ...(changed ? [log.syncBatch(r.source, synced)] : []),
        db
          .prepare(
            `INSERT INTO sync_runs (source, started_at, finished_at, ok, counts_json, error)
           VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            r.source,
            r.startedAt,
            r.finishedAt,
            flag(r.ok),
            JSON.stringify(r.counts),
            r.error ?? null,
          ),
      ]);
    },

    async saveInsights(insights) {
      await db.batch([
        ...insights.map((i) =>
          db
            .prepare(
              `INSERT INTO insights (key, kind, severity, title, detail, figures_json, subject_ids_json, first_seen_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(key) DO UPDATE SET kind = excluded.kind, severity = excluded.severity,
                 title = excluded.title, detail = excluded.detail, figures_json = excluded.figures_json,
                 subject_ids_json = excluded.subject_ids_json`,
            )
            .bind(
              i.key,
              i.kind,
              i.severity,
              i.title,
              i.detail,
              JSON.stringify(i.figures),
              JSON.stringify(i.subjectIds),
              now(),
            ),
        ),
        db
          .prepare(
            "DELETE FROM insights WHERE dismissed_at IS NULL AND key NOT IN (SELECT value FROM json_each(?))",
          )
          .bind(JSON.stringify(insights.map((i) => i.key))),
      ]);
    },

    async dismissInsight(key) {
      const [r] = await log.write(
        [byKey("insights", key)],
        [
          db
            .prepare("UPDATE insights SET dismissed_at = ? WHERE key = ? AND dismissed_at IS NULL")
            .bind(now(), key),
        ],
      );
      return (r?.meta.changes ?? 0) > 0;
    },

    async replaceAutoTransferPairs(pairs) {
      await db.batch([
        db.prepare("DELETE FROM transfer_pairs WHERE confirmed = 0 AND dismissed = 0"),
        ...pairs.map((p) =>
          db
            .prepare(
              `INSERT OR IGNORE INTO transfer_pairs (id, out_id, in_id, confirmed)
               SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM transactions WHERE id = ?)
                 AND EXISTS (SELECT 1 FROM transactions WHERE id = ?)`,
            )
            .bind(p.id, p.outId, p.inId, flag(p.confirmed), p.outId, p.inId),
        ),
      ]);
    },
  };
};
