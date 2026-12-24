import { addDays, DEMO_TODAY, demoSnapshot, investmentPerformance } from "@finances/core";
import { expect, it } from "vitest";
import { validateOutput } from "../../../../test/mcp/validate-output.ts";
import { call, fakeLedger, readContext } from "../../../../test/mcp-read.ts";
import { investmentInput } from "../../../db/investment-input.ts";
import { getInvestments } from "./investments.ts";

const FROM = "2026-06-01";

it("returns the performance the Wealth screen shows", async () => {
  const { data } = await call(getInvestments, { from: FROM, to: DEMO_TODAY });
  const perf = investmentPerformance(
    await investmentInput(fakeLedger(), FROM, DEMO_TODAY),
    FROM,
    DEMO_TODAY,
  );
  expect(perf.twr).not.toBeNull();
  expect(data).toMatchObject({
    portfolio_value_cents: perf.portfolioValueCents,
    twr_pct: Math.round((perf.twr?.total ?? 0) * 10_000) / 100,
    net_contributions_cents: perf.contributions?.netCents,
    benchmark: {
      symbol: "SPY",
      twr_pct: Math.round((perf.benchmark?.twr.total ?? 0) * 10_000) / 100,
    },
  });
  expect(validateOutput(getInvestments, data)).toBeNull();
});

it("lists holdings of open investment accounts only", async () => {
  const snapshot = demoSnapshot();
  const ledger = {
    snapshot: {
      ...snapshot,
      holdings: [
        {
          accountId: "brokerage",
          symbol: "VTI",
          quantity: 10,
          valueCents: 250_000,
          costBasisCents: 200_000,
        },
        {
          accountId: "checking",
          symbol: "ODD",
          quantity: 1,
          valueCents: 100,
          costBasisCents: null,
        },
      ],
    },
  };
  const { data } = await call(getInvestments, { from: FROM, to: DEMO_TODAY }, readContext(ledger));
  expect(data.holdings).toEqual([
    {
      account_id: "brokerage",
      symbol: "VTI",
      quantity: 10,
      value_cents: 250_000,
      cost_basis_cents: 200_000,
    },
  ]);
});

it("reports missing data instead of guessing", async () => {
  const { data } = await call(
    getInvestments,
    { from: FROM, to: DEMO_TODAY },
    readContext({}, { ledger: { ...fakeLedger(), accountBalances: async () => [] } }),
  );
  expect(data).toMatchObject({ twr_pct: null, benchmark: null });
  expect(validateOutput(getInvestments, data)).toBeNull();
});

it("refuses a range over five years", async () => {
  const result = await call(getInvestments, { from: "2020-01-01", to: DEMO_TODAY });
  expect(result.data).toMatchObject({ error: { code: "invalid_input" } });
});

it("defaults to the year ending today", async () => {
  const given = await call(getInvestments, { from: addDays(DEMO_TODAY, -365), to: DEMO_TODAY });
  const { data, isError } = await call(getInvestments, {});
  expect(isError).toBeUndefined();
  expect(data).toEqual(given.data);
  expect(getInvestments.input.from?.description).toContain("year");
});

it("trusts no return over days before deposits are known", async () => {
  const snapshot = demoSnapshot();
  const accounts = async (since: string) =>
    snapshot.accounts.map((a) => ({
      ...a,
      depositsKnownSince: since,
      depositsCheckedOn: DEMO_TODAY,
      updatedAt: `${DEMO_TODAY}T08:00:00Z`,
    }));
  const read = async (since: string) => {
    const ledger = { ...fakeLedger(), accounts: () => accounts(since) };
    const context = readContext({}, { ledger });
    const { data } = await call(getInvestments, { from: FROM, to: DEMO_TODAY }, context);
    return data as Record<string, unknown>;
  };
  expect(await read("2024-01-01")).toMatchObject({ returns_trusted: true });
  expect(await read("2026-10-01")).toMatchObject({
    returns_trusted: false,
    twr_pct: null,
    net_contributions_untrusted: true,
  });
});
