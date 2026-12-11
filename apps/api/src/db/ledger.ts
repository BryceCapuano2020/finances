import type {
  Account,
  BudgetLine,
  Category,
  Goal,
  Holding,
  Insight,
  LedgerStore,
  NetWorthPoint,
  RecurringStream,
  Rule,
  SourceName,
  SyncResult,
  Transaction,
} from "@finances/core";

export interface TransactionOverride {
  categoryId?: string;
  notes?: string;
  reviewed?: boolean;
}

export interface OverridableLedger extends LedgerStore {
  accounts(): Promise<Account[]>;
  setOverride(transactionId: string, override: TransactionOverride): Promise<boolean>;
  dismissInsight(key: string): Promise<boolean>;
}

type Row = Record<string, unknown>;

const flag = (value: boolean) => (value ? 1 : 0);

const transactionSelect = `
  SELECT t.id, t.account_id, t.date, t.amount_cents, t.merchant, t.raw_description,
    COALESCE(o.category_id, t.category_id) AS category_id,
    COALESCE(o.notes, t.notes) AS notes,
    t.pending,
    COALESCE(o.reviewed, t.reviewed) AS reviewed
  FROM transactions t
  LEFT JOIN transaction_overrides o ON o.transaction_id = t.id`;

const toAccount = (r: Row): Account => ({
  id: r.id as string,
  source: r.source as SourceName,
  externalId: r.external_id as string,
  name: r.name as string,
  institution: r.institution as string,
  type: r.type as Account["type"],
  subtype: r.subtype as string,
  balanceCents: r.balance_cents as number,
  updatedAt: r.updated_at as string,
});

const toCategory = (r: Row): Category => ({
  id: r.id as string,
  name: r.name as string,
  group: r.grp as string,
  kind: r.kind as Category["kind"],
  variability: r.variability as Category["variability"],
  rollover: r.rollover === 1,
  emoji: r.emoji as string,
  disabled: r.disabled === 1,
});

const toTransaction = (r: Row): Transaction => ({
  id: r.id as string,
  accountId: r.account_id as string,
  date: r.date as string,
  amountCents: r.amount_cents as number,
  merchant: r.merchant as string,
  rawDescription: r.raw_description as string,
  categoryId: r.category_id as string | null,
  notes: r.notes as string,
  pending: r.pending === 1,
  reviewed: r.reviewed === 1,
});

const toBudgetLine = (r: Row): BudgetLine => ({
  month: r.month as string,
  categoryId: r.category_id as string,
  plannedCents: r.planned_cents as number,
  rolloverCents: r.rollover_cents as number,
});

const toStream = (r: Row): RecurringStream => ({
  id: r.id as string,
  merchant: r.merchant as string,
  cadence: r.cadence as RecurringStream["cadence"],
  amountCents: r.amount_cents as number,
  accountId: r.account_id as string | null,
  categoryId: r.category_id as string | null,
  lastDate: r.last_date as string | null,
  nextDate: r.next_date as string | null,
});

const toGoal = (r: Row): Goal => ({
  id: r.id as string,
  name: r.name as string,
  targetCents: r.target_cents as number,
  currentCents: r.current_cents as number,
  monthlyPlannedCents: r.monthly_planned_cents as number,
});

const toRule = (r: Row): Rule => ({
  id: r.id as string,
  criteria: JSON.parse(r.criteria_json as string),
  actions: JSON.parse(r.actions_json as string),
});

const toHolding = (r: Row): Holding => ({
  accountId: r.account_id as string,
  symbol: r.symbol as string,
  quantity: r.quantity as number,
  valueCents: r.value_cents as number,
  costBasisCents: r.cost_basis_cents as number | null,
});

const toNetWorthPoint = (r: Row): NetWorthPoint => ({
  date: r.date as string,
  assetsCents: r.assets_cents as number,
  liabilitiesCents: r.liabilities_cents as number,
});

const toInsight = (r: Row): Insight => ({
  key: r.key as string,
  kind: r.kind as Insight["kind"],
  severity: r.severity as Insight["severity"],
  title: r.title as string,
  detail: r.detail as string,
  figures: JSON.parse(r.figures_json as string),
  subjectIds: JSON.parse(r.subject_ids_json as string),
});

