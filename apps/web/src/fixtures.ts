import type { Insight, SavedFilter } from "@finances/core";
import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import type { SyncStatus } from "./lib/syncStatus.ts";

export {
  DEMO_TODAY,
  demoAccountHistory,
  demoInvestments,
  demoNetWorth,
  demoNetWorthByAccount,
  demoSnapshot,
} from "@finances/core";
export { withExamples } from "./fixtureExamples.ts";

export const netInDemoSnapshot = () => {
  const snapshot = demoSnapshot();
  return {
    ...snapshot,
    transactions: snapshot.transactions.map((t) =>
      t.id === "t-return" ? { ...t, amountCents: 90_000 } : t,
    ),
  };
};

const insights: Insight[] = [
  {
    key: "budget_drift:fixed:rent:2026-12",
    kind: "budget_drift",
    severity: "act",
    title: "Rent budget is $500 below what you pay",
    detail: "The rent line has been $2,000 for three months. Raise the budget to match.",
    label: "Rent",
    link: "/budget",
    figures: [
      { label: "Budget", cents: 150_000 },
      { label: "Avg month", cents: 200_000 },
    ],
    subjectIds: ["rent"],
  },
  {
    key: "cash_savings:idle_cash:2026-12",
    kind: "cash_savings",
    severity: "warn",
    title: "Checking holds $9,800 above the buffer",
    detail: "A one month buffer is $5,000. Move the rest to savings.",
    label: "Idle cash",
    link: "/wealth",
    figures: [
      { label: "Idle", cents: 980_000 },
      { label: "Missed per month", cents: 3_300 },
    ],
    subjectIds: ["checking"],
  },
];

const syncs: SyncStatus = {
  plaid: {
    source: "plaid",
    startedAt: `${DEMO_TODAY}T07:46:00Z`,
    finishedAt: `${DEMO_TODAY}T07:46:20Z`,
    ok: true,
    counts: { accounts: 6, transactions: 412 },
  },
  monarch: {
    source: "monarch",
    startedAt: `${DEMO_TODAY}T06:00:00Z`,
    finishedAt: `${DEMO_TODAY}T06:00:10Z`,
    ok: true,
    counts: { accounts: 0 },
  },
};

export const demoSavedFilters = (): SavedFilter[] => [
  {
    id: "sf1",
    name: "Big charges",
    query: { minCents: 10_000, direction: "out", reviewed: false },
  },
];
export const demoInsights = (): Insight[] => insights;
export { demoPlaidItems } from "@finances/views/connections/demo-items";
export const demoSyncs = (): SyncStatus => syncs;
