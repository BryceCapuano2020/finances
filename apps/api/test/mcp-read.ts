import {
  type Account,
  addMonths,
  type ChangeBatch,
  type DatedBalance,
  DEMO_TODAY,
  demoSnapshot,
  type Insight,
  type InvestmentFlow,
  type IsoDate,
  type NetWorthBandPoint,
  type PricePoint,
  type Snapshot,
  type SyncResult,
  type Transaction,
  type TransactionQuery,
  validateArgs,
  withDefaults,
} from "@finances/core";
import {
  type AgentLedger,
  type ConnectionInfo,
  fail,
  type ToolContext,
  type ToolDef,
} from "../src/mcp/contract.ts";

const NOW = `${DEMO_TODAY}T14:00:00Z`;

export interface DemoParts {
  snapshot: Snapshot;
  balances: DatedBalance[];
  flows: InvestmentFlow[];
  prices: PricePoint[];
  insights: Insight[];
  batches: ChangeBatch[];
}

const matches = (t: Transaction, q: TransactionQuery & { accountId?: string }) =>
  (!q.from || t.date >= q.from) &&
  (!q.to || t.date <= q.to) &&
  (!q.accountIds?.length || q.accountIds.includes(t.accountId)) &&
  (!q.categoryIds?.length || q.categoryIds.includes(t.categoryId ?? "")) &&
  (!q.tagIds?.length || q.tagIds.some((id) => t.tagIds?.includes(id))) &&
  (q.minCents === undefined || Math.abs(t.amountCents) >= q.minCents) &&
  (q.maxCents === undefined || Math.abs(t.amountCents) <= q.maxCents) &&
  (q.direction !== "in" || t.amountCents > 0) &&
  (q.direction !== "out" || t.amountCents < 0) &&
  (q.reviewed === undefined || t.reviewed === q.reviewed) &&
  (!q.text ||
    [t.merchant, t.notes].some((s) => s.toLowerCase().includes((q.text ?? "").toLowerCase())));

const addDemoParts = (snapshot: Snapshot): DemoParts => ({
  snapshot,
  balances: snapshot.accounts
    .filter((a) => a.type === "investment")
    .flatMap((a): DatedBalance[] => [
      { accountId: a.id, date: "2026-06-01", balanceCents: Math.round(a.balanceCents * 0.9) },
      { accountId: a.id, date: DEMO_TODAY, balanceCents: a.balanceCents },
    ]),
  flows: [{ accountId: "brokerage", date: "2026-08-01", amountCents: 50_000 }],
  prices: [
    { symbol: "SPY", date: "2026-05-30", closeCents: 50_000 },
    { symbol: "SPY", date: DEMO_TODAY, closeCents: 55_000 },
  ],
  insights: [
    {
      key: "drift-1",
      kind: "budget_drift",
      severity: "warn",
      title: "Dining out is high",
      detail: "Restaurants are over the usual.",
      figures: [],
      subjectIds: ["restaurants"],
    },
  ],
  batches: [],
});

const netWorthPoints = (accounts: Account[]): NetWorthBandPoint[] => {
  const open = accounts.filter((a) => !a.closedOn && !a.hidden);
  const sum = (type: Account["type"][]) =>
    open.filter((a) => type.includes(a.type)).reduce((s, a) => s + a.balanceCents, 0);
  const cash = sum(["cash"]);
  const investments = sum(["investment"]);
  const other = sum(["other"]);
  const debts = sum(["credit", "loan"]);
  return Array.from({ length: 13 }, (_, i) => {
    const back = (12 - i) * 100_000 + (i === 12 ? 100 : 0);
    return {
      date: i === 12 ? DEMO_TODAY : `${addMonths("2025-12", i)}-01`,
      cashCents: cash - back,
      investmentsCents: investments,
      otherCents: other,
      assetsCents: cash + investments + other - back,
      liabilitiesCents: debts,
    };
  });
};

const demoRead = (): Snapshot => {
  const demo = demoSnapshot();
  const read = { depositsKnownSince: "2000-01-01", depositsCheckedOn: DEMO_TODAY };
  return { ...demo, accounts: demo.accounts.map((x) => ({ ...x, ...read })) };
};

