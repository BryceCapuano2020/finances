import { describe, expect, it } from "vitest";
import { rangeAverages } from "../budget/figures.ts";
import { ledger, spend } from "../budget/fixtures.ts";
import { includedFlexible } from "../budget/flexible.ts";
import { tx } from "../insights/testkit.ts";
import { comparePeriod, periodCompareAvailability } from "./compare.ts";
import { periodOf } from "./period.ts";

const s = (transactions: ReturnType<typeof spend>[]) => ledger({ transactions });
const TODAY = "2026-12-09";

describe("comparePeriod previous", () => {
  const snapshot = s([
    spend("o1", "2026-11-03", 1000),
    spend("o2", "2026-11-20", 500, "rent"),
    spend("n1", "2026-12-05", 700),
    spend("future", "2026-12-20", 900),
  ]);

  it("counts all spending in the month so far against last month", () => {
    const r = comparePeriod(snapshot, periodOf("month", TODAY), TODAY, "previous");
    expect(r.current).toHaveLength(10);
    expect(r.spentCents).toBe(700);
    expect(r.reference[3]).toBe(1000);
    expect(r.referenceToDateCents).toBe(1000);
    expect(r.referenceTotalCents).toBe(1500);
    expect(r.deltaCents).toBe(-300);
    expect(r.xLabels).toBe("dayOfMonth");
    expect(r.referenceLabel).toEqual({ kind: "month", period: "2026-11-01" });
  });

  it("runs a past period to its end", () => {
    const r = comparePeriod(snapshot, periodOf("month", "2026-11-15"), TODAY, "previous");
    expect(r.current).toHaveLength(31);
    expect(r.spentCents).toBe(1500);
  });

  it("compares weeks Monday to today", () => {
    const week = s([spend("a", "2026-11-30", 400), spend("b", "2026-12-08", 100)]);
    const r = comparePeriod(week, periodOf("week", TODAY), TODAY, "previous");
    expect(r.current).toEqual([0, 0, 100, 100]);
    expect(r.reference).toEqual([0, 400, 400, 400, 400, 400, 400, 400]);
    expect(r.xLabels).toBe("weekday");
    expect(r.referenceLabel.kind).toBe("week");
  });

  it("compares days", () => {
    const day = s([spend("a", "2026-12-08", 400), spend("b", "2026-12-09", 100)]);
    const r = comparePeriod(day, periodOf("day", TODAY), TODAY, "previous");
    expect(r.current).toEqual([0, 100]);
    expect(r.reference).toEqual([0, 400]);
    expect(r.deltaCents).toBe(-300);
  });

  it("compares a year by month with the previous year", () => {
    const years = s([spend("a", "2025-02-10", 800), spend("b", "2026-01-10", 300)]);
    const r = comparePeriod(years, periodOf("year", TODAY), TODAY, "previous");
    expect(r.current).toHaveLength(13);
    expect(r.current[12]).toBe(300);
    expect(r.reference[2]).toBe(800);
    expect(r.xLabels).toBe("month");
    expect(r.referenceLabel).toEqual({ kind: "year", period: "2025-01-01" });
  });
});

describe("comparePeriod lastYear", () => {
  it("uses the same month a year earlier", () => {
    const snapshot = s([spend("a", "2025-12-02", 600), spend("b", "2026-12-02", 100)]);
    const r = comparePeriod(snapshot, periodOf("month", TODAY), TODAY, "lastYear");
    expect(r.referenceToDateCents).toBe(600);
    expect(r.referenceLabel).toEqual({ kind: "month", period: "2025-12-01" });
  });

  it("keeps the weekday for days and weeks", () => {
    const snapshot = s([spend("a", "2025-12-10", 600)]);
    const r = comparePeriod(snapshot, periodOf("day", TODAY), TODAY, "lastYear");
    expect(r.reference).toEqual([0, 600]);
    const w = comparePeriod(snapshot, periodOf("week", TODAY), TODAY, "lastYear");
    expect(w.referenceTotalCents).toBe(600);
  });

  it("equals previous for a year", () => {
    const snapshot = s([spend("a", "2025-05-02", 600), spend("b", "2026-05-02", 100)]);
    const year = periodOf("year", TODAY);
    expect(comparePeriod(snapshot, year, TODAY, "lastYear")).toEqual(
      comparePeriod(snapshot, year, TODAY, "previous"),
    );
  });
});

