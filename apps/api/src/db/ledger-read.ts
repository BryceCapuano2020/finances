import {
  type Account,
  balancesWithoutParts,
  type CategoryKind,
  type DatedBalance,
  type InvestmentFlow,
  type IsoDate,
  type LedgerReader,
  type LedgerStore,
  linksOnPosted,
  mayNeverPost,
  type NetWorthBandPoint,
  netWorthSeries,
  type PricePoint,
  type Rule,
  type RuleInputs,
  type SavedFilter,
  type ScheduleEntry,
  type Snapshot,
  sameRowIds,
  type Tag,
  type Transaction,
  type WaitingCopy,
  waitingCopies,
  windowed,
  withoutParts,
} from "@finances/core";
import { investmentFlows, KNOWN_SINCE } from "../sources/plaid/flows.ts";
import { prices } from "../sources/tiingo/index.ts";
import { readTransferPairs } from "./changes/dismissed-pairs.ts";
import { counted, datedBalances } from "./hand-accounts.ts";
import type { RecurringDecision } from "./ledger-edit-daily.ts";
import {
  netWorthTransactionsSql,
  type OwnTransferRow,
  ownTransfersSql,
  toOwnTransfers,
} from "./ledger-networth.ts";
import { readPreferences } from "./ledger-preferences.ts";
import {
  type BudgetSettingsRow,
  type StoredBudgetSettings,
  type SyncRunRow,
  toAccount,
  toBudgetLine,
  toBudgetSettings,
  toCategory,
  toHolding,
  toInsight,
  toPaybackLink,
  toRule,
  toSavedFilter,
  toStream,
  toSyncResult,
  toTag,
  toTransaction,
} from "./ledger-rows.ts";
import { matchingText } from "./ledger-search.ts";
import {
  accountsWithRowsSql,
  type SearchQuery,
  transactionPage,
  transactionSelect,
} from "./ledger-transactions.ts";

// Only investment accounts have holdings to date, and only theirs are looked up.
const ACCOUNT_COLUMNS = "accounts.*, l.holdings_read_on, l.holdings_missed";
const ACCOUNTS = `accounts LEFT JOIN plaid_account_listings l
  ON l.account_id = accounts.id AND accounts.type = 'investment'`;

