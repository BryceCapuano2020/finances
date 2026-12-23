import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type Data, DataContext } from "./data.tsx";
import {
  DEMO_TODAY,
  demoInsights,
  demoNetWorth,
  demoPlaidItems,
  demoSavedFilters,
  demoSnapshot,
  demoSyncs,
} from "./fixtures.ts";
import { Accounts } from "./screens/Accounts.tsx";
import { Budget } from "./screens/Budget.tsx";
import { CashFlowSection } from "./screens/CashFlowScreen.tsx";
import { Categories } from "./screens/Categories.tsx";
import { Connections } from "./screens/Connections.tsx";
import { Dashboard } from "./screens/Dashboard.tsx";
import { Rules } from "./screens/Rules.tsx";
import { Transactions } from "./screens/Transactions.tsx";

const noop = async () => {};
const data: Data = {
  snapshot: demoSnapshot(),
  allAccounts: demoSnapshot().accounts,
  insights: demoInsights(),
  syncs: demoSyncs(),
  netWorth: demoNetWorth(),
  plaidItems: demoPlaidItems(),
  savedFilters: demoSavedFilters(),
  demo: true,
  today: DEMO_TODAY,
  nowMs: Date.parse(`${DEMO_TODAY}T08:00:00Z`),
  refreshing: false,
  patchTransaction: noop,
  latestTransactions: () => demoSnapshot().transactions,
  hiddenIds: new Set<string>(),
  setHidden: () => {},
  dismissInsight: noop,
  edit: noop,
  editSnapshot: noop,
  refresh: noop,
} as unknown as Data;

const screens = {
  Dashboard,
  Accounts,
  Transactions,
  CashFlowSection,
  Budget,
  Connections,
  Categories,
  Rules,
};

describe("every screen renders with demo data", () => {
  for (const [name, Screen] of Object.entries(screens)) {
    it(name, () => {
      const html = renderToString(
        <DataContext.Provider value={data}>
          <Screen />
        </DataContext.Provider>,
      );
      expect(html.length).toBeGreaterThan(200);
      expect(html).not.toMatch(/NaN|undefined|\$-|em dash/);
      expect(html).not.toMatch(/goal/i);
    });
  }
});
