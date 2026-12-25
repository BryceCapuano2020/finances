import { expect, it } from "vitest";
import { flexibleAverage } from "../budget/averages.ts";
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

it("a bill payment comes off after the payback is shared", () => {
  const row = (id: string, merchant: string, categoryId: string, amountCents: number) => ({
    ...shared.transactions[1],
    id,
    merchant,
    sourceMerchant: merchant,
    categoryId,
    amountCents,
  });
  const bill = {
    id: "lantern gym",
    kind: "bill",
    name: "Lantern Gym",
    payees: ["Lantern Gym"],
    categoryId: "gym",
    accountId: "a1",
    amountCents: -2500,
    amountVaries: false,
    amountFrom: null,
    cadence: { every: "month", interval: 1, day: 2 },
    anchor: "2030-01-02",
    endsOn: null,
    state: "confirmed",
    strength: null,
    dismissedEdits: [],
  };
  const s = {
    ...shared,
    categories: [
      ...shared.categories,
      { id: "gym", name: "Gym", kind: "expense", variability: "non_monthly" },
    ],
    schedule: [bill],
    transactions: [
      row("plaid:bill", "Lantern Gym", "gym", -2500),
      row("plaid:food", "Kiosk", "food", -1000),
      row("plaid:back", "Kiosk", "rent", 1000),
    ],
    paybackLinks: [
      { id: "a", chargeId: "plaid:bill", paybackId: "plaid:back", confirmed: true },
      { id: "b", chargeId: "plaid:food", paybackId: "plaid:back", confirmed: true },
    ],
  } as unknown as Snapshot;
  const slice = breakdownView(s, "2030-01-01", "2030-01-31", { whole: false }).slices.find(
    (x) => x.categoryId === "food",
  );
  for (const snapshot of [s, loaded(s)])
    expect(year(snapshot, "2030-01").months[0]?.cents).toBe(slice?.cents);
});

it("the usual month sees split parts of charges filed as fixed", () => {
  const charge = (month: string) => ({
    ...shared.transactions[1],
    id: `plaid:${month}`,
    date: `${month}-05`,
    categoryId: "rent",
    amountCents: -3000,
    splits: [
      { categoryId: "rent", amountCents: -2000 },
      { categoryId: "food", amountCents: -1000 },
    ],
  });
  const months = ["2030-07", "2030-08", "2030-09", "2030-10", "2030-11", "2030-12"];
  const s = {
    ...shared,
    paybackLinks: [],
    transactions: months.map(charge),
  } as unknown as Snapshot;
  for (const snapshot of [s, loaded(s)])
    expect(flexibleAverage(snapshot, "2031-01", TODAY, historyStart(TODAY)).monthCents).toBe(1000);
});

it("an older split part starts the flexible history, loaded or full", () => {
  const spend = (month: string, cents: number) => ({
    ...shared.transactions[1],
    id: `plaid:${month}`,
    date: `${month}-05`,
    amountCents: -cents,
    categoryId: "food",
  });
  const split = {
    ...spend("2030-03", 3000),
    categoryId: "rent",
    splits: [
      { categoryId: "rent", amountCents: -2000 },
      { categoryId: "food", amountCents: -1000 },
    ],
  };
  const full = {
    ...shared,
    paybackLinks: [],
    transactions: [
      split,
      spend("2030-05", 6000),
      spend("2030-06", 7000),
      spend("2030-07", 8000),
      spend("2030-08", 9000),
    ],
  } as unknown as Snapshot;
  const from = "2030-04-01";
  const cut: Snapshot = JSON.parse(JSON.stringify(windowed(full, from)));
  const avg = (s: Snapshot) => yearView(s, 2030, TODAY, from, "2030-09").avgCents;
  expect([avg(full), avg(cut)]).toEqual([6500, 6500]);
});
