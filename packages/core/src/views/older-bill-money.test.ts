import { describe, expect, it } from "vitest";
import { categoryAverages } from "../budget/averages.ts";
import { withoutBillMoney } from "../budget/bill-money.ts";
import { includedFlexible } from "../budget/flexible.ts";
import { monthSpendByCategory } from "../budget/older.ts";
import type { Snapshot, Transaction } from "../domain.ts";
import { historyStart, windowed } from "../index.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import { comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import type { ScheduleEntry } from "../schedule/index.ts";

const TODAY = "2031-07-15";

const rng = (seed: number) => {
  let s = seed;
  return (n: number) => {
    s = (s * 48271) % 2147483647;
    return s % n;
  };
};

const household = (seed: number): Snapshot => {
  const r = rng(seed + 7);
  const rows: Transaction[] = [];
  const links: NonNullable<Snapshot["paybackLinks"]> = [];
  const pad = (n: number) => String(n).padStart(2, "0");
  const billCategory = r(3) === 0 ? "rent" : "food";
  const due = 1 + r(27);
  const count = 14 + r(17);
  for (let i = 0; i < count; i++) {
    const at = new Date(Date.UTC(2031, 6 - i, 1));
    const m = `${at.getUTCFullYear()}-${pad(at.getUTCMonth() + 1)}`;
    const paid = `${m}-${pad(Math.min(28, due + r(5)))}`;
    if (paid <= TODAY && r(8) !== 0) {
      const amount = r(4) === 0 ? 3400 : 3000;
      const id = `bill${i}`;
      const splits =
        r(5) === 0
          ? [
              { categoryId: "food", amountCents: -(amount - 500) },
              { categoryId: "fun", amountCents: -500 },
            ]
          : undefined;
      rows.push(
        tx({
          id,
          date: paid,
          amountCents: -amount,
          merchant: "Lantern Box",
          categoryId: "food",
          ...(splits ? { splits } : {}),
        }),
      );
      if (r(6) === 0) {
        rows.push(
          tx({
            id: `back${i}`,
            date: paid,
            amountCents: 1000 + r(3000),
            merchant: "Pal",
            categoryId: "food",
          }),
        );
        links.push({ id: `l${i}`, chargeId: id, paybackId: `back${i}`, confirmed: true });
      }
    }
    for (let k = 0; k < r(4); k++) {
      const date = `${m}-${pad(1 + r(27))}`;
      if (date <= TODAY)
        rows.push(
          tx({
            id: `s${i}-${k}`,
            date,
            amountCents: -(200 + r(9000)),
            merchant: `Shop ${r(3)}`,
            categoryId: r(3) === 0 ? "fun" : "food",
          }),
        );
    }
  }
  const bill = {
    id: "box",
    kind: "bill",
    name: "Lantern Box",
    payees: ["Lantern Box"],
    categoryId: billCategory,
    accountId: "a1",
    amountCents: -3000,
    amountVaries: r(2) === 0,
    amountFrom: null,
    cadence: { every: "month", interval: 1, day: due },
    anchor: `2028-01-${pad(due)}`,
    endsOn: null,
    state: "confirmed",
    strength: null,
    dismissedEdits: [],
  } as unknown as ScheduleEntry;
  return {
    ...withSnapshot({
      asOf: TODAY,
      categories: ["food", "fun", "rent"].map((id) =>
        category({ id, variability: id === "rent" ? "fixed" : "flexible" }),
      ),
      transactions: rows.sort((a, b) => a.date.localeCompare(b.date)),
    }),
    schedule: [bill],
    paybackLinks: links,
  };
};

const spend = (date: string, cents: number, merchant = "Shop"): Transaction =>
  tx({ id: `${merchant}-${date}`, date, amountCents: -cents, merchant, categoryId: "food" });

const months = Array.from({ length: 24 }, (_, i) => {
  const year = 2029 + Math.floor(i / 12);
  return `${year}-${String((i % 12) + 1).padStart(2, "0")}`;
});

