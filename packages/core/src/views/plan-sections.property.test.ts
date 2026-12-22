import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { includedFlexible } from "../budget/flexible.ts";
import { flexBudget } from "../budget/hero.ts";
import type { Category, Snapshot } from "../domain.ts";
import { dueDates, settle } from "../schedule/index.ts";
import { entry, monthly, row } from "../testkit/schedule.ts";
import { billsCardFigures, billsView } from "./bills.ts";
import { type PlanOptions, planView } from "./plan.ts";

const TODAY = "2030-03-30";
const MONTH = "2030-03";
const exact = { whole: false, today: TODAY };

const category = (id: string, variability: Category["variability"]): Category => ({
  id,
  name: id,
  group: "Home",
  kind: "expense",
  variability,
  rollover: false,
  emoji: "",
  disabled: false,
});

const IDS = ["fixedA", "fixedB", "yearly", "flex"] as const;
const CATEGORIES = [
  category("fixedA", "fixed"),
  category("fixedB", "fixed"),
  category("yearly", "non_monthly"),
  category("flex", "flexible"),
];

const money = (min: number, max: number) => fc.integer({ min, max });

const bill = fc.record({
  categoryId: fc.constantFrom(...IDS, "gone"),
  cents: money(1_000, 90_000),
  day: fc.integer({ min: 1, max: 28 }),
  paid: fc.constantFrom(0, 0.5, 1, 1.5),
});

const line = fc.record({
  planned: fc.oneof(fc.constant(0), money(1, 200_000)),
  rollover: fc.oneof(fc.constant(0), money(-50_000, 50_000)),
});

const household = fc
  .record({
    bills: fc.array(bill, { maxLength: 5 }),
    lines: fc.array(line, { minLength: IDS.length, maxLength: IDS.length }),
    spending: fc.array(
      fc.record({ categoryId: fc.constantFrom(...IDS, null), cents: money(-5_000, 40_000) }),
      {
        maxLength: 6,
      },
    ),
  })
  .map(({ bills, lines, spending }) => {
    const entries = bills.map((b, i) =>
      entry({
        id: `e${i}`,
        name: `Payee ${"abcde"[i]}`,
        amountCents: -b.cents,
        anchor: `2030-03-${String(b.day).padStart(2, "0")}`,
        categoryId: b.categoryId,
        cadence: { every: "month", interval: 1, day: b.day },
      }),
    );
    const paid = entries.flatMap((e, i) =>
      dueDates(e, `${MONTH}-01`, `${MONTH}-28`).map((date) =>
        row(date, -Math.round((bills[i]?.cents ?? 0) * (bills[i]?.paid ?? 0)), e.name, {
          categoryId: e.categoryId,
        }),
      ),
    );
    const other = spending.map((s, i) =>
      row(`${MONTH}-15`, -s.cents, `Shop ${"abcdef"[i]}`, { categoryId: s.categoryId }),
    );
    const snapshot: Snapshot = {
      asOf: TODAY,
      accounts: [],
      categories: CATEGORIES,
      transactions: [...paid, ...other].filter((t) => t.amountCents !== 0),
      budget: IDS.map((categoryId, i) => ({
        month: MONTH,
        categoryId,
        plannedCents: lines[i]?.planned ?? 0,
        rolloverCents: lines[i]?.rollover ?? 0,
      })).filter((l) => l.plannedCents !== 0 || l.rolloverCents !== 0),
      recurring: [],
      schedule: entries,
      rules: [],
      holdings: [],
    };
    return snapshot;
  })
  .filter((s) => s.budget.length > 0);

const sum = (cents: number[]) => cents.reduce((a, b) => a + b, 0);

