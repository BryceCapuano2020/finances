import { describe, expect, it } from "vitest";
import type { Snapshot, Transaction } from "../domain.ts";
import { historyStart } from "../index.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import { comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { entry, monthly } from "../testkit/schedule.ts";
import { planView } from "../views/plan.ts";
import { categoryAverages, flexibleSpentCents } from "./averages.ts";
import { withoutBillMoney } from "./bill-money.ts";
import { includedFlexible } from "./flexible.ts";
import { windowed } from "./older.ts";
import { countedSpending, spentCents } from "./spend.ts";
import { yearView } from "./year.ts";

const gym = entry({
  id: "gym",
  name: "Northwind",
  amountCents: -3_000,
  anchor: "2030-01-05",
  categoryId: "dining",
  cadence: monthly(5),
});

const paid = (month: string) =>
  tx({
    id: `gym-${month}`,
    date: `${month}-05`,
    amountCents: -3_000,
    merchant: "Northwind",
    categoryId: "dining",
  });

const house = (asOf: string, transactions: Transaction[], extra: Partial<Snapshot> = {}) => ({
  ...withSnapshot({
    asOf,
    categories: [category({ id: "dining", variability: "flexible" })],
    transactions,
    schedule: [gym],
  }),
  ...extra,
});

const spentIn = (s: Snapshot, month: string) => spentCents(countedSpending(s, month, true));

describe("a payback on a bill payment", () => {
  const full = house(
    "2030-02-20",
    [
      paid("2030-02"),
      tx({ id: "back", date: "2030-02-13", amountCents: 1_300, categoryId: "dining" }),
    ],
    { paybackLinks: [{ id: "l", chargeId: "gym-2030-02", paybackId: "back", confirmed: true }] },
  );

  it("comes off its charge first, then the bill is left out", () => {
    expect(spentIn(withoutBillMoney(full), "2030-02")).toBe(0);
    expect(flexibleSpentCents(full, "2030-02")).toBe(0);
  });
});

describe("a month that holds only bills", () => {
  const full = house("2030-04-20", [
    paid("2030-01"),
    paid("2030-02"),
    tx({ id: "a", date: "2030-02-11", amountCents: -4_000, categoryId: "dining" }),
    paid("2030-03"),
    tx({ id: "b", date: "2030-03-11", amountCents: -6_000, categoryId: "dining" }),
  ]);

  it("counts as history", () => {
    const [dining] = categoryAverages(withoutBillMoney(full), "2030-04", "2030-04-20");
    expect(dining?.avgMonthCents).toBe(4_000);
  });
});

const TODAY = "2031-07-28";

const rng = (seed: number) => {
  let s = seed;
  return (n: number) => {
    s = (s * 48271) % 2147483647;
    return s % n;
  };
};

const months = Array.from({ length: 30 }, (_, i) =>
  new Date(Date.UTC(2029, 1 + i, 1)).toISOString().slice(0, 7),
);

const household = (seed: number): Snapshot => {
  const r = rng(seed + 11);
  const transactions: Transaction[] = [];
  const paybackLinks: NonNullable<Snapshot["paybackLinks"]> = [];
  for (const month of months) {
    for (let k = r(4); k > 0; k--)
      transactions.push(
        tx({
          id: `s${month}-${k}`,
          date: `${month}-${10 + k}`,
          amountCents: -100 * (1 + r(40)),
          merchant: `Shop ${k}`,
          categoryId: "dining",
        }),
      );
    if (r(5) === 0) continue;
    transactions.push(paid(month));
    if (r(3) === 0) {
      transactions.push(
        tx({
          id: `back${month}`,
          date: `${month}-08`,
          amountCents: 100 * (1 + r(40)),
          categoryId: "dining",
        }),
      );
      paybackLinks.push({
        id: month,
        chargeId: `gym-${month}`,
        paybackId: `back${month}`,
        confirmed: true,
      });
    }
  }
  return house(TODAY, transactions, { paybackLinks });
};

describe("kept totals of older months leave out bill money", () => {
  const older = months.filter((m) => `${m}-01` < historyStart(TODAY));

  it("gives the same figures as the full history", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const full = household(seed);
      const loaded: Snapshot = JSON.parse(JSON.stringify(windowed(full, historyStart(TODAY))));
      const read = (s: Snapshot) => ({
        flexible: older.map((m) => flexibleSpentCents(includedFlexible(s), m)),
        averages: [...older, "2030-09"].map((m) => categoryAverages(withoutBillMoney(s), m, TODAY)),
        plan: older.map((m) => planView(s, m, { today: TODAY })),
        year: yearView(s, 2031, TODAY).changes,
        lastYear: comparePeriod(includedFlexible(s), periodOf("year", TODAY), TODAY, "lastYear")
          .referenceTotalCents,
        yearTotal: yearView(s, 2030, TODAY, historyStart(TODAY)).months,
      });
      const [shown, whole] = [read(loaded), read(full)];
      for (const key of ["flexible", "averages", "year", "lastYear", "yearTotal"] as const)
        expect([seed, key, shown[key]]).toEqual([seed, key, whole[key]]);
      const figures = (plans: typeof shown.plan) =>
        plans.map((p) => [p.top.spentCents, p.sections.map((x) => [x.key, x.spentCents])]);
      expect([seed, figures(shown.plan)]).toEqual([seed, figures(whole.plan)]);
    }
  });
});

describe("a category made fixed after the rows were loaded", () => {
  it("keeps its older bill money, as a full load does", () => {
    const full = house("2031-07-28", [paid("2030-02"), paid("2031-07")]);
    const fix = (s: Snapshot): Snapshot => ({
      ...s,
      categories: [category({ id: "dining", variability: "fixed" })],
    });
    const loaded = fix(windowed(full, historyStart("2031-07-28")));
    expect(planView(loaded, "2030-02")).toEqual(planView(fix(full), "2030-02"));
  });
});
