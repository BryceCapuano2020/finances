import { describe, expect, it } from "vitest";
import type { Account, Snapshot } from "../domain.ts";
import { firstRunOf } from "./index.ts";

const nothing: Snapshot = {
  asOf: "2026-03-10",
  accounts: [],
  categories: [
    {
      id: "groceries",
      name: "Groceries",
      group: "Food",
      kind: "expense",
      variability: "flexible",
      rollover: false,
      emoji: "",
      disabled: false,
    },
  ],
  transactions: [],
  budget: [],
  recurring: [],
  rules: [],
  holdings: [],
  tags: [],
  schedule: [],
};

const noSettings = { savingsTargetCents: 0, offCategoryIds: [], sinkingFunds: [] };

const account = (over: Partial<Account> = {}): Account => ({
  id: "a1",
  source: "plaid",
  externalId: "x1",
  name: "Checking",
  institution: "Test Bank",
  type: "cash",
  subtype: "checking",
  balanceCents: 0,
  updatedAt: "2026-03-10T00:00:00Z",
  ...over,
});

describe("firstRunOf", () => {
  it("is empty with no bank and nothing saved, seeded categories aside", () => {
    expect(firstRunOf(nothing, 0)).toBe("empty");
  });

  it("treats a snapshot without the optional lists as empty", () => {
    const { tags, schedule, ...bare } = nothing;
    expect(firstRunOf(bare, 0)).toBe("empty");
  });

  it("is empty with the budget settings the server sends before any are saved", () => {
    expect(firstRunOf({ ...nothing, budgetSettings: noSettings }, 0)).toBe("empty");
  });

  it("is waiting while a linked bank has brought nothing yet", () => {
    expect(firstRunOf(nothing, 1)).toBe("waiting");
  });

  it("is not a first run when the bank list could not be read", () => {
    expect(firstRunOf(nothing, null)).toBeNull();
  });

  it.each([
    ["a manual account with no bank", account({ source: "manual" })],
    ["an imported account", account({ source: "monarch" })],
    ["a closed account", account({ closedOn: "2026-01-01" })],
    ["a hidden account", account({ hidden: true })],
    ["a disconnected account at zero", account({ disconnected: true })],
  ])("never shows over %s", (_, only) => {
    for (const banks of [0, 1, null])
      expect(firstRunOf({ ...nothing, accounts: [only] }, banks)).toBeNull();
  });

  it.each<[string, Partial<Snapshot>]>([
    [
      "a transaction",
      {
        transactions: [
          {
            id: "t1",
            accountId: "gone",
            date: "2026-03-01",
            amountCents: -500,
            merchant: "Corner Shop",
            rawDescription: "CORNER SHOP",
            categoryId: null,
            notes: "",
            pending: true,
            reviewed: false,
          },
        ],
      },
    ],
    ["only rows older than the loaded window", { older: { before: "2025-01-01" } as never }],
    ["a budget line", { budget: [{} as never] }],
    ["a rule", { rules: [{} as never] }],
    ["a holding", { holdings: [{} as never] }],
    ["a bill entered by hand", { schedule: [{} as never] }],
    ["a recurring stream", { recurring: [{} as never] }],
    ["a tag", { tags: [{} as never] }],
    ["a savings target", { budgetSettings: { ...noSettings, savingsTargetCents: 100 } }],
    ["a sinking fund", { budgetSettings: { ...noSettings, sinkingFunds: [{} as never] } }],
    ["a category left off the plan", { budgetSettings: { ...noSettings, offCategoryIds: ["x"] } }],
    ["a buffer target", { bufferTargetCents: 0 }],
  ])("never shows over %s", (_, saved) => {
    expect(firstRunOf({ ...nothing, ...saved }, 0)).toBeNull();
  });
});
