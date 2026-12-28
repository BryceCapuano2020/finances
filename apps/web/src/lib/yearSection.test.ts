import { DEMO_TODAY, demoSnapshot, type YearChange, yearView } from "@finances/core";
import { describe, expect, it } from "vitest";
import { changeRows, yearBars } from "./yearSection.ts";

describe("yearBars", () => {
  it("labels each month with the core value", () => {
    const bars = yearBars(yearView(demoSnapshot(), 2026, DEMO_TODAY).months);
    expect(bars).toHaveLength(12);
    expect(bars[0]).toMatchObject({ key: "2026-01", long: "Jan", short: "J" });
    expect(bars[0]?.label).toMatch(/^Jan 2026 \$[\d,]+$/);
  });
  it("shows a month that has not started as $0", () => {
    const bars = yearBars([{ month: "2031-02", cents: 0 }]);
    expect(bars[0]?.label).toBe("Feb 2031 $0");
  });
});

const change = (over: Partial<YearChange>): YearChange => ({
  name: "Coffee",
  cents: 60_000,
  deltaCents: 15_000,
  arrow: "up",
  chipCents: 15_000,
  ...over,
});

describe("changeRows", () => {
  it("formats the value and the chip", () => {
    expect(changeRows([change({})])).toEqual([
      { name: "Coffee", value: "$600", moneyIn: false, arrow: "up", chip: "$150", said: "Up" },
    ]);
  });
  it("keeps the arrow core picks for a drop", () => {
    const [row] = changeRows([change({ deltaCents: -12_000, arrow: "down", chipCents: 12_000 })]);
    expect(row).toMatchObject({ arrow: "down", chip: "$120" });
  });
  it("shows a year that is net money in with a plus and says the chip is money in", () => {
    const [row] = changeRows([
      change({
        name: "Gifts",
        cents: -50_000,
        deltaCents: 40_000,
        arrow: "down",
        chipCents: 40_000,
      }),
    ]);
    expect(row).toMatchObject({ value: "+$500", moneyIn: true, said: "Money in down" });
  });
  it("lists nothing when core has no changes", () => {
    expect(changeRows([])).toEqual([]);
  });
});
