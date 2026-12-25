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
    row("2030-09-02", "Corner", -500),
    row("2030-11-02", "Corner", -700),
    row("2030-11-03", "Corner", -600),
    row("2030-11-05", "Corner", 200),
    row("2030-12-03", "Corner", -999),
    row("2030-10-05", "Depot", -900),
    row("2030-11-05", "Depot", -900),
    row("2030-09-05", "Garage", -900, "other"),
  ],
} as unknown as Snapshot;

describe("merchantTrends", () => {
  const trends = merchantTrends(snapshot, "food", "2030-12");

  it("nets each month of the category and ends at the last full month", () => {
    expect(trends.get("Corner")).toHaveLength(11);
    expect(trends.get("Corner")?.slice(-3)).toEqual([500, 0, 1_100]);
  });

  it("leaves months before the first row empty", () => {
    expect(trends.get("Corner")?.slice(0, 8)).toEqual(Array(8).fill(null));
  });

  it("draws nothing for other categories or under three full months", () => {
    expect([...trends.keys()]).toEqual(["Corner"]);
  });

  it("counts purchases older than the line when judging how new a merchant is", () => {
    const rows = [row("2029-06-05", "Kiosk", -100), row("2030-11-05", "Kiosk", -200)];
    const seasoned = merchantTrends(
      { ...snapshot, transactions: rows } as unknown as Snapshot,
      "food",
      "2030-12",
    );
    expect(seasoned.get("Kiosk")?.at(-1)).toBe(200);
  });

  it("keeps a past month, which is full", () => {
    const past = merchantTrends(snapshot, "food", "2030-11").get("Corner");
    expect(past).toHaveLength(12);
    expect(past?.at(-1)).toBe(1_100);
  });
});
