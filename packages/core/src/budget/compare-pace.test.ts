import { describe, expect, it } from "vitest";
import { tx } from "../insights/testkit.ts";
import { compareAvailability, comparePace } from "./compare-pace.ts";
import { ledger, spend } from "./fixtures.ts";

const s = (transactions: ReturnType<typeof spend>[]) => ledger({ transactions });
const nonDecreasing = (c: number[]) => c.every((v, i) => i === 0 || v >= (c[i - 1] ?? 0));

describe("comparePace week", () => {
  const snapshot = s([
    spend("p1", "2026-12-01", 1000),
    spend("p2", "2026-12-04", 2000),
    spend("c1", "2026-12-07", 500),
    spend("c2", "2026-12-09", 700),
  ]);

  it("runs Monday to today against the previous week", () => {
    const r = comparePace(snapshot, "2026-12-09", "week");
    expect(r.current).toEqual([0, 500, 500, 1200]);
    expect(r.reference).toEqual([0, 0, 1000, 1000, 1000, 3000, 3000, 3000]);
    expect(r.spentCents).toBe(1200);
    expect(r.referenceToDateCents).toBe(1000);
    expect(r.referenceTotalCents).toBe(3000);
    expect(r.deltaCents).toBe(200);
    expect(r.xLabels).toBe("weekday");
    expect(r.referenceLabel).toEqual({ kind: "week", period: "2026-11-30" });
  });

  it("spans a year boundary", () => {
    const r = comparePace(
      s([spend("a", "2026-12-31", 900), spend("b", "2027-01-02", 100)]),
      "2027-01-03",
      "week",
    );
    expect(r.current).toEqual([0, 0, 0, 0, 900, 900, 1000, 1000]);
    expect(r.reference.at(-1)).toBe(0);
  });

  it("starts a new week on Monday", () => {
    expect(comparePace(snapshot, "2026-12-07", "week").current).toEqual([0, 500]);
    expect(comparePace(snapshot, "2026-12-13", "week").current).toHaveLength(8);
  });
});

describe("comparePace month", () => {
  it("compares with last month by day number, clamping a shorter month", () => {
    const snapshot = s([
      spend("f", "2026-02-10", 3000),
      spend("m", "2026-03-05", 1000),
      spend("m2", "2026-03-31", 400),
    ]);
    const r = comparePace(snapshot, "2026-03-31", "month");
    expect(r.current).toHaveLength(32);
    expect(r.reference).toHaveLength(32);
    expect(r.reference[10]).toBe(3000);
    expect(r.reference[31]).toBe(3000);
    expect(r.referenceToDateCents).toBe(3000);
    expect(r.deltaCents).toBe(1400 - 3000);
    expect(r.referenceLabel).toEqual({ kind: "month", period: "2026-02" });
    expect(r.xLabels).toBe("dayOfMonth");
  });

  it("uses December of the previous year for January", () => {
    const r = comparePace(
      s([spend("d", "2026-12-15", 800), spend("j", "2027-01-02", 100)]),
      "2027-01-20",
      "month",
    );
    expect(r.reference[15]).toBe(800);
    expect(r.referenceLabel.period).toBe("2026-12");
    expect(r.current).toHaveLength(21);
  });
});

describe("comparePace monthLastYear", () => {
  it("compares with the same month a year earlier", () => {
    const r = comparePace(
      s([spend("a", "2025-12-03", 5000), spend("b", "2026-12-04", 700)]),
      "2026-12-10",
      "monthLastYear",
    );
    expect(r.referenceLabel).toEqual({ kind: "month", period: "2025-12" });
    expect(r.referenceToDateCents).toBe(5000);
    expect(r.spentCents).toBe(700);
  });
});

describe("comparePace usual", () => {
  it("matches the usual average month", () => {
    const history = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"].map((m) =>
      spend(`h${m}`, `${m}-02`, 3000),
    );
    const r = comparePace(s([...history, spend("n", "2026-12-04", 1000)]), "2026-12-04", "usual");
    expect(r.current).toEqual([0, 0, 0, 0, 1000]);
    expect(r.referenceToDateCents).toBe(3000);
    expect(r.deltaCents).toBe(-2000);
    expect(r.referenceLabel).toEqual({ kind: "usual", period: null });
  });

  it("has an empty reference without history", () => {
    const r = comparePace(s([spend("n", "2026-12-04", 1000)]), "2026-12-04", "usual");
    expect(r.reference).toEqual([]);
    expect(r.referenceTotalCents).toBe(0);
  });
});

