import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { includedFlexible } from "../budget/flexible.ts";
import { flexBudget } from "../budget/hero.ts";
import type { Category, Snapshot } from "../domain.ts";
import { dueDates } from "../schedule/index.ts";
import { entry, row } from "../testkit/schedule.ts";
import { billsCardFigures, billsView } from "./bills.ts";
import { planView } from "./plan.ts";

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

const dollars = (max: number) => fc.integer({ min: 0, max }).map((n) => n * 100);

const bill = fc.record({
  categoryId: fc.constantFrom(...IDS),
  cents: fc.integer({ min: 10, max: 900 }).map((n) => n * 100),
  day: fc.integer({ min: 1, max: 28 }),
  paid: fc.constantFrom(0, 0.5, 1, 1.5),
});

const household = fc
  .record({
    bills: fc.array(bill, { minLength: 1, maxLength: 5 }),
    lines: fc.array(dollars(2000), { minLength: 4, maxLength: 4 }),
    rollover: dollars(500),
    other: dollars(300),
  })
  .map(({ bills, lines, rollover, other }) => {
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
      dueDates(e, `${MONTH}-01`, `${MONTH}-28`)
        .filter(() => (bills[i]?.paid ?? 0) > 0)
        .map((date) =>
          row(date, e.amountCents * (bills[i]?.paid ?? 0), e.name, { categoryId: e.categoryId }),
        ),
    );
    const extra = ["yearly", "flex"].map((categoryId) =>
      row(`${MONTH}-15`, -other, `Shop ${categoryId}`, { categoryId }),
    );
    const snapshot: Snapshot = {
      asOf: TODAY,
      accounts: [],
      categories: CATEGORIES,
      transactions: [...paid, ...extra].filter((t) => t.amountCents !== 0),
      budget: IDS.map((categoryId, i) => ({
        month: MONTH,
        categoryId,
        plannedCents: lines[i] ?? 0,
        rolloverCents: categoryId === "yearly" ? rollover : 0,
      })).filter((l) => l.plannedCents > 0 || l.rolloverCents > 0),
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
  it("hold every planned and spent cent once, and add up to the top figures", () => {
    fc.assert(
      fc.property(household, (snapshot) => {
        const { sections, top } = planView(snapshot, MONTH, exact);
        const bills = billsView(snapshot, MONTH, TODAY, { whole: false });
        const fixed = sections.find((s) => s.key === "fixed");
        const card = billsCardFigures(fixed, bills);
        const rest = sections.filter((s) => s !== fixed);
        expect(top.plannedCents).toBe(card.totalCents + sum(rest.map((s) => s.plannedCents)));
        expect(top.spentCents).toBe(sum(sections.map((s) => s.spentCents)));
        expect(card.paidCents).toBeLessThanOrEqual(card.totalCents);
        expect(top.leftCents).toBe(top.plannedCents - top.spentCents);
        expect(top.spentCents).toBe(0 - sum(snapshot.transactions.map((t) => t.amountCents)));
      }),
    );
  });

  it("leaves a flexible category's bill out of flexible spending", () => {
    fc.assert(
      fc.property(household, (snapshot) => {
        const { sections } = planView(snapshot, MONTH, exact);
        const flexible = sections.flatMap((s) => s.rows).find((r) => r.id === "flex");
        const spent = 0 - sum(includedFlexible(snapshot).transactions.map((t) => t.amountCents));
        expect(flexible?.spentCents ?? 0).toBe(spent);
        expect(flexBudget(snapshot, MONTH).planCents).toBe(flexible?.planCents ?? 0);
      }),
    );
  });
});
