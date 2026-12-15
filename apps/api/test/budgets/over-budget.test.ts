import { expect, it } from "vitest";
import { overBudget } from "./over-budget.ts";

const measured = { route: "GET /api/x", status: 200, queries: 3, rowsRead: 50, rowsWritten: 0 };

it("names the route, the measured value and the budget for each overrun", () => {
  expect(overBudget(measured, { maxQueries: 2, maxRowsRead: 60, maxRowsWritten: 0 })).toEqual([
    "GET /api/x queries measured 3, budget 2",
  ]);
});

it("passes a route at its budget", () => {
  expect(overBudget(measured, { maxQueries: 3, maxRowsRead: 50, maxRowsWritten: 0 })).toEqual([]);
});
