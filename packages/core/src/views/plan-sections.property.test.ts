import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { includedFlexible } from "../budget/flexible.ts";
import { budgetFor } from "../budget/for-month.ts";
import { flexBudget } from "../budget/hero.ts";
import type { Snapshot } from "../domain.ts";
import { settle } from "../schedule/index.ts";
import { CATEGORIES, household, IDS, MONTH, money, TODAY } from "../testkit/plan-household.ts";
import { entry, monthly, row } from "../testkit/schedule.ts";
import { billCard, billsCardFigures } from "./bill-card.ts";
import { billsView } from "./bills.ts";
import { type PlanOptions, planView } from "./plan.ts";

const exact = { whole: false, today: TODAY };

const sum = (cents: number[]) => cents.reduce((a, b) => a + b, 0);

describe("the Plan sections", { timeout: 60_000 }, () => {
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
          (fixed?.plannedCents ?? 0) + sum(headed.map((s) => s.plannedCents)),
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

  const unusedLessOver = (snapshot: Snapshot, billed: [string, number][]) => {
    const fixed = new Set(CATEGORIES.filter((c) => c.variability === "fixed").map((c) => c.id));
    return sum(
      [...new Set((snapshot.schedule ?? []).map((e) => e.categoryId ?? ""))].map((id) => {
        const scheduled = sum(
          (snapshot.schedule ?? [])
            .filter((e) => e.categoryId === id)
            .map((e) => Math.abs(e.amountCents)),
        );
        const counted = sum(billed.filter(([of]) => of === id).map(([, cents]) => cents));
        const line = budgetFor(snapshot, MONTH).find((l) => l.categoryId === id);
        const own = line?.plannedCents ?? 0;
        const room = Math.max(0, own + (id === "flex" ? 0 : (line?.rolloverCents ?? 0)));
        const planned = fixed.has(id)
          ? Math.max(own, scheduled)
          : Math.max(scheduled, Math.min(Math.max(scheduled, counted), room));
        return planned - counted;
      }),
    );
  };

  it("leave between Planned and the headers what bills don't use, less what they overspend", () => {
    fc.assert(
      fc.property(household, (snapshot) => {
        const { sections, top } = planView(snapshot, MONTH, { ...exact, showUnused: false });
        const card = billCard(
          sections.find((s) => s.key === "fixed"),
          billsView(snapshot, MONTH, TODAY, { whole: false }),
        );
        const headers = sum(sections.filter((s) => s.key !== "fixed").map((s) => s.plannedCents));
        const billed = card.rows.flatMap((r): [string, number][] =>
          r.kind === "bill" && !r.bill?.carried ? [[r.categoryId, r.amountCents]] : [],
        );
        const otherMonths = sum(card.rows.filter((r) => r.bill?.carried).map((r) => r.amountCents));
        expect(top.plannedCents - card.totalCents - headers).toBe(
          unusedLessOver(snapshot, billed) - otherMonths,
        );
      }),
      { numRuns: 600 },
    );
  });

  const unspent = (snapshot: Snapshot): Snapshot => {
    const scheduled = (id: string) =>
      sum(
        (snapshot.schedule ?? [])
          .filter((e) => e.categoryId === id)
          .map((e) => Math.abs(e.amountCents)),
      );
    return {
      ...snapshot,
      transactions: [],
      budget: snapshot.budget.map((l) =>
        scheduled(l.categoryId) === 0
          ? l
          : {
              ...l,
              plannedCents: Math.min(l.plannedCents, scheduled(l.categoryId)),
              rolloverCents: 0,
            },
      ),
    };
  };

  it("shows headers that add up to Planned in whole dollars when nothing is unused", () => {
    fc.assert(
      fc.property(household, (found) => {
        const snapshot = unspent(found);
        const options = { whole: true, today: TODAY, showUnused: false };
        const { sections, top } = planView(snapshot, MONTH, options);
        const card = billCard(
          sections.find((s) => s.key === "fixed"),
          billsView(snapshot, MONTH, TODAY, { whole: true }),
        );
        const others = sections.filter((s) => s.key !== "fixed").map((s) => s.plannedCents);
        expect(card.totalCents + sum(others)).toBe(top.plannedCents);
        expect(sum(card.rows.map((r) => r.amountCents))).toBe(card.totalCents);
        for (const r of card.rows) expect(r.amountCents % 100).toBe(0);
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

  it.each([
    { whole: false, budgeted: true },
    { whole: true, budgeted: true },
    { whole: false, budgeted: false },
    { whole: true, budgeted: false },
  ])("adds the Bills card rows up to its header (%o)", ({ whole, budgeted }) => {
    fc.assert(
      fc.property(household, (found) => {
        const snapshot = budgeted ? found : { ...found, budget: [] };
        const options = { whole, today: TODAY, showUnused: false };
        const fixed = planView(snapshot, MONTH, options).sections.find((s) => s.key === "fixed");
        const view = billsView(snapshot, MONTH, TODAY, { whole });
        const card = billCard(fixed, view);
        expect(sum(card.rows.map((r) => r.amountCents))).toBe(card.totalCents);
        expect(sum(card.rows.map((r) => r.paidCents))).toBe(card.paidCents);
        for (const r of card.rows) {
          expect(r.paidCents).toBeLessThanOrEqual(r.amountCents);
          if (whole) expect(Math.abs(r.amountCents % 100) + Math.abs(r.paidCents % 100)).toBe(0);
        }
      }),
      { numRuns: 600 },
    );
  });

  it("shows the plan above a category's bills only in Left", () => {
    const water = entry({
      name: "Water Co",
      amountCents: -8_800,
      anchor: "2030-03-20",
      categoryId: "fixedA",
      cadence: monthly(20),
    });
    const home = (transactions: Snapshot["transactions"]): Snapshot => ({
      asOf: TODAY,
      accounts: [],
      categories: CATEGORIES,
      transactions,
      budget: [{ month: MONTH, categoryId: "fixedA", plannedCents: 62_200, rolloverCents: 0 }],
      recurring: [],
      schedule: [water],
      rules: [],
      holdings: [],
    });
    const cardOf = (snapshot: Snapshot) => {
      const fixed = planView(snapshot, MONTH, { ...exact, showUnused: false }).sections.find(
        (s) => s.key === "fixed",
      );
      const view = billsView(snapshot, MONTH, TODAY, { whole: false });
      return { view, card: billCard(fixed, view) };
    };
    const figures = (snapshot: Snapshot) =>
      cardOf(snapshot).card.rows.map((r) => [r.kind, r.amountCents, r.paidCents]);
    expect(figures(home([]))).toEqual([["bill", 8_800, 0]]);
    const paid = row("2030-03-20", -8_800, "Water Co", { categoryId: "fixedA" });
    const loose = row("2030-03-15", -60_000, "Corner Shop", { categoryId: "fixedA" });
    expect(figures(home([paid, loose]))).toEqual([["bill", 8_800, 8_800]]);
    const { top } = planView(home([paid, loose]), MONTH, { ...exact, showUnused: false });
    expect([top.plannedCents, top.leftCents]).toEqual([62_200, -6_600]);
    expect(cardOf(home([])).view.leftCents).toBe(8_800);
  });
});
