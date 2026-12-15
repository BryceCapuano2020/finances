import { describe, expect, it } from "vitest";
import { DEMO_TODAY, demoSnapshot } from "../fixtures.ts";
import { brandSnapshot } from "./merchant.ts";
import { merchantId, merchantTrend } from "./merchantTrend.ts";

describe("merchantTrend", () => {
  it("returns twelve months and their average", () => {
    const { transactions } = brandSnapshot(demoSnapshot());
    const spent = transactions.find((t) => t.amountCents < 0);
    const trend = merchantTrend(transactions, spent ? merchantId(spent) : "", DEMO_TODAY);
    expect(trend.values).toHaveLength(12);
    expect(Math.max(...trend.values)).toBeGreaterThan(0);
    expect(trend.avgMonthCents).toBe(Math.round(trend.values.reduce((a, b) => a + b, 0) / 12));
  });
  it("is flat zero for an unknown merchant", () => {
    const { transactions } = brandSnapshot(demoSnapshot());
    expect(merchantTrend(transactions, "Nowhere", DEMO_TODAY).avgMonthCents).toBe(0);
  });
});
