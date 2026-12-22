import { expect, it } from "vitest";
import { household, months, tx } from "../../../../test/household.ts";

const TODAY = "2026-09-10";

it("reports the net worth a past range ended on, not one shifted to today", async () => {
  const { ask } = await household(TODAY, {
    accounts: [{ id: "a1", balanceCents: 5_000_000 }],
    balances: [
      { accountId: "a1", date: "2025-11-30", balanceCents: 950_000 },
      { accountId: "a1", date: "2025-12-31", balanceCents: 1_000_000 },
      { accountId: "a1", date: TODAY, balanceCents: 5_000_000 },
    ],
  });
  const found = await ask("get_net_worth", { from: "2025-11-01", to: "2025-12-31" });
  expect(found.series.at(-1)).toEqual({ date: "2025-12-31", net_worth_cents: 1_000_000 });
});

it("does not put today's balance in a past range for a limited connection", async () => {
  const { ask } = await household(
    TODAY,
    {
      accounts: [{ id: "a1", balanceCents: 5_000_000 }],
      transactions: months("2025-01", 3).map((m) => tx(`${m}-05`, -1_000, "dining")),
    },
    ["a1"],
  );
  const found = await ask("get_net_worth", { from: "2025-01-01", to: "2025-12-31" });
  expect([found.series, found.series_bands]).toEqual([[], []]);
});

it("counts no net worth change when an account only connected", async () => {
  // Both balances never move. The brokerage was linked on 31 August.
  const { ask } = await household(TODAY, {
    accounts: [
      { id: "a1", source: "plaid", balanceCents: 1_000_000 },
      { id: "inv", source: "plaid", type: "investment", balanceCents: 8_000_000 },
    ],
    balances: [
      { accountId: "a1", date: "2026-01-31", balanceCents: 1_000_000 },
      { accountId: "a1", date: TODAY, balanceCents: 1_000_000 },
      { accountId: "inv", date: "2026-08-31", balanceCents: 8_000_000 },
      { accountId: "inv", date: TODAY, balanceCents: 8_000_000 },
    ],
  });
  const { series } = await ask("get_net_worth", { from: "2026-01-01", to: TODAY });
  expect(series.at(-1).net_worth_cents - series[0].net_worth_cents).toBe(0);
});

it("gives the portfolio value on the last day of a past range", async () => {
  const { ask } = await household(TODAY, {
    accounts: [{ id: "inv", type: "investment", balanceCents: 9_000_000 }],
    balances: [
      { accountId: "inv", date: "2025-01-01", balanceCents: 2_000_000 },
      { accountId: "inv", date: "2025-12-31", balanceCents: 2_500_000 },
      { accountId: "inv", date: TODAY, balanceCents: 9_000_000 },
    ],
  });
  const found = await ask("get_investments", { from: "2025-01-01", to: "2025-12-31" });
  expect(found.portfolio_value_cents).toBe(2_500_000);
});