const toSyncResult = (r: Row): SyncResult => ({
  source: r.source as SourceName,
  startedAt: r.started_at as string,
  finishedAt: r.finished_at as string,
  ok: r.ok === 1,
  counts: JSON.parse(r.counts_json as string),
  ...(r.error === null ? {} : { error: r.error as string }),
});

export const d1Ledger = (db: D1Database): OverridableLedger => {
  const all = async <T>(sql: string, map: (r: Row) => T, ...params: unknown[]) =>
    (
      await db
        .prepare(sql)
        .bind(...params)
        .all<Row>()
    ).results.map(map);

  const transactions: OverridableLedger["transactions"] = ({ from, to, accountId, limit }) =>
    all(
      `${transactionSelect}
       WHERE t.date >= ? AND t.date <= ? AND (? IS NULL OR t.account_id = ?)
       ORDER BY t.date DESC, t.id DESC LIMIT ?`,
      toTransaction,
      from,
      to,
      accountId ?? null,
      accountId ?? null,
      limit,
    );

  const replace = (
    table: string,
    scope: string,
    scopeValue: string,
    inserts: D1PreparedStatement[],
  ) =>
    db.batch([db.prepare(`DELETE FROM ${table} WHERE ${scope} = ?`).bind(scopeValue), ...inserts]);

  return {
    async upsertAccounts(accounts) {
      if (!accounts.length) return;
      await db.batch(
        accounts.map((a) =>
          db
            .prepare(
              `INSERT INTO accounts (id, source, external_id, name, institution, type, subtype, balance_cents, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET source = excluded.source, external_id = excluded.external_id,
                 name = excluded.name, institution = excluded.institution, type = excluded.type,
                 subtype = excluded.subtype, balance_cents = excluded.balance_cents, updated_at = excluded.updated_at`,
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
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET name = excluded.name, grp = excluded.grp, kind = excluded.kind,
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

    async upsertTransactions(rows) {
      if (!rows.length) return;
      await db.batch(
        rows.map((t) =>
          db
            .prepare(
              `INSERT INTO transactions (id, account_id, date, amount_cents, merchant, raw_description, category_id, notes, pending, reviewed)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET account_id = excluded.account_id, date = excluded.date,
                 amount_cents = excluded.amount_cents, merchant = excluded.merchant,
                 raw_description = excluded.raw_description, category_id = excluded.category_id,
                 notes = excluded.notes, pending = excluded.pending, reviewed = excluded.reviewed`,
            )
            .bind(
              t.id,
              t.accountId,
              t.date,
              t.amountCents,
              t.merchant,
              t.rawDescription,
              t.categoryId,
              t.notes,
              flag(t.pending),
              flag(t.reviewed),
            ),
        ),
      );
    },

    async replaceBudget(month, lines) {
      await replace(
        "budget_lines",
        "month",
        month,
        lines.map((l) =>
          db
            .prepare(
              "INSERT INTO budget_lines (month, category_id, planned_cents, rollover_cents) VALUES (?, ?, ?, ?)",
            )
            .bind(l.month, l.categoryId, l.plannedCents, l.rolloverCents),
        ),
      );
    },

    async replaceRecurring(source, streams) {
      await replace(
        "recurring_streams",
        "source",
        source,
        streams.map((s) =>
          db
            .prepare(
              `INSERT INTO recurring_streams (id, source, merchant, cadence, amount_cents, account_id, category_id, last_date, next_date)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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

    async replaceGoals(source, goals) {
      await replace(
        "goals",
        "source",
        source,
        goals.map((g) =>
          db
            .prepare(
              `INSERT INTO goals (id, source, name, target_cents, current_cents, monthly_planned_cents)
               VALUES (?, ?, ?, ?, ?, ?)`,
            )
            .bind(g.id, source, g.name, g.targetCents, g.currentCents, g.monthlyPlannedCents),
        ),
      );
    },

    async replaceRules(source, rules) {
      await replace(
        "rules",
        "source",
        source,
        rules.map((r) =>
          db
            .prepare(
              "INSERT INTO rules (id, source, criteria_json, actions_json) VALUES (?, ?, ?, ?)",
            )
            .bind(r.id, source, JSON.stringify(r.criteria), JSON.stringify(r.actions)),
        ),
      );
    },

    async replaceHoldings(accountId, holdings) {
      await replace(
        "holdings",
        "account_id",
        accountId,
        holdings.map((h) =>
          db
            .prepare(
              `INSERT INTO holdings (account_id, symbol, quantity, value_cents, cost_basis_cents)
               VALUES (?, ?, ?, ?, ?)`,
            )
            .bind(accountId, h.symbol, h.quantity, h.valueCents, h.costBasisCents),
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

    netWorth: (from, to) =>
      all(
        `SELECT date, SUM(assets_cents) AS assets_cents, SUM(liabilities_cents) AS liabilities_cents
         FROM net_worth_history WHERE date >= ? AND date <= ? GROUP BY date ORDER BY date`,
        toNetWorthPoint,
        from,
        to,
      ),

    transactions,

    accounts: () => all("SELECT * FROM accounts ORDER BY id", toAccount),

    async snapshot(from, to) {
      const [accounts, categories, txns, budget, recurring, goals, rules, holdings] =
        await Promise.all([
          all("SELECT * FROM accounts ORDER BY id", toAccount),
          all("SELECT * FROM categories ORDER BY id", toCategory),
          all(
            `${transactionSelect} WHERE t.date >= ? AND t.date <= ? ORDER BY t.date DESC, t.id DESC`,
            toTransaction,
            from,
            to,
          ),
          all("SELECT * FROM budget_lines ORDER BY month, category_id", toBudgetLine),
          all("SELECT * FROM recurring_streams ORDER BY id", toStream),
          all("SELECT * FROM goals ORDER BY id", toGoal),
          all("SELECT * FROM rules ORDER BY id", toRule),
          all("SELECT * FROM holdings ORDER BY account_id, symbol", toHolding),
        ]);
      return {
        asOf: to,
        accounts,
        categories,
        transactions: txns,
        budget,
        recurring,
        goals,
        rules,
        holdings,
      };
    },

    async recordSync(r) {
      await db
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
        )
        .run();
    },

    async lastSync(source) {
      const row = await db
        .prepare("SELECT * FROM sync_runs WHERE source = ? ORDER BY id DESC LIMIT 1")
        .bind(source)
        .first<Row>();
      return row ? toSyncResult(row) : null;
    },

    async saveInsights(insights) {
      const now = new Date().toISOString();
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
              now,
            ),
        ),
        db
          .prepare(
            "DELETE FROM insights WHERE dismissed_at IS NULL AND key NOT IN (SELECT value FROM json_each(?))",
          )
          .bind(JSON.stringify(insights.map((i) => i.key))),
      ]);
    },

    insights: () =>
      all(
        "SELECT * FROM insights WHERE dismissed_at IS NULL ORDER BY first_seen_at, key",
        toInsight,
      ),

    async dismissInsight(key) {
      const r = await db
        .prepare("UPDATE insights SET dismissed_at = ? WHERE key = ? AND dismissed_at IS NULL")
        .bind(new Date().toISOString(), key)
        .run();
      return r.meta.changes > 0;
    },

    async setOverride(transactionId, o) {
      const r = await db
        .prepare(
          `INSERT INTO transaction_overrides (transaction_id, category_id, notes, reviewed, updated_at)
           SELECT id, ?, ?, ?, ? FROM transactions WHERE id = ?
           ON CONFLICT(transaction_id) DO UPDATE SET
             category_id = COALESCE(excluded.category_id, category_id),
             notes = COALESCE(excluded.notes, notes),
             reviewed = COALESCE(excluded.reviewed, reviewed),
             updated_at = excluded.updated_at`,
        )
        .bind(
          o.categoryId ?? null,
          o.notes ?? null,
          o.reviewed === undefined ? null : flag(o.reviewed),
          new Date().toISOString(),
          transactionId,
        )
        .run();
      return r.meta.changes > 0;
    },
  };
};