export type LedgerReads = Omit<LedgerReader, "snapshot" | "transactions" | "netWorth"> &
  Pick<LedgerStore, "lastSync" | "insights"> & {
    snapshot(from: IsoDate, to: IsoDate, schedule?: Promise<ScheduleEntry[]>): Promise<Snapshot>;
    copiesOf(id: string): Promise<string[]>;
    waitingCopiesOf(ids: string[]): Promise<WaitingCopy[]>;
    accounts(): Promise<Account[]>;
    linkedAccounts(): Promise<Account[]>;
    partLinks(): Promise<{ id: string; whole: string }[]>;
    rules(): Promise<Rule[]>;
    transactions(query: SearchQuery): Promise<Transaction[]>;
    ruleInputs(from: IsoDate, to: IsoDate): Promise<RuleInputs>;
    netWorth(
      from: IsoDate,
      to: IsoDate,
      opts?: { backfill?: boolean; perAccount?: boolean },
    ): Promise<NetWorthBandPoint[]>;
    accountIdsWithRows(from: IsoDate, to: IsoDate): Promise<string[]>;
    accountBalances(known?: Account[]): Promise<DatedBalance[]>;
    investmentFlows(from: IsoDate, to: IsoDate): Promise<InvestmentFlow[]>;
    depositsRead(): Promise<
      ReadonlyMap<string, Pick<Account, "depositsKnownSince" | "depositsCheckedOn">>
    >;
    prices(symbol: string, from: IsoDate, to: IsoDate): Promise<PricePoint[]>;
    recurringDecisions(): Promise<RecurringDecision[]>;
    tags(): Promise<Tag[]>;
    savedFilters(): Promise<SavedFilter[]>;
    budgetSettings(): Promise<StoredBudgetSettings>;
    transactionById(id: string): Promise<Transaction | null>;
    splitTransactionsIn(categoryId: string): Promise<Transaction[]>;
    categoryExists(id: string): Promise<boolean>;
    categoryKind(id: string): Promise<CategoryKind | null>;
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

  const readBudgetSettings = async () =>
    toBudgetSettings(await db.prepare("SELECT * FROM budget_settings").first<BudgetSettingsRow>());

  const readView = async () => {
    const preferences = await readPreferences(db);
    const { spendingChart, compareTo } = preferences;
    return { preferences, viewSettings: { spendingChart, compareTo } };
  };

  const recurringDecisions = () =>
    all(
      (r: { stream_key: string; decision: RecurringDecision["decision"]; decided_at: string }) => ({
        streamKey: r.stream_key,
        decision: r.decision,
        decidedAt: r.decided_at,
      }),
      "SELECT * FROM recurring_decisions ORDER BY stream_key",
    );

  const tags = () => all(toTag, "SELECT * FROM tags ORDER BY name, id");

  const accounts = async () =>
    withoutParts(
      await counted(
        db,
        all(toAccount, "SELECT * FROM accounts WHERE source <> 'snaptrade' ORDER BY id"),
      ),
    );

  const rowsWithReplacements = () =>
    counted(
      db,
      all(
        toAccount,
        `SELECT ${ACCOUNT_COLUMNS}, (SELECT MIN(plaid_account_id) FROM plaid_account_links l
         WHERE l.monarch_account_id = accounts.id) AS replaced_by,
       source = 'plaid' AND closed_on IS NOT NULL AND bank_last_reported_on IS NULL AND NOT EXISTS
         (SELECT 1 FROM plaid_item_accounts i WHERE i.account_id = accounts.id) AS disconnected
       FROM ${ACCOUNTS} WHERE source <> 'snaptrade' ORDER BY id`,
      ),
    );

  const accountsWithReplacements = async () => withoutParts(await rowsWithReplacements());

  const parted = () => all(toAccount, "SELECT * FROM accounts WHERE part_of IS NOT NULL");

  const accountBalances = async (known?: Account[]) => {
    const [parts, balances] = await Promise.all([known ?? parted(), datedBalances(db)]);
    return balancesWithoutParts(parts, balances);
  };

  const inWindow = (from: IsoDate, to: IsoDate) => {
    const { sql, params } = transactionPage({ from, to });
    return all(toTransaction, sql, ...params);
  };

  const transactionById = async (id: string) => {
    const [row] = await all(toTransaction, `${transactionSelect} WHERE t.id = ?`, id);
    return row ?? null;
  };

  const allCategories = () =>
    all(
      toCategory,
      `SELECT c.*, d.name AS default_name FROM categories c
       LEFT JOIN category_default_names d ON d.category_id = c.id ORDER BY c.id`,
    );

  return {
    accounts,
    rules: allRules,

    async ruleInputs(from, to) {
      const [cats, rules, transactions] = await Promise.all([
        allCategories(),
        allRules(),
        inWindow(from, to),
      ]);
      return { categories: cats, rules, transactions };
    },

    transactions: async ({ text, bankText, limit, offset = 0, ...query }) => {
      if (!text?.trim()) {
        const { sql, params } = transactionPage({ ...query, offset, ...(limit ? { limit } : {}) });
        return all(toTransaction, sql, ...params);
      }
      const { sql, params } = transactionPage(query);
      const [rows, categories, named] = await Promise.all([
        all(toTransaction, sql, ...params),
        allCategories(),
        accounts(),
      ]);
      const found = matchingText(rows, { text, bankText }, categories, named);
      return found.slice(offset, limit === undefined ? undefined : offset + limit);
    },

    transactionById,

    accountIdsWithRows: async (from, to) => {
      const { sql, params } = accountsWithRowsSql(from, to);
      return all((r: { account_id: string }) => r.account_id, sql, ...params);
    },

    accountBalances,
    investmentFlows: (from, to) => investmentFlows(db, from, to),
    depositsRead: async () =>
      new Map(
        await all(
          (r: { id: string; since: IsoDate; checked: IsoDate }) =>
            [r.id, { depositsKnownSince: r.since, depositsCheckedOn: r.checked }] as const,
          `SELECT account_id AS id, ${KNOWN_SINCE} AS since, deposits_checked_on AS checked
           FROM plaid_account_listings WHERE deposits_known_since IS NOT NULL`,
        ),
      ),
    prices: (symbol, from, to) => prices(db, symbol, from, to),
    recurringDecisions,
    tags,
    savedFilters: () => all(toSavedFilter, "SELECT * FROM saved_filters ORDER BY name, id"),
    budgetSettings: readBudgetSettings,

    async splitTransactionsIn(categoryId) {
      const { results } = await db
        .prepare(
          `SELECT transaction_id AS id FROM transaction_splits
           WHERE EXISTS (SELECT 1 FROM json_each(lines_json) WHERE json_extract(value, '$.categoryId') = ?)`,
        )
        .bind(categoryId)
        .all<{ id: string }>();
      const found = await Promise.all(results.map((r) => transactionById(r.id)));
      return found.filter((t): t is Transaction => t !== null);
    },

    async categoryKind(id) {
      const row = await db
        .prepare("SELECT kind FROM categories WHERE id = ?")
        .bind(id)
        .first<{ kind: CategoryKind }>();
      return row?.kind ?? null;
    },

    async categoryExists(id) {
      return (await db.prepare("SELECT 1 FROM categories WHERE id = ?").bind(id).first()) !== null;
    },

    linkedAccounts: accountsWithReplacements,

    partLinks: async () =>
      (await parted()).flatMap((a) => (a.partOf ? [{ id: a.id, whole: a.partOf }] : [])),

    async netWorth(from, to, { backfill = false, perAccount = false } = {}) {
      const [accountRows, raw, transactions, transfers] = await Promise.all([
        accountsWithReplacements(),
        datedBalances(db),
        all(toTransaction, netWorthTransactionsSql(transactionSelect), from),
        perAccount || backfill ? all((r: OwnTransferRow) => r, ownTransfersSql) : [],
      ]);
      const balances = balancesWithoutParts(accountRows, raw);
      const shown = accountRows.filter((a) => !a.hidden);
      const ids = new Set(shown.map((a) => a.id));
      const visible = balances.filter((b) => ids.has(b.accountId));
      const input = {
        accounts: shown,
        balances: visible,
        transactions,
        transfers: toOwnTransfers(transfers),
      };
      return netWorthSeries(input, from, to, { backfill, liveEnd: true, perAccount });
    },

    async copiesOf(id) {
      return sameRowIds(await this.snapshot("0000-01-01", "9999-12-31"), id);
    },

    async waitingCopiesOf(ids) {
      return waitingCopies(await this.snapshot("0000-01-01", "9999-12-31"), ids);
    },

    async snapshot(from, to, schedule) {
      const [
        accountRows,
        categories,
        transactions,
        budget,
        recurring,
        rules,
        holdings,
        { transferPairs, rejectedPairIds },
        paybackLinks,
        tagRows,
        storedSettings,
        view,
        entries,
      ] = await Promise.all([
        accountsWithReplacements(),
        allCategories(),
        inWindow("0000-01-01", to),
        all(toBudgetLine, "SELECT * FROM budget_lines ORDER BY month, category_id"),
        all(
          toStream,
          `SELECT s.*, d.decision FROM recurring_streams s
           LEFT JOIN recurring_decisions d ON d.stream_key = s.id ORDER BY s.id`,
        ),
        allRules(),
        all(
          toHolding,
          "SELECT * FROM holdings WHERE account_id IN (SELECT id FROM accounts WHERE source <> 'snaptrade') ORDER BY account_id, symbol",
        ),
        readTransferPairs(db),
        all(
          toPaybackLink,
          "SELECT * FROM payback_links WHERE dismissed = 0 AND confirmed = 1 ORDER BY id",
        ),
        tags(),
        readBudgetSettings(),
        readView(),
        schedule,
      ]);
      const { bufferTargetCents, ...stored } = storedSettings;
      const mergedKeepIds = transactions.some(mayNeverPost)
        ? await all((r: { kept_id: string }) => r.kept_id, "SELECT kept_id FROM merged_imports")
        : [];
      const full = {
        asOf: to,
        accounts: accountRows,
        categories,
        transactions,
        budget,
        recurring,
        rules,
        holdings,
        transferPairs,
        paybackLinks,
        ...(rejectedPairIds.length ? { rejectedPairIds } : {}),
        ...(mergedKeepIds.length ? { mergedKeepIds } : {}),
        tags: tagRows,
        budgetSettings: stored,
        ...view,
        ...(bufferTargetCents === undefined ? {} : { bufferTargetCents }),
      };
      // Netting needs every row, so read them all and send the older ones as monthly totals.
      const moved = linksOnPosted({ ...full, ...(entries ? { schedule: entries } : {}) });
      return windowed(moved, from);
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