describe("the Plan sections", () => {
  it.each([false, true])("add up to Planned as the screen shows them (whole %s)", (whole) => {
    fc.assert(
      fc.property(household, (snapshot) => {
        const { sections, top } = planView(snapshot, MONTH, {
          whole,
          today: TODAY,
          showUnused: false,
        });
        const fixed = sections.find((s) => s.key === "fixed");
        const card = billsCardFigures(fixed, billsView(snapshot, MONTH, TODAY, { whole }));
        const headed = sections.filter((s) => s.key === "flexible" || s.key === "non_monthly");
        expect(top.plannedCents).toBe(
          (fixed ? card.totalCents : 0) + sum(headed.map((s) => s.plannedCents)),
        );
        expect(top.spentCents).toBe(sum(sections.map((s) => s.spentCents)));
        expect(top.leftCents).toBe(top.plannedCents - top.spentCents);
        if (fixed) expect(card.paidCents).toBeLessThanOrEqual(card.totalCents);
      }),
      { numRuns: 600 },
    );
  });

  const charge = fc.record({
    categoryId: fc.constantFrom(...IDS, "gone", null),
    cents: money(-20_000, 60_000).filter((cents) => cents !== 0),
    merchant: fc.constantFrom("Corner Shop", "Payee a", "Payee b"),
    day: fc.integer({ min: 1, max: 28 }),
  });

  const paymentsOf = (snapshot: Snapshot) =>
    settle(snapshot.schedule ?? [], snapshot.transactions, "2030-01-01", TODAY, TODAY);

  const planned = (snapshot: Snapshot, options: PlanOptions) => {
    const { sections, top } = planView(snapshot, MONTH, options);
    const by = Object.fromEntries(sections.map((s) => [s.key, s.plannedCents]));
    const section = (key: string) => by[key] ?? 0;
    return ["fixed", "flexible", "non_monthly", "unplanned"].map(section).concat(top.plannedCents);
  };

  it.each([
    { whole: false, averages: false },
    { whole: true, averages: false },
    { whole: false, averages: true },
    { whole: true, averages: true },
  ])("never changes Planned for a charge that settles no bill (%o)", (options) => {
    fc.assert(
      fc.property(household, charge, (snapshot, extra) => {
        const added = row(
          `${MONTH}-${String(extra.day).padStart(2, "0")}`,
          -extra.cents,
          extra.merchant,
          { id: "extra", categoryId: extra.categoryId },
        );
        const after = { ...snapshot, transactions: [...snapshot.transactions, added] };
        fc.pre(JSON.stringify(paymentsOf(after)) === JSON.stringify(paymentsOf(snapshot)));
        for (const showUnused of [false, true]) {
          const view = { ...options, today: TODAY, showUnused };
          expect(planned(after, view)).toEqual(planned(snapshot, view));
        }
      }),
      { numRuns: 600 },
    );
  });

  it("keeps fixed spending under Fixed in a month with no budget", () => {
    fc.assert(
      fc.property(household, (snapshot) => {
        const { sections } = planView({ ...snapshot, budget: [] }, MONTH, exact);
        const fixed = sections.find((s) => s.key === "fixed")?.rows.map((r) => r.id) ?? [];
        const spent = snapshot.transactions.map((t) => t.categoryId);
        for (const id of ["fixedA", "fixedB"].filter((id) => spent.includes(id)))
          expect(fixed).toContain(id);
      }),
      { numRuns: 600 },
    );
  });

  it("count every spent cent once", () => {
    fc.assert(
      fc.property(household, (snapshot) => {
        const { top } = planView(snapshot, MONTH, exact);
        expect(top.spentCents).toBe(0 - sum(snapshot.transactions.map((t) => t.amountCents)));
      }),
      { numRuns: 600 },
    );
  });

  it("leaves a home category at zero and adds the rest of a bigger bill to Planned", () => {
    const water = entry({
      amountCents: -45_000,
      anchor: "2030-03-20",
      categoryId: "yearly",
      cadence: monthly(20),
    });
    const snapshot: Snapshot = {
      asOf: TODAY,
      accounts: [],
      categories: CATEGORIES,
      transactions: [],
      budget: [{ month: MONTH, categoryId: "yearly", plannedCents: 15_000, rolloverCents: 0 }],
      recurring: [],
      schedule: [water],
      rules: [],
      holdings: [],
    };
    const { sections, top } = planView(snapshot, MONTH, { ...exact, showUnused: false });
    expect(sections.map((s) => [s.key, s.plannedCents])).toEqual([
      ["fixed", 45_000],
      ["non_monthly", 0],
    ]);
    expect(top.plannedCents).toBe(45_000);
  });

  it("keeps every planned category listed with its own plan to edit, whatever Bills took", () => {
    fc.assert(
      fc.property(household, (snapshot) => {
        const rows = planView(snapshot, MONTH, { ...exact, showUnused: false }).sections.flatMap(
          (s) => s.rows,
        );
        for (const line of snapshot.budget.filter(
          (l) => !l.categoryId.startsWith("fixed") && l.plannedCents > 0,
        )) {
          const found = rows.find((r) => r.id === line.categoryId);
          expect(found?.editPlanCents).toBe(line.plannedCents);
        }
      }),
    );
  });

  it("leaves a flexible category's bill out of flexible spending", () => {
    fc.assert(
      fc.property(household, (snapshot) => {
        const { sections } = planView(snapshot, MONTH, exact);
        const flexible = sections.flatMap((s) => s.rows).find((r) => r.id === "flex");
        const spent =
          0 -
          sum(
            includedFlexible(snapshot)
              .transactions.filter((t) => t.categoryId === "flex")
              .map((t) => t.amountCents),
          );
        expect(flexible?.spentCents ?? 0).toBe(spent);
        expect(flexBudget(snapshot, MONTH).planCents).toBe(flexible?.planCents ?? 0);
      }),
    );
  });
});
