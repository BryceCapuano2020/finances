import { describe, expect, it } from "vitest";
import { addDays } from "../dates.ts";
import { demoSnapshot } from "../demo/snapshot.ts";
import { DEMO_TODAY } from "../demo/today.ts";
import { category, tx, withSnapshot } from "../insights/testkit.ts";
import { formatDollars } from "../money.ts";
import { comparePeriod } from "../period/compare.ts";
import { periodOf } from "../period/period.ts";
import { flexibleAverage } from "./averages.ts";
import { includedFlexible } from "./flexible.ts";
import { yearView } from "./year.ts";

const NAMES = ["a", "b", "c", "d", "e", "f", "g"];
const categories = NAMES.map((id) => category({ id, variability: "flexible" }));
const spend = (categoryId: string, date: string, cents: number) =>
  tx({ id: `${categoryId}-${date}-${cents}`, date, amountCents: -cents, categoryId });
const ledger = (rows: [string, string, number][]) =>
  withSnapshot({ categories, transactions: rows.map(([c, d, cents]) => spend(c, d, cents)) });

const TODAY = "2026-12-10";
const NOW = "2026-06-05";
const BEFORE = "2025-01-05";

const changesOf = (rows: [string, string, number][], today = TODAY, historyFrom?: string) =>
  yearView(ledger(rows), Number(today.slice(0, 4)), today, historyFrom).changes;

describe("yearView changes", () => {
  it.each([
    { now: 60_000, before: 45_000, delta: 15_000, arrow: "up", chip: "$150" },
    { now: 30_000, before: 42_000, delta: -12_000, arrow: "down", chip: "$120" },
  ])("shows $now against $before as $arrow $chip", ({ now, before, delta, arrow, chip }) => {
    const [row] = changesOf([
      ["a", NOW, now],
      ["a", BEFORE, before],
    ]);
    expect(row).toEqual({
      name: "a",
      cents: now,
      deltaCents: delta,
      arrow,
      chipCents: Math.abs(delta),
    });
    expect(formatDollars(row?.chipCents ?? 0)).toBe(chip);
  });

  it.each([
    { now: -50_000, before: -90_000, arrow: "down" },
    { now: -90_000, before: -50_000, arrow: "up" },
    { now: -50_000, before: 0, arrow: "up" },
    { now: -50_000, before: 20_000, arrow: "up" },
    { now: 20_000, before: -50_000, arrow: "up" },
    { now: -49, before: 20_000, arrow: "down" },
  ])("points $arrow for $now net spent against $before", ({ now, before, arrow }) => {
    const { changes } = yearView(
      ledger([
        ["a", NOW, now],
        ["a", BEFORE, before],
        ["b", BEFORE, 100],
      ]),
      2026,
      TODAY,
      undefined,
      undefined,
      { whole: true },
    );
    expect(changes.find((c) => c.name === "a")?.arrow).toBe(arrow);
  });

  it.each([20, -49])("drops a change of %i cents that rounds to $0", (delta) => {
    expect(
      changesOf([
        ["a", NOW, 30_000 + delta],
        ["a", BEFORE, 30_000],
      ]),
    ).toEqual([]);
  });

  it("keeps the top 5 of 7 categories by size of change", () => {
    const now: [string, number][] = [
      ["a", 100_000],
      ["b", 90_000],
      ["c", 80_000],
      ["d", 70_000],
      ["e", 60_000],
      ["f", 2_000],
      ["g", 1_000],
    ];
    const before: [string, number][] = [
      ["a", 95_000],
      ["b", 100_000],
      ["c", 50_000],
      ["d", 69_000],
      ["e", 40_000],
      ["f", 1_000],
    ];
    const rows = changesOf([
      ...now.map(([c, cents]): [string, string, number] => [c, NOW, cents]),
      ...before.map(([c, cents]): [string, string, number] => [c, BEFORE, cents]),
    ]);
    expect(rows.map((r) => [r.name, r.deltaCents])).toEqual([
      ["c", 30_000],
      ["e", 20_000],
      ["b", -10_000],
      ["a", 5_000],
      ["d", 1_000],
    ]);
  });

  it("counts a category new this year as a full change", () => {
    expect(
      changesOf([
        ["a", NOW, 5_000],
        ["b", BEFORE, 5_000],
      ]).map((r) => [r.name, r.deltaCents]),
    ).toEqual([["a", 5_000]]);
  });

  it("compares Jan 1 to today against the same span last year", () => {
    expect(
      changesOf([
        ["a", NOW, 10_000],
        ["a", BEFORE, 4_000],
        ["a", "2025-12-11", 9_000],
      ])[0]?.deltaCents,
    ).toBe(6_000);
  });

  it("ends a prior span on 02-28 when today is 02-29", () => {
    const rows = changesOf(
      [
        ["a", "2028-02-29", 20_000],
        ["a", "2027-01-02", 10_000],
        ["a", "2027-02-28", 5_000],
        ["a", "2027-03-01", 7_000],
      ],
      "2028-02-29",
    );
    expect(rows[0]?.deltaCents).toBe(5_000);
  });

  it("is empty when data starts partway through the prior year", () => {
    expect(
      changesOf([
        ["a", NOW, 10_000],
        ["a", "2025-06-10", 4_000],
      ]),
    ).toEqual([]);
  });

  it("is empty when the loaded window starts after the prior year's January", () => {
    const rows: [string, string, number][] = [
      ["a", NOW, 10_000],
      ["a", BEFORE, 4_000],
    ];
    expect(changesOf(rows, TODAY, "2025-01-15")).toHaveLength(1);
    expect(changesOf(rows, TODAY, "2025-06-01")).toEqual([]);
  });

  it("is empty when last year has no spending", () => {
    expect(
      changesOf([
        ["a", NOW, 10_000],
        ["a", "2028-12-30", 4_000],
      ]),
    ).toEqual([]);
  });
});

