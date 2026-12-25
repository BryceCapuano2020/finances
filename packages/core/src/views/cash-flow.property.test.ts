import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { breakdownView } from "../budget/hero.ts";
import { monthEnd } from "../dates.ts";
import { holds, snapshotArb } from "../testkit/snapshot.ts";
import { cashFlowViews, landedHeadline } from "./cash-flow.ts";

describe("cash flow", () => {
  it("income equals spent plus saved, exactly and within a dollar when rounded", () => {
    holds(
      fc.tuple(snapshotArb, fc.boolean()),
      ([{ snapshot, month, today }, whole]) => {
        const views = cashFlowViews(snapshot, `${month}-01`, monthEnd(month), today, { whole });
        for (const { headline, nodes } of [views.soFar, views.projected]) {
          const gap = headline.incomeCents - headline.spentCents - headline.savedCents;
          expect(Math.abs(gap)).toBeLessThanOrEqual(whole ? 100 : 0);
          const rows = nodes.filter((n) => n.kind === "income");
          if (rows.every((n) => n.valueCents > 0))
            expect(headline.incomeCents).toBeGreaterThanOrEqual(0);
        }
      },
      200,
    );
  });

  it("spends what Breakdown spends for a month that has landed", () => {
    holds(snapshotArb, ({ snapshot, month }) => {
      const from = `${month}-01`;
      const to = monthEnd(month);
      const breakdown = breakdownView(snapshot, from, to, { whole: false });
      expect(landedHeadline(snapshot, from, to, to, false).spentCents).toBe(breakdown.totalCents);
    });
  });

  it("names a loss From savings and ties its row to the headline", () => {
    holds(
      fc.tuple(snapshotArb, fc.boolean()),
      ([{ snapshot, month, today }, whole]) => {
        const views = cashFlowViews(snapshot, `${month}-01`, monthEnd(month), today, { whole });
        for (const mode of ["soFar", "projected"] as const) {
          const { headline, saved, nodes, chart } = views[mode];
          expect(saved.label).toBe(headline.savedCents < 0 ? "From savings" : "Saved");
          expect(saved.amountCents).toBe(Math.abs(headline.savedCents));
          const row = nodes.find((n) => n.kind === "fromSavings");
          if (!row) continue;
          const shown = mode === "projected" ? row.valueCents : row.landedCents;
          expect(shown).toBe(saved.amountCents);
          const ribbons = chart.links.filter((l) => l.source === "fromSavings");
          const belowZero = nodes
            .filter((n) => n.kind === "income" && n.landedCents < 0)
            .reduce((sum, n) => sum + n.landedCents, 0);
          expect(ribbons.reduce((sum, l) => sum + l.shownCents, 0)).toBe(
            Math.max(0, saved.amountCents + belowZero),
          );
        }
      },
      200,
    );
  });
});
