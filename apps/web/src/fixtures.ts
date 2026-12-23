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
export { demoInsights, demoSavedFilters } from "@finances/views/demo-lists";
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

export { demoPlaidItems } from "@finances/views/connections/demo-items";
export const demoSyncs = (): SyncStatus => syncs;
