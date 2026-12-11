import { describe, expect, it } from "vitest";
import { DEMO_TODAY, demoNetWorth, demoSnapshot } from "./fixtures.ts";
import { budgetSections } from "./lib/budget.ts";
import { cashFlow } from "./lib/cashflow.ts";
import { netWorth, netWorthSeries } from "./lib/networth.ts";

describe("demo fixtures", () => {
  const s = demoSnapshot();
  it("only uses known ids", () => {
    const accounts = new Set(s.accounts.map((a) => a.id));
    const categories = new Set(s.categories.map((c) => c.id));
    for (const t of s.transactions) {
      expect(accounts.has(t.accountId)).toBe(true);
      if (t.categoryId) expect(categories.has(t.categoryId)).toBe(true);
    }
  });
  it("feeds the derived math", () => {
    expect(budgetSections("2030-12", s.categories, s.budget, s.transactions).length).toBe(3);
    const flow = cashFlow(s.categories, s.transactions, "2030-12-01", "2030-12-31");
    expect(flow.incomeCents).toBeGreaterThan(0);
    const series = netWorthSeries(demoNetWorth(), s.accounts, DEMO_TODAY);
    expect(series.length).toBe(366);
    expect(series.at(-1)?.cents).toBe(netWorth(s.accounts));
  });
});
