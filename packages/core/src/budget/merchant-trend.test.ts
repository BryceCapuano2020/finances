import { describe, expect, it } from "vitest";
import type { Snapshot } from "../domain.ts";
import { merchantTrends } from "./merchant-trend.ts";

const row = (date: string, merchant: string, amountCents: number, categoryId = "food") => ({
  id: `${date} ${merchant} ${amountCents}`,
  accountId: "a",
  date,
  merchant,
  amountCents,
  categoryId,
  pending: false,
});
const snapshot = {
  asOf: "2030-12-15",
  accounts: [{ id: "a", name: "Checking", type: "checking" }],
  categories: [{ id: "food", name: "Food", group: "Food", kind: "expense" }],
  budget: [],
  rules: [],
  recurring: [],
  holdings: [],
  transactions: [
    row("2030-10-02", "Corner", -500),
    row("2030-12-02", "Corner", -700),
    row("2030-12-02", "Corner", -700),
    row("2030-12-05", "Corner", 200),
    row("2030-12-05", "Depot", -900, "other"),
  ],
} as unknown as Snapshot;

describe("merchantTrends", () => {
  const trends = merchantTrends(snapshot, "food", "2030-12");

  it("nets each month of the category, oldest first", () => {
    expect(trends.get("corner")?.slice(-3)).toEqual([500, 0, 1_200]);
  });

  it("leaves months before the first row empty and other categories out", () => {
    expect(trends.get("corner")?.slice(0, 9)).toEqual(Array(9).fill(null));
    expect([...trends.keys()]).toEqual(["corner"]);
  });
});
