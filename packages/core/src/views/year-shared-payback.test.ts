import { expect, it } from "vitest";
import type { Snapshot } from "../domain.ts";
import { breakdownView, historyStart, windowed, yearView } from "../index.ts";

// Made-up data.
const TODAY = "2031-01-02";
const loaded = (full: Snapshot): Snapshot =>
  JSON.parse(JSON.stringify(windowed(full, historyStart(TODAY))));
const year = (s: Snapshot, month: string) => yearView(s, 2030, TODAY, historyStart(TODAY), month);

const shared = {
  rules: [],
  holdings: [],
  recurring: [],
  budget: [],
  asOf: "2031-01-02",
  accounts: [],
  categories: [
    {
      id: "rent",
      name: "Rent",
      kind: "expense",
      variability: "fixed",
    },
    {
      id: "food",
      name: "Food",
      kind: "expense",
      variability: "flexible",
    },
    {
      id: "fun",
      name: "Fun",
      kind: "expense",
      variability: "flexible",
    },
    {
      id: "move",
      name: "Move",
      kind: "transfer",
    },
  ],
  schedule: [],
  paybackLinks: [
    {
      id: "k26-2",
      chargeId: "plaid:x87-3",
      paybackId: "plaid:f5-21",
      confirmed: true,
    },
    {
      id: "k55-3",
      chargeId: "plaid:b27-5",
      paybackId: "plaid:f5-21",
      confirmed: true,
    },
    {
      id: "k860-4",
      chargeId: "plaid:b27-5",
      paybackId: "plaid:x82-22",
      confirmed: true,
    },
  ],
  transactions: [
    {
      accountId: "a2",
      date: "2030-01-07",
      amountCents: 3000,
      merchant: "Kiosk 0 renamed",
      rawDescription: "",
      categoryId: "move",
      notes: "",
      pending: false,
      reviewed: true,
      id: "plaid:f5-21",
    },
    {
      accountId: "a1",
      date: "2030-01-02",
      amountCents: -4000,
      merchant: "Kiosk 0 renamed",
      rawDescription: "",
      categoryId: "rent",
      notes: "",
      pending: false,
      reviewed: true,
      id: "plaid:x87-3",
      sourceMerchant: "Kiosk 0",
    },
    {
      accountId: "a1",
      date: "2030-01-02",
      amountCents: -1000,
      merchant: "Kiosk 1 renamed",
      rawDescription: "",
      categoryId: "food",
      notes: "",
      pending: false,
      reviewed: true,
      id: "plaid:b27-5",
      sourceMerchant: "Kiosk 1",
    },
    {
      accountId: "a2",
      date: "2029-12-31",
      amountCents: 500,
      merchant: "Kiosk 1 renamed",
      rawDescription: "",
      categoryId: "move",
      notes: "",
      pending: false,
      reviewed: true,
      id: "plaid:x82-22",
    },
  ],
} as unknown as Snapshot;

it("the year card's month is what Budget and the breakdown count for the flexible categories", () => {
  for (const s of [shared, loaded(shared)]) {
    const food =
      breakdownView(s, "2030-01-01", "2030-01-31", { whole: false }).slices.find(
        (x) => x.categoryId === "food",
      )?.cents ?? 0;
    expect(food).toBe(500);
    expect(year(s, "2030-01").months[0]?.cents).toBe(food);
  }
});

it("a split part in a fixed category stays out of the year card", () => {
  const split = {
    ...shared.transactions[1],
    id: "plaid:split",
    categoryId: null,
    amountCents: -3000,
    splits: [
      { categoryId: "rent", amountCents: -2000 },
      { categoryId: "food", amountCents: -1000 },
    ],
  };
  const s = { ...shared, paybackLinks: [], transactions: [split] } as unknown as Snapshot;
  for (const snapshot of [s, loaded(s)])
    expect(year(snapshot, "2030-01").months[0]?.cents).toBe(1000);
});
