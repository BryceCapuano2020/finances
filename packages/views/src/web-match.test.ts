import { DEMO_TODAY, demoSnapshot, type Snapshot, type Transaction } from "@finances/core";
import { afterEach, describe, expect, test, vi } from "vitest";
import { views } from "./index.ts";

const today = DEMO_TODAY;
const demo = demoSnapshot();
const shown = (name: string, snapshot: Snapshot, params: Record<string, unknown> = {}) =>
  views[name]?.({ snapshot, today }, params) as Record<string, any>;

afterEach(() => vi.unstubAllEnvs());

describe("shared views match web", () => {
  test("an overrun under a dollar keeps its cents", () => {
    const month = today.slice(0, 7);
    const snapshot: Snapshot = {
      ...demo,
      budget: [{ month, categoryId: "groceries", plannedCents: 1000, rolloverCents: 0 }],
      transactions: [
        {
          ...(demo.transactions[0] as Transaction),
          date: today,
          categoryId: "groceries",
          amountCents: -1050,
          pending: false,
          countAsSpending: true,
        },
      ],
      transferPairs: [],
      paybackLinks: [],
    };
    expect(shown("categoryPage", snapshot, { id: "groceries" }).over).toBe("$0.50 over");
  });

  test("a hidden account is not counted as stale", () => {
    const account = {
      ...(demo.accounts[0] as Snapshot["accounts"][number]),
      source: "plaid" as const,
      updatedAt: "2020-01-01",
      bankLastReportedOn: "2020-01-01",
    };
    const bank = { itemId: "i1", institutionName: "Example Bank", status: "live", error: null };
    const items = JSON.stringify({ items: [{ ...bank, lastSyncedAt: `${today}T07:00:00Z` }] });
    const params = { items, syncs: "{}" };
    const hidden = { ...demo, accounts: [{ ...account, hidden: true }] };
    const none = { ...demo, accounts: [] };
    expect(shown("syncStatus", hidden, params)).toEqual(shown("syncStatus", none, params));
  });

  test("a change is dated as web dates it", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    const batch = {
      id: "b1",
      at: "2026-12-09T03:00:00Z",
      actor: { kind: "user" },
      summary: "Synced",
      counts: { added: 1, updated: 0, removed: 0 },
      changes: [],
    };
    const page = JSON.stringify({ batches: [batch] });
    const view = shown("objectHistory", demo, { kind: "account", id: "a", page });
    expect(view.rows[0].date).toBe("Dec 9");
  });

  test("cash flow has no panel for a node that is not drawn", () => {
    const open = shown("cashFlow", demo, { all: true });
    const node = open.table.find(
      (r: Record<string, any>) =>
        r.child && shown("cashFlow", demo, { all: true, selected: r.id }).panel?.categoryId,
    );
    expect(node).toBeDefined();
    expect(shown("cashFlow", demo, { selected: node.id }).panel).toBeNull();
  });
});
