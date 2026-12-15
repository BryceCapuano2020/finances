import { describe, expect, it } from "vitest";
import { DEMO_TODAY, demoSnapshot } from "../fixtures.ts";
import { categoryTrend } from "./categoryTrend.ts";

describe("categoryTrend", () => {
  it("returns twelve monthly totals ending in the given month", () => {
    const snapshot = demoSnapshot();
    const spent = snapshot.transactions.find((t) => t.categoryId && t.amountCents < 0);
    const trend = categoryTrend(snapshot, spent?.categoryId ?? "", DEMO_TODAY.slice(0, 7));
    expect(trend).toHaveLength(12);
    expect(Math.max(...trend)).toBeGreaterThan(0);
  });
  it("is flat zero for a category with no spending", () => {
    const trend = categoryTrend(demoSnapshot(), "no-such-category", "2031-01");
    expect(trend.every((v) => v === 0)).toBe(true);
  });
});
