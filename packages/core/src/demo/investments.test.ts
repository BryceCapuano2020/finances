import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import { holdingRows } from "../investments/holdings.ts";
import { demoInvestmentInput, demoInvestments } from "./history.ts";
import { demoSnapshot } from "./snapshot.ts";

const FROM = "2025-12-10";
const TO = "2026-12-10";

const rowsOf = (id: string) => {
  const { accounts, holdings } = demoSnapshot();
  return holdingRows(
    holdings.filter((h) => h.accountId === id),
    accounts.find((a) => a.id === id)?.balanceCents ?? 0,
  );
};

describe("demo holdings", () => {
  it("fill the brokerage balance with a gain, an unknown cost and a loss", () => {
    expect(rowsOf("brokerage").map((r) => [r.symbol, r.sharePercent, r.gainRatio])).toEqual([
      ["VTI", 62, 0.25],
      ["VXUS", 29, null],
      ["BND", 9, -0.071],
    ]);
  });

  it("leave cash in the Roth IRA, whose shares round to 101", () => {
    const rows = rowsOf("ira");
    expect(rows.map((r) => [r.symbol, r.sharePercent, r.gainRatio])).toEqual([
      ["VNQ", 52, 0.5],
      ["VTI", 21, 0],
      ["VXUS", 21, null],
      ["BND", 5, -0.1],
      [null, 2, null],
    ]);
    expect(rows.reduce((sum, r) => sum + (r.sharePercent ?? 0), 0)).toBe(101);
  });
});

describe("demo investment accounts", () => {
  it("add up to the portfolio to the cent on every date", () => {
    const { accounts, balances, flows } = demoInvestmentInput(FROM, TO);
    const { series, contributions } = demoInvestments(FROM, TO);
    expect(accounts.map((a) => a.id)).toEqual(["brokerage", "ira"]);
    for (const point of series)
      expect(
        balances.filter((b) => b.date === point.date).reduce((s, b) => s + b.balanceCents, 0),
      ).toBe(point.valueCents);
    expect(flows.reduce((s, f) => s + f.amountCents, 0)).toBe(contributions?.netCents);
  });

  it("split the market change so the rows sum to the portfolio", () => {
    const perf = demoInvestments(FROM, TO);
    const market = perf.accounts.map((a) => a.marketChangeCents ?? 0);
    expect(perf.marketChangeCents).toBe(market.reduce((s, m) => s + m, 0));
    for (const a of perf.accounts)
      expect(a.valueChangeCents).toBe((a.marketChangeCents ?? 0) + (a.netContributionsCents ?? 0));
  });

  it.each([365, 1095, 1825])(
    "give each account its own return, the total between them, over %i days",
    (days) => {
      const perf = demoInvestments(addDays(TO, -days), TO);
      const [low = 0, high = 0] = perf.accounts.map((a) => a.twr?.total ?? 0).sort((a, b) => a - b);
      expect(high - low).toBeGreaterThan(0.01);
      expect(perf.twr?.total).toBeGreaterThan(low);
      expect(perf.twr?.total).toBeLessThan(high);
    },
  );

  it.each(["single-point", "no-flows"])("claim no market change in %s", (scenario) => {
    expect(demoInvestments(FROM, TO, scenario).marketChangeCents).toBeNull();
  });

  it("leave a hidden account out", () => {
    expect(demoInvestments(FROM, TO, null, ["ira"]).accounts.map((a) => a.accountId)).toEqual([
      "brokerage",
    ]);
  });
});