describe("yearView months", () => {
  const snapshot = demoSnapshot();

  it("lists twelve months that add up to Flexible spent", () => {
    const view = yearView(snapshot, 2026, DEMO_TODAY);
    expect(view.months.map((m) => m.month)).toEqual(
      Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`),
    );
    expect(view.totalCents).toBe(view.months.reduce((sum, m) => sum + m.cents, 0));
  });

  it("shows whole-dollar month rows that add up to the once-rounded total", () => {
    const view = yearView(snapshot, 2026, DEMO_TODAY, undefined, undefined, { whole: true });
    const exact = yearView(snapshot, 2026, DEMO_TODAY);
    expect(view.months.every((m) => m.cents % 100 === 0)).toBe(true);
    expect(view.months.reduce((sum, m) => sum + m.cents, 0)).toBe(
      Math.round(exact.totalCents / 100) * 100,
    );
  });

  it("shows the demo year as $11,923 and $1,053", () => {
    const view = yearView(snapshot, 2026, DEMO_TODAY, addDays(DEMO_TODAY, -365), "2026-12");
    expect(formatDollars(view.totalCents)).toBe("$11,923");
    expect(formatDollars(view.avgCents)).toBe("$1,053");
  });

  it("averages this month and agrees with the hero chart", () => {
    const cmp = comparePeriod(
      includedFlexible(snapshot),
      periodOf("month", "2026-12-01"),
      DEMO_TODAY,
      "usual",
    );
    expect(yearView(snapshot, 2026, DEMO_TODAY).avgCents).toBe(cmp.referenceTotalCents);
  });

  it("averages the selected month when one is given", () => {
    expect(yearView(snapshot, 2026, DEMO_TODAY, undefined, "2026-09").avgCents).toBe(
      flexibleAverage(snapshot, "2026-09", DEMO_TODAY).monthCents,
    );
  });

  it("averages December for a past year", () => {
    expect(yearView(snapshot, 2025, DEMO_TODAY, undefined, "2026-09").avgCents).toBe(
      flexibleAverage(snapshot, "2025-12", DEMO_TODAY).monthCents,
    );
  });

  it("counts months that have not started as empty", () => {
    const view = yearView(snapshot, 2026, "2026-03-05");
    expect(view.months.slice(3).every((m) => m.cents === 0)).toBe(true);
  });

  it("is all zero with no changes for an empty year", () => {
    const view = yearView(snapshot, 2027, DEMO_TODAY);
    expect(view.months.every((m) => m.cents === 0)).toBe(true);
    expect(view.totalCents).toBe(0);
    expect(view.changes).toEqual([]);
  });

  it("is all zero with no changes for an empty ledger", () => {
    const view = yearView(ledger([]), 2026, TODAY);
    expect(view.totalCents).toBe(0);
    expect(view.avgCents).toBe(0);
    expect(view.changes).toEqual([]);
  });
});
