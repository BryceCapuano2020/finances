import { describe, expect, it } from "vitest";
import { account } from "../insights/testkit.ts";
import { accountHoldings } from "../objects/account-rows.ts";
import type { AccountReturn } from "./returns.ts";
import {
  accountReturnRows,
  returnParts,
  returnSectionShown,
  shownRangeEnd,
  shownRangeStart,
} from "./screen.ts";

const row = (accountId: string, more: Partial<AccountReturn> = {}): AccountReturn => ({
  accountId,
  startDate: "2030-01-01",
  startValueCents: 0,
  valueCents: 10_050,
  balanceCents: 10_050,
  valueChangeCents: 100,
  netContributionsCents: 50,
  marketChangeCents: 50,
  twr: null,
  asOf: "2030-12-31",
  ...more,
});

describe("accountReturnRows", () => {
  const accounts = ["Zed", "Ada", "Mia"].map((name, i) => account({ id: `a${i}`, name }));

  it("shows today's balance, whatever day the figures end", () => {
    const behind = row("a0", { valueCents: 4_000, balanceCents: 9_000 });
    expect(accountReturnRows([behind], accounts)[0]?.shownBalanceCents).toBe(9_000);
  });

  it("lists the largest balance first, then by name", () => {
    const rows = [row("a0"), row("a1", { balanceCents: 5_000 }), row("a2")];
    expect(accountReturnRows(rows, accounts).map((r) => r.name)).toEqual(["Mia", "Zed", "Ada"]);
  });

  it("shows whole dollars that add up to the rounded total", () => {
    const rows = accountReturnRows([row("a0"), row("a1"), row("a2")], accounts);
    expect(rows.map((r) => r.shownBalanceCents).sort()).toEqual([10_000, 10_100, 10_100]);
    expect(rows.map((r) => r.shownMarketChangeCents).sort()).toEqual([0, 100, 100]);
  });

  it("leaves an unknown figure unknown", () => {
    const [only] = accountReturnRows([row("a0", { marketChangeCents: null })], accounts);
    expect(only?.shownMarketChangeCents).toBeNull();
  });
});

describe("returnParts", () => {
  it("shows two parts that add up to the shown change", () => {
    expect(returnParts(row("a"))).toEqual({
      valueChangeCents: 100,
      marketChangeCents: 100,
      netContributionsCents: 0,
    });
  });

  it("keeps a known change when the split is unknown", () => {
    const unknown = row("a", { marketChangeCents: null, netContributionsCents: null });
    expect(returnParts(unknown)).toEqual({
      valueChangeCents: 100,
      marketChangeCents: null,
      netContributionsCents: null,
    });
  });
});

describe("returnSectionShown", () => {
  it.each([
    ["a year of history", {}, true],
    ["30 days", { startDate: "2030-12-01" }, true],
    ["29 days", { startDate: "2030-12-02" }, false],
    ["no start", { startDate: null }, false],
    ["no change", { valueChangeCents: null }, false],
  ])("with %s", (_, more, shown) => {
    expect(returnSectionShown(row("a", more))).toBe(shown);
  });
});

describe("shownRangeEnd", () => {
  it.each([
    ["2030-12-31", null],
    ["2030-12-30", null],
    ["2030-12-29", "2030-12-29"],
  ])("figures to %s", (asOf, shown) => {
    expect(shownRangeEnd(asOf, "2030-12-31")).toBe(shown);
  });
});

describe("accountHoldings as shown", () => {
  it("rounds rows that add up to the shown balance", () => {
    const holdings = ["AAA", "BBB"].map((symbol) => ({
      accountId: "a",
      symbol,
      quantity: 1,
      valueCents: 3_350,
      costBasisCents: null,
    }));
    const accounts = [{ id: "a", balanceCents: 10_050 }];
    expect(accountHoldings({ holdings, accounts }, "a").map((h) => h.shownCents)).toEqual([
      3_400, 3_400, 3_300,
    ]);
  });
});

describe("shownRangeStart", () => {
  it.each([
    ["2030-01-01", null],
    ["2030-01-02", null],
    ["2030-03-01", "2030-03-01"],
    [null, null],
  ])("figures from %s", (startDate, shown) => {
    expect(shownRangeStart(startDate, "2030-01-01")).toBe(shown);
  });
});
