import {
  type Account,
  type IsoDate,
  type LedgerReader,
  type LedgerStore,
  type NetWorthPoint,
  netWorthSeries,
  type Rule,
  type Transaction,
} from "@finances/core";
import { backfillTransactionsSql, balancesSql, toDatedBalance } from "./ledger-networth.ts";
import {
  type AccountRow,
  type BudgetLineRow,
  type CategoryRow,
  type GoalRow,
  type HoldingRow,
  type InsightRow,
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
  toRule,
  toStream,
  toSyncResult,
  toTransaction,
} from "./ledger-rows.ts";

const transactionSelect = `
  SELECT t.id, t.account_id, t.date, t.amount_cents, t.merchant, t.raw_description,
    CASE WHEN o.category_override = 1 THEN o.category_id ELSE t.category_id END AS category_id,
    COALESCE(o.category_override, 0) AS category_from_user,
    t.provider_category,
    COALESCE(o.notes, t.notes) AS notes,
    t.pending,
    COALESCE(o.reviewed, t.reviewed) AS reviewed
  FROM transactions t
  LEFT JOIN transaction_overrides o ON o.transaction_id = t.id`;

export type TransactionQuery = Parameters<LedgerReader["transactions"]>[0] & { offset?: number };

export type LedgerReads = Omit<LedgerReader, "transactions" | "netWorth"> &
  Pick<LedgerStore, "lastSync" | "insights"> & {
    accounts(): Promise<Account[]>;
    rules(): Promise<Rule[]>;
    transactions(query: TransactionQuery): Promise<Transaction[]>;
    netWorth(from: IsoDate, to: IsoDate, opts?: { backfill?: boolean }): Promise<NetWorthPoint[]>;
    transactionById(id: string): Promise<Transaction | null>;
    categoryExists(id: string): Promise<boolean>;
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

    transactions: ({ from, to, accountId, limit, offset = 0 }) =>
      all(
        toTransaction,
        `${transactionSelect}
         WHERE t.date >= ? AND t.date <= ?${accountId === undefined ? "" : " AND t.account_id = ?"}
         ORDER BY t.date DESC, t.id DESC LIMIT ? OFFSET ?`,
        from,
        to,
        ...(accountId === undefined ? [] : [accountId]),
        limit,
        offset,
      ),

    async transactionById(id) {
      const [row] = await all(toTransaction, `${transactionSelect} WHERE t.id = ?`, id);
      return row ?? null;
    },

    async categoryExists(id) {
      return (await db.prepare("SELECT 1 FROM categories WHERE id = ?").bind(id).first()) !== null;
    },

    async netWorth(from, to, { backfill = false } = {}) {
      const [accountRows, balances, transactions] = await Promise.all([
        accounts(),
        all(toDatedBalance, balancesSql, to),
        all(toTransaction, backfillTransactionsSql(transactionSelect), from),
      ]);
      return netWorthSeries({ accounts: accountRows, balances, transactions }, from, to, {
        backfill,
      });
    },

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
