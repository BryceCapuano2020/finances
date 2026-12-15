import { describe, expect, it } from "vitest";
import { planFigure, planSums } from "./plan-figures.ts";

const row = (
  plannedCents: number,
  spentCents: number,
  variability: "flexible" | "fixed" | "non_monthly" = "flexible",
  rolloverCents = 0,
) => ({ plannedCents, rolloverCents, spentCents, variability });

describe("planFigure", () => {
  it.each([
    ["under plan", row(20000, 5000), { planCents: 20000, leftCents: 15000, overCents: 0 }],
    ["on plan", row(20000, 20000), { planCents: 20000, leftCents: 0, overCents: 0 }],
    ["over plan", row(20000, 26000), { planCents: 20000, leftCents: 0, overCents: 6000 }],
    ["a refund month", row(20000, -7000), { planCents: 20000, leftCents: 27000, overCents: 0 }],
    [
      "monthly with rollover",
      row(20000, 26000, "flexible", 10000),
      { planCents: 30000, leftCents: 4000, overCents: 0 },
    ],
    [
      "non-monthly over its month plan despite rollover",
      row(20000, 44600, "non_monthly", 30000),
      { planCents: 20000, leftCents: 0, overCents: 24600 },
    ],
  ])("%s", (_, input, expected) => {
    expect(planFigure(input)).toMatchObject({ ...expected, spentCents: input.spentCents });
  });

  it.each([
    ["no plan, some spend", row(0, 19400)],
    ["no plan, non-monthly spend", row(0, 19400, "non_monthly")],
    ["non-monthly with only rollover", row(0, 5000, "non_monthly", 8000)],
  ])("%s is unplanned, with no basis to compare", (_, input) => {
    expect(planFigure(input)).toBeNull();
  });

  it.each([
    [row(20000, 0), 0, 0],
    [row(20000, 5000), 0.25, 0],
    [row(20000, 20000), 1, 0],
    [row(20000, 25000), 1, 0.25],
    [row(20000, 26000), 1, 0.25],
    [row(20000, -5000), 0, 0],
  ])("draws a plan track: %o fills %d and spills %d", (input, fill, spill) => {
    expect(planFigure(input)).toMatchObject({ fill, spill });
  });
});

describe("planSums", () => {
  it("adds planned rows and every row's spend", () => {
    expect(
      planSums([row(20000, 5000), row(10000, 14000), row(0, 3000), row(30000, 0, "fixed")]),
    ).toEqual({ plannedCents: 60000, spentCents: 22000, leftCents: 38000, overCents: 0 });
  });

  it("shows over once spend passes the plan", () => {
    expect(planSums([row(20000, 15000), row(0, 9000)])).toEqual({
      plannedCents: 20000,
      spentCents: 24000,
      leftCents: 0,
      overCents: 4000,
    });
  });
});
