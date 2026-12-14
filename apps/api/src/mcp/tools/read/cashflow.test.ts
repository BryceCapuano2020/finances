import {
  DEMO_TODAY,
  demoSnapshot,
  headlineFigures,
  historyStart,
  landedFigures,
  monthEnd,
  withDefaults,
} from "@finances/core";
import { expect, it } from "vitest";
import { call, fakeLedger, readContext } from "../../../../test/mcp-read.ts";
import { getCashFlow } from "./cashflow.ts";
import { validateOutput } from "./testing.ts";

const odd = demoSnapshot();
const oddCents = {
  ...odd,
  transactions: odd.transactions.map((t) => ({ ...t, amountCents: t.amountCents + 37 })),
};

const withCents = (showCents: boolean, snapshot = demoSnapshot()) =>
  readContext(
    {},
    {
      ledger: { ...fakeLedger({ snapshot }), preferences: async () => withDefaults({ showCents }) },
    },
  );

type Month = {
  month: string;
  income_cents: number;
  spending_cents: number;
  saved_cents: number;
  savings_rate: number | null;
};
const months = (data: Record<string, unknown>) => data.months as Month[];

it("shows the Saved figure of the open month", async () => {
  const { data } = await call(
    getCashFlow,
    { from_month: "2030-10", to_month: "2030-12" },
    withCents(false),
  );
  const core = headlineFigures(
    { ...demoSnapshot(), asOf: DEMO_TODAY },
    DEMO_TODAY,
    historyStart(DEMO_TODAY),
  );
  expect(months(data).map((m) => m.month)).toEqual(["2030-10", "2030-11", "2030-12"]);
  expect(months(data)[2]?.saved_cents).toBe(core.savedCents);
  expect(validateOutput(getCashFlow, data)).toBe(null);
});

it("computes each month from the landed cash flow", async () => {
  const { data } = await call(
    getCashFlow,
    { from_month: "2030-11", to_month: "2030-11" },
    withCents(false),
  );
  const landed = landedFigures(demoSnapshot(), "2030-11-01", monthEnd("2030-11"), DEMO_TODAY);
  expect(months(data)[0]).toMatchObject({
    income_cents: landed.incomeCents,
    spending_cents: landed.spentCents,
    saved_cents: landed.incomeCents - landed.spentCents,
  });
  const income = months(data)[0]?.income_cents ?? 0;
  expect(months(data)[0]?.savings_rate).toBeCloseTo((income - landed.spentCents) / income, 3);
});

it("refuses a backwards or oversized range", async () => {
  expect((await call(getCashFlow, { from_month: "2030-12", to_month: "2030-10" })).isError).toBe(
    true,
  );
  expect((await call(getCashFlow, { from_month: "2020-01", to_month: "2030-12" })).isError).toBe(
    true,
  );
});

it("shows whole dollars when Show cents is off, and saved still adds up", async () => {
  const { data } = await call(
    getCashFlow,
    { from_month: "2030-10", to_month: "2030-12" },
    withCents(false, oddCents),
  );
  for (const m of months(data)) {
    expect([m.income_cents, m.spending_cents, m.saved_cents].map((c) => c % 100)).toEqual([
      0, 0, 0,
    ]);
    expect(m.saved_cents).toBe(m.income_cents - m.spending_cents);
  }
  const exact = await call(
    getCashFlow,
    { from_month: "2030-10", to_month: "2030-12" },
    withCents(true, oddCents),
  );
  expect(
    months(exact.data).some((m) => m.income_cents % 100 !== 0 || m.spending_cents % 100 !== 0),
  ).toBe(true);
  months(exact.data).forEach((m, i) => {
    expect(Math.abs(m.income_cents - (months(data)[i]?.income_cents ?? 0))).toBeLessThan(100);
    expect(Math.abs(m.spending_cents - (months(data)[i]?.spending_cents ?? 0))).toBeLessThan(100);
  });
});
