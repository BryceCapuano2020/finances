import { type DbBudget, TEXT_SEARCH_BUDGET } from "./budgets.ts";
import { SEED_FIRST_DAY, SEED_LAST_DAY } from "./seed-ledger.ts";

export interface Scenario {
  route: string;
  method: "GET" | "POST" | "PATCH" | "PUT";
  url: string;
  body?: unknown;
  budget?: DbBudget;
}

const WINDOW = `from=${SEED_FIRST_DAY}&to=${SEED_LAST_DAY}`;
const YEAR = "from=2030-01-01&to=2030-12-10";

const get = (route: string, url: string): Scenario => ({
  route: `GET ${route}`,
  method: "GET",
  url,
});

const READ_SCENARIOS: Scenario[] = [
  get("/api/snapshot", `/api/snapshot?${WINDOW}`),
  get("/api/transactions", "/api/transactions?limit=100"),
  {
    ...get("/api/transactions", `/api/transactions?${YEAR}&limit=100&text=merchant`),
    budget: TEXT_SEARCH_BUDGET,
  },
  get("/api/net-worth", `/api/net-worth?${WINDOW}`),
  get("/api/account-history", `/api/account-history?${YEAR}`),
  get("/api/accounts", "/api/accounts"),
  get("/api/rules", "/api/rules"),
  get("/api/insights", "/api/insights"),
  get("/api/sync-status", "/api/sync-status"),
  get("/api/tags", "/api/tags"),
  get("/api/saved-filters", "/api/saved-filters"),
  get("/api/budget-settings", "/api/budget-settings"),
  get("/api/recurring/decisions", "/api/recurring/decisions"),
  get("/api/preferences", "/api/preferences"),
  get("/api/investments/performance", `/api/investments/performance?${YEAR}`),
  get("/api/connections", "/api/connections"),
  get("/api/plaid/items", "/api/plaid/items"),
];

const WRITE_SCENARIOS: Scenario[] = [
  {
    route: "PATCH /api/transactions/:id",
    method: "PATCH",
    url: "/api/transactions/txn-100",
    body: { reviewed: true },
  },
  {
    route: "PATCH /api/transactions",
    method: "PATCH",
    url: "/api/transactions",
    body: { ids: ["txn-101", "txn-102", "txn-103"], set: { reviewed: true } },
  },
  {
    route: "POST /api/rules",
    method: "POST",
    url: "/api/rules",
    body: {
      criteria: { merchant: { op: "eq", value: "Sample Merchant 40" } },
      actions: { setCategoryId: "cat-3" },
    },
  },
  {
    route: "POST /api/rules/apply",
    method: "POST",
    url: "/api/rules/apply",
    body: { today: SEED_LAST_DAY },
  },
  {
    route: "PUT /api/budget/:month/:categoryId",
    method: "PUT",
    url: "/api/budget/2030-11/cat-1",
    body: { plannedCents: 42_000 },
  },
];

const READ_AFTER_WRITE_SCENARIOS: Scenario[] = [get("/api/changes", "/api/changes?limit=50")];

export const ALL_SCENARIOS = [...READ_SCENARIOS, ...WRITE_SCENARIOS, ...READ_AFTER_WRITE_SCENARIOS];
