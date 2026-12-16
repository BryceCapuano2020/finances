import { merchantAverageCents } from "@finances/core";
import { describe, expect, it } from "vitest";
import { DEMO_TODAY, demoSnapshot } from "../fixtures.ts";
import { brandSnapshot, coreTransactions } from "./merchant.ts";
import { categoryTrend, hasHistory, merchantId, merchantTrend } from "./trend.ts";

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

describe("merchantTrend", () => {
  it("returns twelve months and their average", () => {
    const { transactions } = brandSnapshot(demoSnapshot());
    const spent = transactions.find((t) => t.amountCents < 0);
    const trend = merchantTrend(transactions, spent ? merchantId(spent) : "", DEMO_TODAY);
    expect(trend.values).toHaveLength(12);
    expect(Math.max(...trend.values)).toBeGreaterThan(0);
  });
  it("reads the same average as the merchant page for every demo merchant", () => {
    const { transactions } = brandSnapshot(demoSnapshot());
    const ids = new Set(transactions.map(merchantId));
    expect(ids.size).toBeGreaterThan(20);
    for (const id of ids) {
      const core = merchantAverageCents(coreTransactions(transactions), id, DEMO_TODAY);
      expect(merchantTrend(transactions, id, DEMO_TODAY).avgMonthCents, id).toBe(core || undefined);
    }
  });
  it("is flat zero for an unknown merchant", () => {
    const { transactions } = brandSnapshot(demoSnapshot());
    expect(merchantTrend(transactions, "Nowhere", DEMO_TODAY).avgMonthCents).toBeUndefined();
  });
});

describe("hasHistory", () => {
  it("is false for all-zero series and true when any month has spending", () => {
    expect(hasHistory([0, 0, 0])).toBe(false);
    expect(hasHistory([])).toBe(false);
    expect(hasHistory([0, 1200, 0])).toBe(true);
  });
});
