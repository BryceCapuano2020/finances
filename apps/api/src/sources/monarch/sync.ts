import type { IsoDate, LedgerWriter, SyncResult } from "@finances/core";
import {
  accountIdsByName,
  categoryIdsByName,
  mapAccounts,
  mapBudget,
  mapCategories,
  mapGoals,
  mapNetWorth,
  mapRecurring,
  mapRules,
  mapTransactions,
  transactionPage,
} from "./map.ts";
import type { ToolCaller } from "./mcp.ts";

const NET_WORTH_DAYS = 400;
const PAGE_SIZE = 100;
const MAX_PAGES = 200;

const monthStart = (date: IsoDate, offset: number) => {
  const d = new Date(Date.parse(`${date.slice(0, 7)}-01T00:00:00Z`));
  d.setUTCMonth(d.getUTCMonth() + offset);
  return d.toISOString().slice(0, 10);
};

export const budgetWindow = (today: IsoDate) => ({
  months: [-1, 0, 1].map((o) => monthStart(today, o).slice(0, 7)),
  start: monthStart(today, -1),
  end: new Date(Date.parse(`${monthStart(today, 2)}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10),
});

export const syncMonarch = async (
  call: ToolCaller,
  writer: LedgerWriter,
  since: IsoDate,
  today: IsoDate,
  now: string,
): Promise<Omit<SyncResult, "startedAt" | "finishedAt">> => {
  const categories = mapCategories(await call("GetCategories", { intent: "organizing_finances" }));
  await writer.upsertCategories(categories);

  const accounts = mapAccounts(await call("GetAccounts", { intent: "organizing_finances" }), now);
  await writer.upsertAccounts(accounts);

  const netWorth = mapNetWorth(
    await call("GetNetWorthHistory", {
      intent: "net_worth_tracking",
      start_date: new Date(Date.parse(`${today}T00:00:00Z`) - NET_WORTH_DAYS * 86_400_000)
        .toISOString()
        .slice(0, 10),
      end_date: today,
      interval: "week",
    }),
  );
  await writer.replaceNetWorth("monarch", netWorth);

  const accountIds = new Set(accounts.map((a) => a.id));
  const categoryIds = new Set(categories.map((c) => c.id));
  let transactionCount = 0;
  let offset = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { items, nextOffset } = transactionPage(
      await call("GetTransactions", {
        intent: "organizing_finances",
        start_date: since,
        end_date: today,
        limit: PAGE_SIZE,
        offset,
        include_details: false,
      }),
    );
    const mapped = mapTransactions(items, accountIds, categoryIds);
    if (mapped.length > 0) await writer.upsertTransactions(mapped);
    transactionCount += mapped.length;
    const next = nextOffset ?? (items.length >= PAGE_SIZE ? offset + PAGE_SIZE : null);
    if (next === null || next <= offset || items.length === 0) break;
    offset = next;
  }

  const window = budgetWindow(today);
  const budget = mapBudget(
    await call("GetBudget", {
      intent: "budgeting",
      start_date: window.start,
      end_date: window.end,
      include_actuals: false,
    }),
    categoryIdsByName(categories),
    categoryIds,
  );
  let budgetCount = 0;
  for (const month of window.months) {
    const lines = budget.get(month) ?? [];
    await writer.replaceBudget(month, lines);
    budgetCount += lines.length;
  }

  const recurring = mapRecurring(
    await call("GetRecurring", { intent: "bills_and_subscriptions", include_liabilities: false }),
    accountIdsByName(accounts),
    categoryIdsByName(categories),
  );
  await writer.replaceRecurring("monarch", recurring);

  const goals = mapGoals(await call("GetGoals", { intent: "savings_goals" }));
  await writer.replaceGoals("monarch", goals);

  const rules = mapRules(await call("ListRules", { intent: "organizing_finances" }));
  await writer.replaceRules("monarch", rules);

  return {
    source: "monarch",
    ok: true,
    counts: {
      categories: categories.length,
      accounts: accounts.length,
      netWorth: netWorth.length,
      transactions: transactionCount,
      budget: budgetCount,
      recurring: recurring.length,
      goals: goals.length,
      rules: rules.length,
    },
  };
};
