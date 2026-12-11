import type { Account, LedgerReader, LedgerStore, Rule } from "@finances/core";
import {
  type AccountRow,
  type BudgetLineRow,
  type CategoryRow,
  type GoalRow,
  type HoldingRow,
  type InsightRow,
  type NetWorthRow,
  type RecurringRow,
  type RuleRow,
  type SyncRunRow,
  type TransactionRow,
  toAccount,
  toBudgetLine,
  toCategory,
  toGoal,
  toHolding,
  toInsight,
  toNetWorthPoint,
  toRule,
  toStream,
  toSyncResult,
  toTransaction,
} from "./ledger-rows.ts";

const transactionSelect = `
  SELECT t.id, t.account_id, t.date, t.amount_cents, t.merchant, t.raw_description,
    COALESCE(o.category_id, t.category_id) AS category_id,
    t.provider_category,
    COALESCE(o.notes, t.notes) AS notes,
    t.pending,
    COALESCE(o.reviewed, t.reviewed) AS reviewed
  FROM transactions t
  LEFT JOIN transaction_overrides o ON o.transaction_id = t.id`;

export type LedgerReads = LedgerReader &
  Pick<LedgerStore, "lastSync" | "insights"> & {
    accounts(): Promise<Account[]>;
    rules(): Promise<Rule[]>;
  };

export const ledgerReads = (db: D1Database): LedgerReads => {
  const all = async <Row, T>(map: (row: Row) => T, sql: string, ...params: unknown[]) =>
    (
      await db
        .prepare(sql)
        .bind(...params)
        .all<Row>()
    ).results.map(map);

  const allRules = () => all(toRule, "SELECT * FROM rules ORDER BY position, id");

  const accounts = () => all(toAccount, "SELECT * FROM accounts ORDER BY id");

  return {
    accounts,
    rules: allRules,

    transactions: ({ from, to, accountId, limit }) =>
      all(
        toTransaction,
        `${transactionSelect}
         WHERE t.date >= ? AND t.date <= ? AND (? IS NULL OR t.account_id = ?)
         ORDER BY t.date DESC, t.id DESC LIMIT ?`,
        from,
        to,
        accountId ?? null,
        accountId ?? null,
        limit,
      ),

    netWorth: (from, to) =>
      all(
        toNetWorthPoint,
        `SELECT date, SUM(assets_cents) AS assets_cents, SUM(liabilities_cents) AS liabilities_cents
         FROM net_worth_history WHERE date >= ? AND date <= ? GROUP BY date ORDER BY date`,
        from,
        to,
      ),

    async snapshot(from, to) {
      const [accountRows, categories, transactions, budget, recurring, goals, rules, holdings] =
        await Promise.all([
          accounts(),
          all(toCategory, "SELECT * FROM categories ORDER BY id"),
          all(
            toTransaction,
            `${transactionSelect} WHERE t.date >= ? AND t.date <= ? ORDER BY t.date DESC, t.id DESC`,
            from,
            to,
          ),
          all(toBudgetLine, "SELECT * FROM budget_lines ORDER BY month, category_id"),
          all(toStream, "SELECT * FROM recurring_streams ORDER BY id"),
          all(toGoal, "SELECT * FROM goals ORDER BY id"),
          allRules(),
          all(toHolding, "SELECT * FROM holdings ORDER BY account_id, symbol"),
        ]);
      return {
        asOf: to,
        accounts: accountRows,
        categories,
        transactions,
        budget,
        recurring,
        goals,
        rules,
        holdings,
      };
    },

    async lastSync(source) {
      const row = await db
        .prepare("SELECT * FROM sync_runs WHERE source = ? ORDER BY id DESC LIMIT 1")
        .bind(source)
        .first<SyncRunRow>();
      return row ? toSyncResult(row) : null;
    },

    insights: () =>
      all(
        toInsight,
        "SELECT * FROM insights WHERE dismissed_at IS NULL ORDER BY first_seen_at, key",
      ),
  };
};
