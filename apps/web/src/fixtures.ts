import { DEMO_TODAY, demoSnapshot } from "@finances/core";
import type { PlaidItem } from "./lib/plaid.ts";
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

export const demoSyncs = (): SyncStatus => syncs;
const plaidItem = (
  over: Partial<PlaidItem> & Pick<PlaidItem, "itemId" | "institutionName">,
): PlaidItem => ({
  error: null,
  createdAt: "2026-06-01T00:00:00Z",
  status: "live",
  consentExpiresAt: null,
  lastSyncedAt: null,
  syncRequested: false,
  historyReady: true,
  newAccounts: false,
  ...over,
});

export const demoPlaidItems = (): PlaidItem[] => [
  plaidItem({
    itemId: "item1",
    institutionName: "Example Bank",
    waiting: true,
    lastSyncedAt: "2026-12-10T07:48:00Z",
  }),
  plaidItem({
    itemId: "item2",
    institutionName: "Example Card Co",
    createdAt: "2026-07-01T00:00:00Z",
    error: "ITEM_LOGIN_REQUIRED",
    lastSyncedAt: "2026-12-07T08:00:00Z",
  }),
  plaidItem({
    itemId: "item3",
    institutionName: "Example Brokerage",
    createdAt: "2026-08-01T00:00:00Z",
    newAccounts: true,
    lastSyncedAt: "2026-12-10T05:00:00Z",
  }),
  plaidItem({
    itemId: "item4",
    institutionName: "Cedar Credit Union",
    createdAt: "2026-12-09T00:00:00Z",
    status: "preview",
    historyReady: false,
    historyPercent: 42,
  }),
  plaidItem({
    itemId: "item5",
    institutionName: "Harbor Card",
    createdAt: "2026-12-09T01:00:00Z",
    status: "preview",
  }),
  plaidItem({
    itemId: "item11",
    institutionName: "Summit Credit Union",
    createdAt: "2026-12-09T02:00:00Z",
    status: "linking",
  }),
  plaidItem({
    itemId: "item6",
    institutionName: "Lakeview Bank",
    createdAt: "2026-09-01T00:00:00Z",
    consentExpiresAt: "2026-12-21T00:00:00Z",
    lastSyncedAt: "2026-12-10T06:00:00Z",
  }),
  plaidItem({
    itemId: "item7",
    institutionName: "Maple Savings",
    createdAt: "2026-09-02T00:00:00Z",
    error: "INSTITUTION_DOWN",
    lastSyncedAt: "2026-12-09T06:02:00Z",
  }),
  plaidItem({
    itemId: "item8",
    institutionName: "Orchard IRA",
    createdAt: "2026-09-03T00:00:00Z",
    status: "paused",
    lastSyncedAt: "2026-12-08T06:00:00Z",
  }),
  plaidItem({
    itemId: "item9",
    institutionName: "Pinecrest Mortgage",
    createdAt: "2026-09-04T00:00:00Z",
    error: "USER_PERMISSION_REVOKED",
    lastSyncedAt: "2026-12-01T06:00:00Z",
  }),
  plaidItem({
    itemId: "item10",
    institutionName: "Quarry Savings",
    createdAt: "2026-09-05T00:00:00Z",
    error: "USER_ACCOUNT_REVOKED",
    lastSyncedAt: "2026-12-02T06:00:00Z",
  }),
];
