import { describe, expect, it } from "vitest";
import { entry, monthly } from "../testkit/schedule.ts";
import { paydayMonths } from "./budget-paydays.ts";
import { emptySnapshot, withSnapshot } from "./testkit.ts";

const everyTwoWeeks = (anchor: string) =>
  entry({
    name: "Acme Payroll",
    amountCents: 250000,
    anchor,
    categoryId: "pay",
    cadence: { every: "week", interval: 2 },
  });

const snapshotWith = (anchor: string) => withSnapshot({ schedule: [everyTwoWeeks(anchor)] });

describe("paydayMonths", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(paydayMonths(emptySnapshot())).toEqual([]);
  });

  it("flags the current month when it has three paydays", () => {
    const [insight] = paydayMonths(snapshotWith("2026-12-01"));
    expect(insight?.key).toBe("budget_drift:paydays:2026-12");
    expect(insight?.severity).toBe("info");
    expect(insight?.label).toBe("Paydays in December 2026");
    expect(insight?.title).toContain("3");
    expect(insight?.title).toContain("December 2026");
    expect(insight?.figures).toEqual([
      { label: "Paydays", value: "3" },
      { label: "Paycheck", cents: 250000 },
    ]);
    expect(insight?.subjectIds).toEqual(["pay"]);
  });

  it("looks one month ahead", () => {
    const keys = paydayMonths(snapshotWith("2026-12-05")).map((i) => i.key);
    expect(keys).toEqual(["budget_drift:paydays:2027-01"]);
  });

  it("does not flag months with two paydays", () => {
    expect(paydayMonths(snapshotWith("2026-12-11"))).toEqual([]);
  });

  it("ignores a paycheck that is not every two weeks", () => {
    const salaried = { ...everyTwoWeeks("2026-12-01"), cadence: monthly(1) };
    expect(paydayMonths(withSnapshot({ schedule: [salaried] }))).toEqual([]);
  });
});
