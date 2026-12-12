import { describe, expect, it } from "vitest";
import { compoundingRollover } from "./budget-rollover.ts";
import { emptySnapshot, line, withSnapshot } from "./testkit.ts";

const lines = (values: Array<[string, number]>) =>
  values.map(([month, rolloverCents]) => line({ month, categoryId: "dining", rolloverCents }));

describe("compoundingRollover", () => {
  it("returns nothing for an empty snapshot", () => {
    expect(compoundingRollover(emptySnapshot())).toEqual([]);
  });

  it("flags a rollover that grew more negative two months in a row", () => {
    const snapshot = withSnapshot({
      budget: lines([
        ["2026-10", -5000],
        ["2026-11", -9000],
        ["2026-12", -15000],
      ]),
    });
    const [insight] = compoundingRollover(snapshot);
    expect(insight?.key).toBe("budget_drift:rollover:dining:2026-12");
    expect(insight?.severity).toBe("warn");
    expect(insight?.label).toBe("dining");
    expect(insight?.title).toContain("$150");
    expect(insight?.figures).toEqual([
      { label: "Rollover", cents: -15000 },
      { label: "Months growing", value: "2" },
      { label: "Last change", cents: -6000 },
    ]);
  });

  it("uses act when the last step is over $100", () => {
    const snapshot = withSnapshot({
      budget: lines([
        ["2026-10", -5000],
        ["2026-11", -9000],
        ["2026-12", -19001],
      ]),
    });
    expect(compoundingRollover(snapshot)[0]?.severity).toBe("act");
  });

  it("does not flag one month of growth", () => {
    const snapshot = withSnapshot({
      budget: lines([
        ["2026-10", -5000],
        ["2026-11", -5000],
        ["2026-12", -9000],
      ]),
    });
    expect(compoundingRollover(snapshot)).toEqual([]);
  });

  it("does not flag a gap in the months", () => {
    const snapshot = withSnapshot({
      budget: lines([
        ["2026-09", -5000],
        ["2026-11", -9000],
        ["2026-12", -15000],
      ]),
    });
    expect(compoundingRollover(snapshot)).toEqual([]);
  });

  it("does not flag positive rollover", () => {
    const snapshot = withSnapshot({
      budget: lines([
        ["2026-10", 5000],
        ["2026-11", 3000],
        ["2026-12", 1000],
      ]),
    });
    expect(compoundingRollover(snapshot)).toEqual([]);
  });

  it("counts a longer streak", () => {
    const snapshot = withSnapshot({
      budget: lines([
        ["2026-09", -1000],
        ["2026-10", -5000],
        ["2026-11", -9000],
        ["2026-12", -15000],
      ]),
    });
    expect(compoundingRollover(snapshot)[0]?.figures[1]).toEqual({
      label: "Months growing",
      value: "3",
    });
  });

  it("ignores future months", () => {
    const snapshot = withSnapshot({
      budget: lines([
        ["2026-12", -5000],
        ["2027-01", -9000],
        ["2027-02", -15000],
      ]),
    });
    expect(compoundingRollover(snapshot)).toEqual([]);
  });
});
