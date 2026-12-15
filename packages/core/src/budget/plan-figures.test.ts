import { describe, expect, it } from "vitest";
import { billShownCents, planFigure, planSums, sectionSums } from "./plan-figures.ts";

const row = (plannedCents: number, spentCents: number) => ({ plannedCents, spentCents });

describe("planFigure", () => {
  it.each([
    ["under plan", row(20000, 5000), { planCents: 20000, leftCents: 15000, overCents: 0 }],
    ["on plan", row(20000, 20000), { planCents: 20000, leftCents: 0, overCents: 0 }],
    ["over plan", row(20000, 26000), { planCents: 20000, leftCents: 0, overCents: 6000 }],
    ["a refund month", row(20000, -7000), { planCents: 20000, leftCents: 27000, overCents: 0 }],
    ["non-monthly over its month plan", row(20000, 44600), { leftCents: 0, overCents: 24600 }],
  ])("%s", (_, input, expected) => {
    expect(planFigure(input)).toMatchObject({ ...expected, spentCents: input.spentCents });
  });

  it.each([
    ["no plan, some spend", row(0, 19400)],
    ["no plan, no spend", row(0, 0)],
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
    expect(planSums([row(20000, 5000), row(10000, 14000), row(0, 3000)])).toEqual({
      plannedCents: 30000,
      spentCents: 22000,
      leftCents: 8000,
      overCents: 0,
    });
  });
});

describe("sectionSums", () => {
  it.each([
    [
      "section headings add up to the header",
      [row(153500, 47300), row(273800, 227200), row(20000, -7000), row(0, 14800)],
      { plannedCents: 447300, spentCents: 282300, leftCents: 165000, overCents: 0 },
    ],
    [
      "spend past the plans shows over",
      [row(20000, 15000), row(0, 9000)],
      { plannedCents: 20000, spentCents: 24000, leftCents: 0, overCents: 4000 },
    ],
  ])("%s", (_, sections, expected) => {
    expect(sectionSums(sections)).toEqual(expected);
  });
});

describe("billShownCents", () => {
  it.each([
    [
      "a paid bill shows what was paid",
      { plannedCents: 10000, spentCents: 8700, unpaidCents: 0 },
      8700,
    ],
    [
      "an unpaid bill shows its plan",
      { plannedCents: 45000, spentCents: 0, unpaidCents: 45000 },
      45000,
    ],
    [
      "a part paid bill shows its plan",
      { plannedCents: 12000, spentCents: 6000, unpaidCents: 6000 },
      12000,
    ],
    [
      "a bill with nothing paid or due shows its plan",
      { plannedCents: 1600, spentCents: 0, unpaidCents: 0 },
      1600,
    ],
  ])("%s", (_, bill, shown) => {
    expect(billShownCents(bill)).toBe(shown);
  });
});
