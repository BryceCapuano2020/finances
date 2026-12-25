import { expect, it } from "vitest";
import type { Snapshot, Transaction } from "../domain.ts";
import { comparePeriod, historyStart, periodOf, windowed, yearView } from "../index.ts";

// Made-up data.
const TODAY = "2031-01-02";
const loaded = (full: Snapshot): Snapshot =>
  JSON.parse(JSON.stringify(windowed(full, historyStart(TODAY))));
const year = (s: Snapshot, month: string) => yearView(s, 2030, TODAY, historyStart(TODAY), month);

const sparse = {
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
  schedule: [
    {
      id: "lantern gym",
      kind: "bill",
      name: "Lantern Gym",
      payees: ["Lantern Gym"],
      categoryId: "fun",
      accountId: "a1",
      amountCents: -3500,
      amountVaries: false,
      amountFrom: null,
      cadence: {
        every: "month",
        interval: 1,
        day: 19,
      },
      anchor: "2028-01-19",
      endsOn: null,
      state: "confirmed",
      strength: null,
      dismissedEdits: [],
    },
  ],
  paybackLinks: [],
  transactions: [
    {
      accountId: "a1",
      date: "2029-12-29",
      amountCents: -7500,
      merchant: "Kiosk",
      rawDescription: "",
      categoryId: "food",
      notes: "",
      pending: false,
      reviewed: true,
      id: "plaid:o3",
    },
    {
      accountId: "a1",
      date: "2030-07-16",
      amountCents: -10749,
      merchant: "Shop",
      rawDescription: "",
      categoryId: "food",
      notes: "",
      pending: false,
      reviewed: true,
      id: "plaid:r26",
    },
  ],
} as unknown as Snapshot;

it("Avg month is the median of the six months before, also when most of them are empty", () => {
  expect(year(sparse, "2030-08").avgCents).toBe(0);
  expect(year(loaded(sparse), "2030-08").avgCents).toBe(0);
});

it("an empty month after older history can be compared with", () => {
  for (const s of [sparse, loaded(sparse)]) {
    const july = comparePeriod(
      s,
      periodOf("month", "2030-07-01"),
      TODAY,
      "previous",
      historyStart(TODAY),
    );
    expect(july.referenceComplete).toBe(true);
  }
});

it("an older move between own accounts is no start of flexible history", () => {
  const spend = (id: string, date: string, amountCents: number) =>
    ({ ...sparse.transactions[0], id, date, amountCents, categoryId: "food" }) as Transaction;
  const move = (id: string, accountId: string, amountCents: number) =>
    ({ ...spend(id, "2030-01-02", amountCents), accountId, categoryId: null }) as Transaction;
  const full: Snapshot = {
    ...sparse,
    transactions: [
      move("plaid:out", "a1", -5000),
      move("plaid:in", "a2", 5000),
      spend("plaid:may", "2030-05-05", -6000),
      spend("plaid:june", "2030-06-05", -8000),
    ],
    transferPairs: [{ id: "p", outId: "plaid:out", inId: "plaid:in", confirmed: true }],
  };
  const from = "2030-03-01";
  const cut: Snapshot = JSON.parse(JSON.stringify(windowed(full, from)));
  expect(yearView(full, 2030, TODAY, from, "2030-07").avgCents).toBe(7000);
  expect(yearView(cut, 2030, TODAY, from, "2030-07").avgCents).toBe(7000);
});

it("an older bill payment starts the flexible history for both", () => {
  const spend = (id: string, date: string, amountCents: number, merchant = "Shop") =>
    ({
      ...sparse.transactions[0],
      id,
      date,
      amountCents,
      merchant,
      categoryId: "food",
    }) as Transaction;
  const full = {
    ...sparse,
    transactions: [
      spend("plaid:gym", "2030-03-19", -3500, "Lantern Gym"),
      spend("plaid:may", "2030-05-05", -6000),
      spend("plaid:june", "2030-06-05", -8000),
      spend("plaid:july", "2030-07-05", -5000),
      spend("plaid:aug", "2030-08-05", -7000),
      spend("plaid:sep", "2030-09-05", -9000),
    ],
    schedule: [
      {
        ...sparse.schedule?.[0],
        id: "lantern gym",
        payees: ["Lantern Gym"],
        categoryId: "food",
        amountCents: -3500,
        cadence: { every: "month", interval: 1, day: 19 },
        anchor: "2030-03-19",
        endsOn: "2030-04-30",
      },
    ],
  } as Snapshot;
  const from = "2030-04-01";
  const cut: Snapshot = JSON.parse(JSON.stringify(windowed(full, from)));
  const avg = (s: Snapshot) => yearView(s, 2030, TODAY, from, "2030-10").avgCents;
  expect([avg(full), avg(cut)]).toEqual([6500, 6500]);
});