export const fakeLedger = (parts: Partial<DemoParts> = {}): AgentLedger => {
  const all = { ...addDemoParts(demoRead()), ...parts };
  const sync: SyncResult = {
    source: "plaid",
    startedAt: "2026-12-10T07:55:00Z",
    finishedAt: "2026-12-10T08:00:00Z",
    ok: true,
    counts: {},
  };
  return {
    snapshot: async (from: IsoDate, to: IsoDate) => ({
      ...all.snapshot,
      asOf: to,
      transactions: all.snapshot.transactions.filter((t) => t.date >= from && t.date <= to),
    }),
    accounts: async () => all.snapshot.accounts,
    linkedAccounts: async () => all.snapshot.accounts,
    partLinks: async () => [],
    accountIdsWithRows: async (from: IsoDate, to: IsoDate) => [
      ...new Set(
        all.snapshot.transactions
          .filter((t) => t.date >= from && t.date <= to)
          .map((t) => t.accountId),
      ),
    ],
    netWorth: async () => netWorthPoints(all.snapshot.accounts),
    accountBalances: async () => all.balances,
    investmentFlows: async () => all.flows,
    depositsRead: async () => new Map(),
    prices: async () => all.prices,
    recurringDecisions: async () => [{ streamKey: "r-gym", decision: "rejected", decidedAt: NOW }],
    scheduleEntries: async () => [],
    savedFilters: async () => [{ id: "sf1", name: "Big", query: { minCents: 10_000 } }],
    rules: async () => all.snapshot.rules,
    tags: async () => all.snapshot.tags ?? [],
    insights: async () => all.insights,
    lastSync: async (source) => (source === "plaid" ? sync : null),
    preferences: async () => withDefaults({}),
    changes: async (before, limit, filter = {}) => {
      const matching = all.batches.filter(
        (b) =>
          (!filter.from || b.at.slice(0, 10) >= filter.from) &&
          (!filter.to || b.at.slice(0, 10) <= filter.to) &&
          (!filter.tool || b.tool === filter.tool) &&
          (!filter.sessionId || b.sessionId === filter.sessionId) &&
          (!filter.connection ||
            (filter.connection === "app" ? !b.connectionId : b.connectionId === filter.connection)),
      );
      const start = before ?? 0;
      return {
        batches: matching.slice(start, start + limit),
        next: start + limit < matching.length ? String(start + limit) : null,
      };
    },
    transactions: async ({ limit, offset = 0, ...query }) =>
      all.snapshot.transactions
        .filter((t) => matches(t, query))
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
        .slice(offset, limit === undefined ? undefined : offset + limit),
    duplicateRows: async (accountIds) =>
      all.snapshot.transactions
        .filter((t) => accountIds.includes(t.accountId))
        .map((t) => ({
          id: t.id,
          account_id: t.accountId,
          date: t.date,
          amount_cents: t.amountCents,
          merchant: t.merchant,
          raw_description: t.rawDescription,
          pending: t.pending,
          category_id: t.categoryId,
          notes: t.notes,
          reviewed: Number(t.reviewed),
          override: {
            category_override: Number(t.categoryFromUser === true),
            category_id: t.categoryId,
            count_as_spending: t.countAsSpending === undefined ? null : Number(t.countAsSpending),
            merchant: t.sourceMerchant === undefined ? null : t.merchant,
          },
          split: t.splits ? JSON.stringify(t.splits) : null,
          tags: (t.tagIds ?? []).length > 0,
          payback: false,
          paid_back: false,
          transfer: false,
        })),
    mergedImports: async () => [],
    importedRanges: async () => [],
    transactionById: async (id) => all.snapshot.transactions.find((t) => t.id === id) ?? null,
  } satisfies Partial<AgentLedger> as unknown as AgentLedger;
};

export const readContext = (
  parts: Partial<DemoParts> = {},
  over: {
    ledger?: AgentLedger;
    connection?: Partial<ConnectionInfo>;
    today?: IsoDate;
    now?: string;
  } = {},
): ToolContext => ({
  ledger: over.ledger ?? fakeLedger(parts),
  connection: {
    id: "conn-1",
    clientId: "client-1",
    clientName: "Test agent",
    scopes: ["ledger:read"],
    accountIds: "all",
    dailyRowCap: 5000,
    ...over.connection,
  },
  today: over.today ?? DEMO_TODAY,
  now: over.now ?? NOW,
  allows: (id) => {
    const ids = over.connection?.accountIds ?? "all";
    return ids === "all" || ids.includes(id);
  },
  claimedChange: () => null,
});

export const call = async (tool: ToolDef, input: unknown, ctx: ToolContext = readContext()) => {
  const checked = validateArgs(tool.input, input ?? {});
  const outcome =
    "run" in tool && checked.ok
      ? await tool.run(checked.value, ctx)
      : fail({
          code: "invalid_input",
          message: checked.ok ? "not a read tool" : checked.error,
          fix: `Send arguments that match the input schema of ${tool.name}.`,
        });
  const data = (outcome.ok ? outcome.value : { error: outcome.error }) as Record<string, unknown>;
  return {
    isError: outcome.ok ? undefined : true,
    data,
    structuredContent: data,
    content: [{ type: "text" as const, text: JSON.stringify(data) }] as const,
  };
};
