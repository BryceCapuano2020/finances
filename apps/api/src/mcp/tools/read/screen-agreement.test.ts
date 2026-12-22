import {
  billsView,
  breakdownView,
  cashFlowViews,
  comparePeriod,
  historyStart,
  includedFlexible,
  monthEnd,
  overviewStrip,
  periodOf,
  planView,
} from "@finances/core";
import fc from "fast-check";
import { expect, it } from "vitest";
import { household, months, tx } from "../../../../test/household.ts";

// Every headline figure a tool gives must be the figure its screen works out from the same ledger.
const exact = { whole: false };

const charge = fc.record({
  monthsBack: fc.integer({ min: 0, max: 7 }),
  day: fc.integer({ min: 1, max: 28 }),
  cents: fc.integer({ min: 100, max: 300_000 }),
  category: fc.constantFrom("groceries", "dining", "rent", null),
});

const generated = fc.record({
  day: fc.integer({ min: 1, max: 28 }),
  charges: fc.array(charge, { maxLength: 30 }),
  payCents: fc.integer({ min: 0, max: 900_000 }),
  balanceCents: fc.integer({ min: 0, max: 5_000_000 }),
});

it("gives the figures the screens show, for any household", async () => {
  await fc.assert(
    fc.asyncProperty(generated, async ({ day, charges, payCents, balanceCents }) => {
      const month = "2026-09";
      const today = `${month}-${String(day).padStart(2, "0")}`;
      const past = months("2026-02", 8);
      const { ask, ledger } = await household(today, {
        accounts: [{ balanceCents }],
        transactions: [
          ...charges.map((c) =>
            tx(`${past[7 - c.monthsBack]}-${String(c.day).padStart(2, "0")}`, -c.cents, c.category),
          ),
          ...past.map((m) => tx(`${m}-01`, payCents, "pay")),
        ].filter((t) => (t.date as string) <= today),
      });
      const from = historyStart(today);
      const screen = await ledger.snapshot(from, today);
      const period = periodOf("month", today);
      const flexible = comparePeriod(includedFlexible(screen), period, today, "usual", from);
      const strip = overviewStrip(screen, period, today, [], exact);
      const flow = cashFlowViews(screen, `${month}-01`, monthEnd(month), today, exact).soFar
        .headline;
      const rate = flow.ratePercent === null ? null : flow.ratePercent / 100;

      expect(await ask("get_overview")).toMatchObject({
        flexible_spent_cents: flexible.spentCents,
        usual_cents: flexible.referenceToDateCents,
        drift_cents: flexible.deltaCents,
        net_worth_cents: strip.netWorthCents,
        saved_cents: cashFlowViews(screen, period.start, period.end, today).soFar.headline
          .savedCents,
      });
      const plan = await ask("get_plan");
      const top = planView(screen, month, { ...exact, showUnused: false }).top;
      expect(plan.top).toEqual({
        planned_cents: top.plannedCents,
        spent_cents: top.spentCents,
        left_cents: top.leftCents,
      });
      expect(plan.bills.left_cents).toBe(billsView(screen, month, today, exact).leftCents);
      expect(plan.savings.rate).toBe(rate);
      expect((await ask("get_spending", { month })).total_cents).toBe(
        breakdownView(screen, `${month}-01`, monthEnd(month), exact).totalCents,
      );
      expect(
        (await ask("get_cash_flow", { from_month: month, to_month: month })).months[0],
      ).toMatchObject({
        income_cents: flow.incomeCents,
        spending_cents: flow.spentCents,
        saved_cents: flow.savedCents,
        savings_rate: rate,
      });
    }),
    { numRuns: 20 },
  );
});
