import { beforeAll, describe, expect, it } from "vitest";
import { type DbBudget, ROUTE_BUDGETS } from "./budgets.ts";
import { type Measured, measureApp } from "./measure.ts";
import { overBudget } from "./over-budget.ts";
import { ALL_SCENARIOS } from "./scenarios.ts";

const measurements = new Map<string, Measured>();

beforeAll(async () => {
  const run = await measureApp();
  for (const scenario of ALL_SCENARIOS)
    measurements.set(`${scenario.method} ${scenario.url}`, await run(scenario));
}, 60_000);

describe("database cost budgets", () => {
  it("budgets every measured route and nothing else", () => {
    const measured = new Set([...measurements.values()].map((m) => m.route));
    expect([...measured].sort()).toEqual(Object.keys(ROUTE_BUDGETS).sort());
  });

  it.each(ALL_SCENARIOS.map((s) => [`${s.method} ${s.url}`, s] as const))(
    "%s stays within its budget",
    (key, scenario) => {
      const measured = measurements.get(key) as Measured;
      expect(measured.status).toBeLessThan(300);
      const budget = scenario.budget ?? ROUTE_BUDGETS[measured.route];
      expect(budget, `no budget for ${measured.route}`).toBeDefined();
      expect(overBudget(measured, budget as DbBudget)).toEqual([]);
    },
  );
});
