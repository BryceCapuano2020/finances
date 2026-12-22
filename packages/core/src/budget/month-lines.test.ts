import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addMonths } from "../dates.ts";
import type { BudgetLine, Snapshot } from "../domain.ts";
import { category, line } from "../insights/testkit.ts";
import { planView } from "../views/plan.ts";
import { ledger, spend } from "./fixtures.ts";
import { budgetFor } from "./for-month.ts";
import { editPlan, monthLines } from "./month-lines.ts";

const stored = [
  line({ categoryId: "a", month: "2026-10", plannedCents: 1000, rolloverCents: 7 }),
  line({ categoryId: "b", month: "2026-10", plannedCents: 2000 }),
];

const amounts = (budget: BudgetLine[], month: string) =>
  monthLines(budget, month).map((l) => [l.categoryId, l.plannedCents]);

describe("a month without plan lines", () => {
  it.each(["2026-11", "2026-12", "2027-05"])("shows the latest earlier plan in %s", (month) => {
    expect(monthLines(stored, month)).toEqual(
      stored.map((l) => ({ ...l, month, rolloverCents: 0 })),
    );
  });

  it("shows nothing before the first planned month, and its own lines where it has them", () => {
    expect(monthLines(stored, "2026-09")).toEqual([]);
    expect(monthLines(stored, "2026-10")).toEqual(stored);
  });

  it("is graded against the derived plan", () => {
    const snapshot = ledger({
      asOf: "2026-12-15",
      categories: [category({ id: "a", variability: "flexible" })],
      budget: [line({ categoryId: "a", month: "2026-10", plannedCents: 1000 })],
      transactions: [spend("t", "2026-12-02", 400, "a")],
    });
    const view = planView(snapshot, "2026-12", { whole: false });
    expect(view.top).toMatchObject({ plannedCents: 1000, spentCents: 400, leftCents: 600 });
    expect(view.unbudgeted).toBeUndefined();
  });
});

describe("editing a month without plan lines", () => {
  it("writes the whole derived plan with the edit", () => {
    const next = editPlan(stored, "2026-12", [{ categoryId: "a", plannedCents: 5 }]);
    expect(next.filter((l) => l.month === "2026-12")).toEqual([
      { month: "2026-12", categoryId: "a", plannedCents: 5, rolloverCents: 0 },
      { month: "2026-12", categoryId: "b", plannedCents: 2000, rolloverCents: 0 },
    ]);
  });

  it("keeps a removed line removed, the last one as zero", () => {
    const one = editPlan(stored, "2026-12", [{ categoryId: "a", plannedCents: null }]);
    expect(amounts(one, "2026-12")).toEqual([["b", 2000]]);
    const none = editPlan(one, "2026-12", [{ categoryId: "b", plannedCents: null }]);
    expect(amounts(none, "2026-12")).toEqual([["b", 0]]);
  });

  it("writes nothing when the removed line is not in the plan", () => {
    expect(editPlan(stored, "2026-12", [{ categoryId: "z", plannedCents: null }])).toBe(stored);
  });

  it("removes the last line outright in the first planned month", () => {
    const next = editPlan(stored, "2026-10", [
      { categoryId: "a", plannedCents: null },
      { categoryId: "b", plannedCents: null },
    ]);
    expect(next).toEqual([]);
  });
});

const MONTHS = Array.from({ length: 8 }, (_, i) => addMonths("2026-08", i));

const editArb = fc.record({
  month: fc.constantFrom(...MONTHS),
  categoryId: fc.constantFrom("a", "b", "c"),
  plannedCents: fc.option(fc.integer({ min: 0, max: 5000 }), { nil: null }),
});

const shownBefore = (snapshot: Snapshot, month: string) =>
  MONTHS.filter((m) => m < month).map((m) => budgetFor(snapshot, m));

describe("histories of plans and edits", () => {
  const snapshot = ledger({
    asOf: "2026-12-15",
    categories: ["a", "b", "c"].map((id) => category({ id, rollover: id === "a" })),
    transactions: [spend("s", "2026-09-02", 700, "a"), spend("t", "2026-11-02", 9000, "a")],
  });

  it("never changes an earlier month when a later one is edited", () => {
    fc.assert(
      fc.property(fc.array(editArb, { maxLength: 12 }), editArb, (history, edit) => {
        const budget = history.reduce((b, e) => editPlan(b, e.month, [e]), [] as BudgetLine[]);
        const after = editPlan(budget, edit.month, [edit]);
        expect(shownBefore({ ...snapshot, budget: after }, edit.month)).toEqual(
          shownBefore({ ...snapshot, budget }, edit.month),
        );
        const others = (b: BudgetLine[]) =>
          amounts(b, edit.month)
            .filter(([id]) => id !== edit.categoryId)
            .sort();
        if (amounts(budget, edit.month).some(([id]) => id !== edit.categoryId))
          expect(others(after)).toEqual(others(budget));
      }),
    );
  });
});
