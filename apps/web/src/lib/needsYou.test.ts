import type { RecurringStream } from "@finances/core";
import { describe, expect, it } from "vitest";
import { needsYou } from "./needsYou.ts";
import type { Upcoming } from "./recurring.ts";

const bill = (amountCents: number): Upcoming => ({
  stream: { id: "r", merchant: "Rent", amountCents } as RecurringStream,
  date: "2030-12-12",
  days: 2,
  income: false,
});

describe("needsYou", () => {
  it("is empty when nothing needs attention", () => {
    expect(needsYou({ unreviewed: 0, brokenBanks: [], dueSoon: [] })).toEqual([]);
  });
  it("lists review, broken connections and bills due", () => {
    const items = needsYou({
      unreviewed: 1,
      brokenBanks: ["Example Bank", "Card Co"],
      dueSoon: [bill(200000), bill(-5500)],
    });
    expect(items.map((i) => i.key)).toEqual([
      "review",
      "bank:Example Bank",
      "bank:Card Co",
      "bills",
    ]);
    expect(items[0]?.label).toBe("1 transaction to review");
    expect(items[1]?.label).toBe("Example Bank needs to reconnect");
    expect(items[3]?.label).toBe("2 bills due in 7 days, $2,055");
    expect(items[0]?.href).toBe("#/transactions");
    expect(items[1]?.href).toBe("#/connections");
  });
  it("pluralizes", () => {
    expect(
      needsYou({ unreviewed: 14, brokenBanks: [], dueSoon: [bill(100)] }).map((i) => i.label),
    ).toEqual(["14 transactions to review", "1 bill due in 7 days, $1"]);
  });
});
