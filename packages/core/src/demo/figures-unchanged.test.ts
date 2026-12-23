import { describe, expect, it } from "vitest";
import { budgetRows } from "../budget/budget-rows.ts";
import { planSums } from "../budget/plan-figures.ts";
import { sinkingFunds } from "../budget/sinking-funds.ts";
import { thirdPaycheck } from "../budget/third-paycheck.ts";
import { monthOf } from "../dates.ts";
import { headlineFigures } from "../figures/headline.ts";
import { cashFlow } from "../flows/cash-flow.ts";
import { DEMO_TODAY, demoSnapshot } from "./index.ts";

// Pins the demo figures that Cash flow and Budget show, so removing Goals
// cannot move a number: Saved, Saving rate, net worth, Budget sums, sinking
// funds and the Third paycheck "to savings" line.
describe("demo figures the Goals removal must not change", () => {
  const snapshot = demoSnapshot();
  const month = monthOf(DEMO_TODAY);

  it("keeps Saved, Saving rate and net worth", () => {
    const flow = cashFlow(snapshot, `${month}-01`, `${month}-31`, { today: DEMO_TODAY });
    const headline = headlineFigures(snapshot, DEMO_TODAY);
    expect({
      income: flow.incomeCents,
      expense: flow.expenseCents,
      net: flow.netCents,
      rate: flow.savingsRate,
      saved: headline.savedCents,
      netWorth: headline.netWorthCents,
    }).toMatchInlineSnapshot(`
      {
        "expense": 277583,
        "income": 960000,
        "net": 682417,
        "netWorth": 16778500,
        "rate": 0.7108510416666667,
        "saved": 42400,
      }
    `);
  });

  it("keeps the Budget sums", () => {
    const rows = budgetRows(snapshot, month, DEMO_TODAY);
    expect(
      planSums(rows.map((r) => ({ plannedCents: r.plannedCents ?? 0, spentCents: r.spentCents }))),
    ).toMatchInlineSnapshot(`
      {
        "leftCents": 152191,
        "overCents": 0,
        "plannedCents": 414600,
        "spentCents": 262409,
      }
    `);
  });

  it("keeps sinking funds and the Third paycheck line", () => {
    const settings = snapshot.budgetSettings;
    expect(settings && sinkingFunds(snapshot, DEMO_TODAY, settings)).toMatchInlineSnapshot(`
      [
        {
          "categoryId": "travel",
          "monthlySetAsideCents": 11858,
          "nextDueDate": "2027-07-12",
          "savedCents": 7000,
          "targetCents": 90000,
        },
      ]
    `);
    expect(
      ["2026-01", "2026-05", "2026-10", month].map((m) => thirdPaycheck(snapshot, m)),
    ).toMatchInlineSnapshot(`
      [
        null,
        null,
        null,
        {
          "paydays": [
            "2026-12-02",
            "2026-12-16",
            "2026-12-30",
          ],
          "routeToSavingsCents": 320000,
        },
      ]
    `);
  });
});
