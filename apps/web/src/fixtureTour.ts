import { type Account, accountCheckAt, staleAccounts } from "@finances/core";
import type { Loaded } from "./data.tsx";
import type { PlaidItem } from "./lib/plaid.ts";

const synced = (item: PlaidItem, at: string): PlaidItem => {
  const { waiting: _waiting, historyPercent: _percent, ...kept } = item;
  return {
    ...kept,
    status: "live",
    error: null,
    consentExpiresAt: null,
    lastSyncedAt: at,
    historyReady: true,
    newAccounts: false,
  };
};

export const toured = (data: Loaded): Loaded => {
  const at = `${data.today}T07:46:00Z`;
  const { accounts } = data.snapshot;
  const open = new Set(accounts.filter((a) => !a.closedOn).map((a) => a.institution));
  const plaidItems = data.plaidItems
    .filter((i) => open.has(i.institutionName))
    .map((i) => synced(i, at));
  const stale = new Set<Account>(
    staleAccounts(accounts, data.today, (a) => accountCheckAt(a, plaidItems)),
  );
  return {
    ...data,
    plaidItems,
    snapshot: {
      ...data.snapshot,
      accounts: accounts.map((a) =>
        stale.has(a) ? { ...a, updatedAt: at, bankLastReportedOn: data.today } : a,
      ),
    },
  };
};
