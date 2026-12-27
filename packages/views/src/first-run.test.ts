import { DEMO_TODAY, demoSnapshot, type Snapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { views } from "./index.ts";

const empty = {
  asOf: "2030-01-15",
  accounts: [],
  categories: [],
  transactions: [],
  budget: [],
  recurring: [],
  rules: [],
  holdings: [],
} as unknown as Snapshot;

const ask = (snapshot: Snapshot, params: object = {}) =>
  // biome-ignore lint/suspicious/noExplicitAny: views answer display objects
  views.firstRun?.({ snapshot, today: DEMO_TODAY }, params as Record<string, unknown>) as any;

const bank = (over: object = {}) => ({
  itemId: "i1",
  institutionName: "Sample Bank",
  error: null,
  createdAt: "2030-01-01T00:00:00Z",
  status: "preview",
  consentExpiresAt: null,
  lastSyncedAt: null,
  syncRequested: false,
  historyReady: false,
  newAccounts: false,
  ...over,
});

const items = (...banks: object[]) => ({ items: JSON.stringify({ items: banks }) });

describe("first run", () => {
  it("says nothing once there is data", () => {
    expect(ask(demoSnapshot(), items()).state).toBeNull();
  });

  it("asks for the bank list before it shows anything", () => {
    expect(ask(empty).state).toBe("unread");
    expect(ask(empty, { items: "not json" }).state).toBe("unread");
  });

  it("offers a bank and one line for each room but settings", () => {
    const view = ask(empty, items());
    expect(view).toMatchObject({ state: "empty", add: "Add bank", bank: null, moving: false });
    expect(Object.keys(view.about)).toEqual(["spending", "review", "budget", "wealth"]);
  });

  it("names a linked bank that has nothing yet and keeps checking while it loads", () => {
    expect(ask(empty, items(bank()))).toMatchObject({
      state: "waiting",
      connections: "Connections",
      bank: { name: "Sample Bank", status: { label: "Loading history", tone: "accent" } },
      moving: true,
    });
  });

  it("names the bank that needs the person and stops checking", () => {
    const stuck = bank({ itemId: "i2", status: "live", error: "ITEM_LOGIN_REQUIRED" });
    const revoked = bank({ status: "live", error: "USER_ACCOUNT_REVOKED" });
    expect(ask(empty, items(bank(), stuck)).bank.status.label).toBe("Sign in needed");
    expect(ask(empty, items(revoked)).moving).toBe(false);
  });

  it("can be previewed on any data", () => {
    expect(ask(demoSnapshot(), { preview: "empty" }).state).toBe("empty");
    expect(ask(demoSnapshot(), { preview: "waiting" }).bank.status.label).toBe("Loading history");
  });
});