const bill = {
  id: "box",
  kind: "bill",
  name: "Lantern Box",
  payees: ["Lantern Box"],
  categoryId: "food",
  accountId: "a1",
  amountCents: -3000,
  amountVaries: false,
  amountFrom: null,
  cadence: { every: "month", interval: 1, day: 3 },
  anchor: "2029-01-03",
  endsOn: null,
  state: "confirmed",
  strength: null,
  dismissedEdits: [],
} as unknown as ScheduleEntry;

const full: Snapshot = {
  ...withSnapshot({
    asOf: TODAY,
    categories: [category({ id: "food", variability: "flexible" })],
    transactions: months.flatMap((m) => [
      spend(`${m}-03`, 3000, "Lantern Box"),
      spend(`${m}-12`, 5000),
    ]),
  }),
  schedule: [bill],
};
const loaded: Snapshot = JSON.parse(JSON.stringify(windowed(full, historyStart(TODAY))));

describe("money a bill took before the loaded rows", () => {
  it("is off last year's flexible figure, as in the full history", () => {
    const last = (s: Snapshot) =>
      comparePeriod(
        includedFlexible(s),
        periodOf("year", TODAY),
        TODAY,
        "previous",
        historyStart(TODAY),
      ).referenceTotalCents;
    expect([last(full), last(loaded)]).toEqual([60_000, 60_000]);
  });

  it("is off the older totals the plan averages read", () => {
    const olderFood = (withoutBillMoney(loaded).older?.totals ?? [])
      .filter((t) => t.month === "2030-01")
      .map((t) => t.cents);
    expect(olderFood).toEqual([5000]);
  });
});

describe("a split bill payment filed in a fixed category", () => {
  const split: Snapshot = {
    ...full,
    categories: [
      ...full.categories,
      category({ id: "fun", variability: "flexible" }),
      category({ id: "rent", variability: "fixed" }),
    ],
    transactions: full.transactions.map((t) =>
      t.merchant === "Lantern Box"
        ? {
            ...t,
            categoryId: "rent",
            splits: [
              { categoryId: "food", amountCents: -2000 },
              { categoryId: "fun", amountCents: -1000 },
            ],
          }
        : t,
    ),
  };
  const read: Snapshot = JSON.parse(JSON.stringify(windowed(split, historyStart(TODAY))));

  it("keeps the plan averages of the full history", () => {
    const averages = (s: Snapshot) => categoryAverages(withoutBillMoney(s), "2030-07", TODAY);
    expect(averages(read)).toEqual(averages(split));
  });

  it("still comes off last year's flexible figure", () => {
    const last = comparePeriod(
      includedFlexible(read),
      periodOf("year", TODAY),
      TODAY,
      "previous",
      historyStart(TODAY),
    );
    expect(last.referenceTotalCents).toBe(60_000);
  });
});

describe("many households with a bill, read loaded and in full", () => {
  const households = Array.from({ length: 120 }, (_, i) => household(i + 1));
  const load = (s: Snapshot): Snapshot =>
    JSON.parse(JSON.stringify(windowed(s, historyStart(TODAY))));

  it("compares the current period with the same earlier totals", () => {
    for (const full of households) {
      const read = (s: Snapshot, windowStart?: string) =>
        (["year", "month", "week"] as const).flatMap((kind) =>
          (["usual", "previous", "lastYear"] as const).map((to) => {
            const period = periodOf(kind, TODAY);
            const from = to === "usual" && s === full ? undefined : windowStart;
            const c = comparePeriod(includedFlexible(s), period, TODAY, to, from);
            return [kind, to, c.referenceTotalCents, c.referenceComplete];
          }),
        );
      expect(read(load(full), historyStart(TODAY))).toEqual(read(full, "2000-01-01"));
    }
  });

  it("has the same spending left in every month once bills are out", () => {
    for (const made of households) {
      const full = { ...made, paybackLinks: [] };
      const loaded = load(full);
      const spent = (s: Snapshot, month: string) =>
        [...monthSpendByCategory(withoutBillMoney(s), month)].filter(([, c]) => c !== 0).sort();
      for (const month of new Set(full.transactions.map((t) => t.date.slice(0, 7))))
        expect([month, spent(loaded, month)]).toEqual([month, spent(full, month)]);
    }
  });
});
