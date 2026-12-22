import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { categoryPace } from "../budget/category-view.ts";
import { budgetFor } from "../budget/for-month.ts";
import { countedSpending, spentCents } from "../budget/spend.ts";
import { addMonths, monthOf } from "../dates.ts";
import { holds, snapshotArb } from "../testkit/snapshot.ts";
import { planView } from "./plan.ts";

const FLEXIBLE = new Set(["food", "fun", "gifts", "travel", "health"]);

describe("Plan", () => {
  it("shows each flexible category's spend as its object page does", () => {
    holds(
      snapshotArb,
      ({ snapshot, month, today }) => {
        const view = planView(snapshot, month, { whole: false, today });
        const rows = view.sections.flatMap((s) => s.rows).filter((r) => FLEXIBLE.has(r.id));
        for (const row of rows)
          expect(row.spentCents).toBe(categoryPace(snapshot, row.id, month, today).spentCents);
      },
      200,
    );
  });

  it("adds sections to the top figures and subtracts left from exact cents", () => {
    holds(snapshotArb, ({ snapshot, month, today }) => {
      const { sections, top, unbudgeted } = planView(snapshot, month, { whole: false, today });
      const sum = (pick: (s: (typeof sections)[number]) => number) =>
        sections.reduce((t, s) => t + pick(s), 0);
      expect(top.spentCents).toBe(sum((s) => s.spentCents));
      expect(top.plannedCents).toBe(sum((s) => s.plannedCents));
      expect(top.leftCents).toBe(unbudgeted ? 0 : top.plannedCents - top.spentCents);
      for (const row of sections.flatMap((s) => s.rows)) {
        const cap = row.planCents + row.rolloverCents;
        expect(row.leftCents).toBe(unbudgeted ? 0 : Math.max(0, cap - row.spentCents));
        expect(row.overCents).toBe(unbudgeted ? 0 : Math.max(0, row.spentCents - cap));
      }
    });
  });
});

describe("rollover", () => {
  it("carries last month's plan minus its posted spend", () => {
    holds(
      fc.tuple(snapshotArb, fc.nat({ max: 50_000 }), fc.integer({ min: -9_000, max: 9_000 })),
      ([{ snapshot, month }, plannedCents, rolloverCents]) => {
        const next = addMonths(month, 1);
        const others = snapshot.budget.filter((l) => l.categoryId !== "fun");
        const ledger = {
          ...snapshot,
          asOf: `${addMonths(next, 1)}-01`,
          budget: [
            ...others,
            { month, categoryId: "fun", plannedCents: plannedCents + 1, rolloverCents },
            { month: next, categoryId: "fun", plannedCents: 0, rolloverCents: 0 },
          ],
        };
        const into = (m: string) =>
          budgetFor(ledger, m).find((l) => l.categoryId === "fun")?.rolloverCents;
        expect(into(month)).toBe(rolloverCents);
        const firstCovered = snapshot.transactions.map((t) => monthOf(t.date)).sort()[0] ?? "";
        const spent = spentCents(
          countedSpending(ledger, month).filter((t) => t.categoryId === "fun"),
        );
        const carried = month < firstCovered ? 0 : plannedCents + 1 - spent;
        // Debt stops at one month's plan. Credit is not capped.
        expect(into(next)).toBe(
          month < firstCovered
            ? rolloverCents
            : Math.max(rolloverCents + carried, -(plannedCents + 1)),
        );
      },
    );
  });
});
