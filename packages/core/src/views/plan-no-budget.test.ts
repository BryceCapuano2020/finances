import { describe, expect, it } from "vitest";
import { ledger, spend } from "../budget/fixtures.ts";
import { budgetFor } from "../budget/for-month.ts";
import { category, stream } from "../insights/testkit.ts";
import { holds, snapshotArb } from "../testkit/snapshot.ts";
import { billsCardFigures } from "./bill-card.ts";
import { billsView } from "./bills.ts";
import { planView } from "./plan.ts";

const today = "2026-12-15";
const month = "2026-12";

const snapshot = ledger({
  asOf: today,
  categories: [
    category({ id: "power", variability: "fixed" }),
    category({ id: "rent", variability: "fixed" }),
    category({ id: "fun", variability: "flexible" }),
  ],
  recurring: [
    stream({
      id: "p",
      categoryId: "power",
      merchant: "Power Co",
      amountCents: -5000,
      lastDate: "2026-11-10",
      nextDate: "2026-12-10",
    }),
    stream({
      id: "r",
      categoryId: "rent",
      merchant: "Landlord",
      amountCents: -100000,
      lastDate: "2026-11-20",
      nextDate: "2026-12-20",
    }),
  ],
  transactions: [spend("a", "2026-12-09", 5500, "power"), spend("b", "2026-12-03", 2500, "fun")],
});

describe("a month with no budget lines", () => {
  const view = planView(snapshot, month, { today });

  it("shows what was spent with no planned, left or over figure", () => {
    expect(view.unbudgeted).toBe(true);
    expect(view.top).toEqual({ plannedCents: 0, spentCents: 8000, leftCents: 0 });
    for (const s of view.sections) {
      expect(s).toMatchObject({ unbudgeted: true, plannedCents: 0, leftCents: 0 });
      for (const r of s.rows)
        expect(r).toMatchObject({
          planCents: 0,
          rolloverCents: 0,
          leftCents: 0,
          overCents: 0,
          bar: null,
        });
    }
  });

  it("still heads the Bills card with paid out of the bills due", () => {
    const fixed = view.sections.find((s) => s.key === "fixed");
    expect(billsCardFigures(fixed, billsView(snapshot, month, today))).toEqual({
      paidCents: 5500,
      totalCents: 105500,
    });
  });

  it("never grades any month that has no lines", () => {
    holds(snapshotArb, ({ snapshot, month, today }) => {
      if (budgetFor(snapshot, month).length > 0) return;
      const { top, sections } = planView(snapshot, month, { today });
      expect(top.plannedCents).toBe(0);
      expect(top.leftCents).toBe(0);
      for (const r of sections.flatMap((s) => s.rows)) expect(r.overCents).toBe(0);
    });
  });
});