describe("comparePace year", () => {
  it("buckets by month and compares with last year, across a boundary", () => {
    const snapshot = s([
      spend("a", "2025-01-10", 1000),
      spend("b", "2025-12-10", 2000),
      spend("c", "2026-01-05", 400),
    ]);
    const r = comparePace(snapshot, "2026-01-20", "year");
    expect(r.current).toEqual([0, 400]);
    expect(r.reference).toHaveLength(13);
    expect(r.referenceToDateCents).toBe(1000);
    expect(r.referenceTotalCents).toBe(3000);
    expect(r.deltaCents).toBe(-600);
    expect(r.xLabels).toBe("month");
    expect(r.referenceLabel).toEqual({ kind: "year", period: "2025" });
  });
});

describe("shared rules", () => {
  const snapshot = s([
    spend("food", "2026-12-07", 1000),
    spend("rent", "2026-12-07", 90000, "rent"),
    spend("move", "2026-12-07", 5000, "moves"),
    tx({
      id: "p",
      date: "2026-12-08",
      amountCents: -4000,
      categoryId: "dining",
      providerCategory: "TRANSFER_OUT_OTHER_TRANSFER_OUT",
    }),
  ]);

  it("counts all spending, drops transfers and person transfers, and never falls in any mode", () => {
    for (const mode of ["week", "month", "monthLastYear", "usual", "year"] as const) {
      const r = comparePace(snapshot, "2026-12-09", mode);
      expect(r.spentCents).toBe(91000);
      expect(nonDecreasing(r.current)).toBe(true);
      expect(nonDecreasing(r.reference)).toBe(true);
      expect(r.current[0]).toBe(0);
    }
  });

  it("takes a payback off the day of the expense it repays", () => {
    const refunded = s([
      spend("a", "2026-12-07", 1000),
      { ...spend("r", "2026-12-08", 0), amountCents: 300 },
    ]);
    expect(comparePace(refunded, "2026-12-09", "week").current).toEqual([0, 700, 700, 700]);
  });
});

describe("referenceComplete", () => {
  const history = [
    spend("a", "2026-01-15", 1000),
    spend("b", "2026-10-20", 1000),
    spend("c", "2026-11-05", 1000),
    spend("d", "2026-12-08", 1000),
  ];
  const snapshot = s(history);

  it("needs the whole reference period inside the data", () => {
    expect(comparePace(snapshot, "2026-12-09", "week").referenceComplete).toBe(true);
    expect(comparePace(snapshot, "2026-12-09", "month").referenceComplete).toBe(true);
    expect(comparePace(snapshot, "2026-12-09", "monthLastYear").referenceComplete).toBe(false);
    expect(comparePace(snapshot, "2026-12-09", "year").referenceComplete).toBe(false);
  });

  it("treats a week that starts before the first month as incomplete", () => {
    const young = s([spend("p", "2026-12-01", 1000), spend("q", "2026-12-09", 700)]);
    expect(comparePace(young, "2026-12-09", "week").referenceComplete).toBe(false);
  });

  it("needs one complete month for usual", () => {
    const first = s([spend("p", "2026-12-01", 1000)]);
    expect(comparePace(first, "2026-12-09", "usual").referenceComplete).toBe(false);
    expect(comparePace(snapshot, "2026-12-09", "usual").referenceComplete).toBe(true);
  });

  it("reports every mode at once", () => {
    expect(compareAvailability(snapshot, "2026-12-09")).toEqual({
      usual: true,
      week: true,
      month: true,
      monthLastYear: false,
      year: false,
    });
  });

  it("treats a month that starts before the first transaction as incomplete", () => {
    const partial = s([
      spend("a", "2026-11-15", 1000),
      spend("b", "2026-12-02", 1000),
      spend("c", "2026-12-09", 1000),
    ]);
    expect(comparePace(partial, "2026-12-09", "month").referenceComplete).toBe(false);
    const whole = s([spend("a", "2026-11-01", 1000), spend("c", "2026-12-09", 1000)]);
    expect(comparePace(whole, "2026-12-09", "month").referenceComplete).toBe(true);
  });
});
