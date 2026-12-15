import { demoSnapshot, withDefaults } from "@finances/core";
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

it("lists each month with exact cents from the cash flow views", async () => {
  const { data } = await call(getCashFlow, { from_month: "2030-10", to_month: "2030-12" });
  expect(months(data).map((m) => m.month)).toEqual(["2030-10", "2030-11", "2030-12"]);
  expect(validateOutput(getCashFlow, data)).toBe(null);
  const exact = await call(
    getCashFlow,
    { from_month: "2030-10", to_month: "2030-12" },
    withCents(false, oddCents),
  );
  expect(
    months(exact.data).some((m) => m.income_cents % 100 !== 0 || m.spending_cents % 100 !== 0),
  ).toBe(true);
  for (const m of months(exact.data)) expect(m.saved_cents).toBe(m.income_cents - m.spending_cents);
});

it("refuses a backwards or oversized range", async () => {
  expect((await call(getCashFlow, { from_month: "2030-12", to_month: "2030-10" })).isError).toBe(
    true,
  );
  expect((await call(getCashFlow, { from_month: "2020-01", to_month: "2030-12" })).isError).toBe(
    true,
  );
});