describe("comparePeriod usual", () => {
  it("takes the median day-by-day curve of recent months", () => {
    const snapshot = s([
      spend("a", "2026-09-01", 100),
      spend("b", "2026-10-02", 300),
      spend("c", "2026-11-02", 200),
      spend("d", "2026-12-03", 50),
    ]);
    const r = comparePeriod(snapshot, periodOf("month", TODAY), TODAY, "usual");
    expect(r.reference[2]).toBe(200);
    expect(r.referenceTotalCents).toBe(200);
    expect(r.referenceLabel).toEqual({ kind: "usual", period: null });
  });

  it("counts day 31 of longer reference months in a shorter target", () => {
    const day31 = ["2026-10-31", "2026-08-31", "2026-07-31", "2026-05-31"];
    const snapshot = s([
      spend("early", "2026-04-10", 1),
      ...day31.map((d, i) => spend(`d${i}`, d, 100)),
    ]);
    const r = comparePeriod(snapshot, periodOf("month", "2026-11-15"), "2026-11-15", "usual");
    expect(r.referenceTotalCents).toBe(100);
  });

  it("keeps the target length and ends on each reference's month-end", () => {
    const snapshot = s([spend("early", "2026-04-10", 1), spend("d31", "2026-10-31", 100)]);
    const r = comparePeriod(snapshot, periodOf("month", "2026-11-15"), "2026-11-15", "previous");
    expect(r.reference).toHaveLength(31);
    expect(r.referenceTotalCents).toBe(100);
    const usual = comparePeriod(snapshot, periodOf("month", "2026-11-15"), "2026-11-15", "usual");
    expect(usual.reference).toHaveLength(31);
  });

  const monthlyDining = s(
    ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"].map((m) =>
      spend(`m${m}`, `${m}-10`, 3100),
    ),
  );

  it("is the daily average times one day for a day", () => {
    const r = comparePeriod(monthlyDining, periodOf("day", TODAY), TODAY, "usual");
    expect(r.reference).toEqual([0, 100]);
  });

  it("is the daily average times seven for a week", () => {
    const r = comparePeriod(monthlyDining, periodOf("week", TODAY), TODAY, "usual");
    expect(r.referenceTotalCents).toBe(700);
    expect(r.reference).toHaveLength(8);
    expect(r.reference[3]).toBe(300);
  });

  it("adds the monthly averages for a year", () => {
    const months = Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, "0")}`);
    const past = s(months.map((m) => spend(`y${m}`, `${m}-01`, 3100)));
    const r = comparePeriod(past, periodOf("year", TODAY), TODAY, "usual");
    const rows = [...rangeAverages(past, "2026-01-01", "2026-12-31", TODAY).values()];
    expect(r.referenceTotalCents).toBe(rows.reduce((total, a) => total + a.avgCents, 0));
    expect(r.referenceTotalCents).toBeGreaterThan(0);
  });

  it("sums the category medians, not the median of the totals", () => {
    const rows = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];
    const skewed = s([
      ...rows.map((m, i) => spend(`d${m}`, `${m}-10`, i === 0 ? 100000 : 1000)),
      ...rows.map((m, i) => spend(`r${m}`, `${m}-10`, i === 1 ? 100000 : 1000, "rent")),
    ]);
    const r = comparePeriod(skewed, periodOf("month", TODAY), TODAY, "usual");
    expect(r.referenceTotalCents).toBe(2000);
  });

  it("is empty and incomplete without history", () => {
    const r = comparePeriod(
      s([spend("a", "2026-12-02", 100)]),
      periodOf("month", TODAY),
      TODAY,
      "usual",
    );
    expect(r.referenceComplete).toBe(false);
    expect(r.referenceTotalCents).toBe(0);
  });
});

describe("periodCompareAvailability", () => {
  const snapshot = s([spend("a", "2026-06-10", 100), spend("b", "2026-12-02", 100)]);

  it("needs the reference periods covered by data", () => {
    expect(periodCompareAvailability(snapshot, periodOf("month", TODAY), TODAY)).toEqual({
      usual: true,
      previous: true,
      lastYear: false,
    });
    expect(periodCompareAvailability(snapshot, periodOf("month", "2026-06-15"), TODAY)).toEqual({
      usual: false,
      previous: false,
      lastYear: false,
    });
    expect(periodCompareAvailability(snapshot, periodOf("year", TODAY), TODAY)).toEqual({
      usual: false,
      previous: false,
      lastYear: false,
    });
  });

  it("is all false without transactions", () => {
    expect(Object.values(periodCompareAvailability(s([]), periodOf("day", TODAY), TODAY))).toEqual([
      false,
      false,
      false,
    ]);
  });
});

describe("comparePeriod shared rules", () => {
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

  it("counts all spending, drops transfers and never falls", () => {
    for (const to of ["usual", "previous", "lastYear"] as const) {
      for (const kind of ["day", "week", "month", "year"] as const) {
        const r = comparePeriod(snapshot, periodOf(kind, TODAY), TODAY, to);
        expect(r.current.every((v, i) => i === 0 || v >= (r.current[i - 1] ?? 0))).toBe(true);
        expect(r.current[0]).toBe(0);
      }
    }
    expect(comparePeriod(snapshot, periodOf("month", TODAY), TODAY, "previous").spentCents).toBe(
      95000,
    );
  });

  it("takes a payback off on the day it arrives", () => {
    const refunded = s([
      spend("a", "2026-12-07", 1000),
      { ...spend("r", "2026-12-08", 0), amountCents: 300 },
    ]);
    expect(comparePeriod(refunded, periodOf("week", TODAY), TODAY, "previous").current).toEqual([
      0, 1000, 700, 700,
    ]);
  });
});

describe("coverage from the loaded window start", () => {
  const snapshot = s([spend("old", "2025-12-15", 1), spend("a", "2026-12-02", 100)]);

  it("needs data in the reference month, not only a wide window", () => {
    expect(
      periodCompareAvailability(
        s([spend("a", "2026-12-02", 100)]),
        periodOf("month", TODAY),
        TODAY,
        "2025-12-01",
      ).lastYear,
    ).toBe(false);
  });

  it("covers every period that starts on or after the window start", () => {
    expect(
      periodCompareAvailability(snapshot, periodOf("month", TODAY), TODAY, "2025-12-01"),
    ).toEqual({ usual: true, previous: true, lastYear: true });
  });

  it("does not cover a period that starts before the window start", () => {
    expect(
      periodCompareAvailability(snapshot, periodOf("month", TODAY), TODAY, "2025-12-02").lastYear,
    ).toBe(false);
  });
});

describe("references still in progress", () => {
  const snapshot = s([spend("a", "2026-02-10", 800)]);

  it("leaves the running year out of the next year's comparison", () => {
    const next = periodOf("year", "2027-03-01");
    const available = periodCompareAvailability(snapshot, next, TODAY);
    expect(available.usual).toBe(false);
    expect(available.previous).toBe(false);
  });

  it("keeps finished references", () => {
    const available = periodCompareAvailability(snapshot, periodOf("month", "2027-01-15"), TODAY);
    expect(available.previous).toBe(false);
    const now = periodCompareAvailability(
      s([spend("a", "2026-10-10", 800), spend("b", "2026-11-10", 800)]),
      periodOf("month", TODAY),
      TODAY,
    );
    expect(now.previous).toBe(true);
    expect(now.usual).toBe(true);
  });
});

describe("comparePeriod repeats", () => {
  const snapshot = s([
    spend("o1", "2026-11-03", 1000),
    spend("n1", "2026-12-05", 700),
    spend("old", "2026-06-05", 900),
  ]);
  const watched = () => {
    let reads = 0;
    const counted = Object.defineProperty({ ...snapshot }, "transactions", {
      get: () => {
        reads += 1;
        return snapshot.transactions;
      },
    });
    return { counted, reads: () => reads };
  };

  it("works out one comparison once per snapshot, period and reference", () => {
    const { counted, reads } = watched();
    const month = periodOf("month", TODAY);
    const first = comparePeriod(counted, month, TODAY, "usual");
    const work = reads();
    expect(work).toBeGreaterThan(0);
    expect(comparePeriod(counted, periodOf("month", TODAY), TODAY, "usual")).toBe(first);
    expect(reads()).toBe(work);
    expect(comparePeriod(counted, month, TODAY, "previous")).not.toBe(first);
    expect(comparePeriod(counted, month, "2026-12-10", "usual")).not.toBe(first);
  });

  it("reuses the flexible view of one snapshot so its caches carry over", () => {
    expect(includedFlexible(snapshot)).toBe(includedFlexible(snapshot));
    expect(includedFlexible(s([]))).not.toBe(includedFlexible(snapshot));
  });
});
