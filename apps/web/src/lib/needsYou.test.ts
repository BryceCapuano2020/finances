import type { RecurringStream } from "@finances/core";
import { describe, expect, it } from "vitest";
import { bannerLinks, needsYou } from "./needsYou.ts";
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
    expect(items[0]?.label).toBe("1 to review");
    expect(items[1]?.label).toBe("Reconnect Example Bank");
    expect(items[1]?.dot).toBe(true);
    expect(items[3]?.label).toBe("2 bills due $2,055");
    expect(items[0]?.href).toBe("#/review");
    expect(items[1]?.href).toBe("#/settings/connections");
  });
  it("counts insights, pointing at the review inbox", () => {
    const items = needsYou({
      unreviewed: 7,
      brokenBanks: [],
      dueSoon: [],
      insights: 2,
    });
    expect(bannerLinks(items).map((l) => l.label)).toEqual(["7 to review", "2 insights"]);
    expect(items.map((i) => i.href)).toEqual(["#/review", "#/review"]);
  });
  it("pluralizes", () => {
    expect(
      needsYou({ unreviewed: 14, brokenBanks: [], dueSoon: [bill(100)] }).map((i) => i.label),
    ).toEqual(["14 to review", "1 bill due $1"]);
  });
  it("gives counts and short labels for the banner", () => {
    const items = needsYou({
      unreviewed: 93,
      brokenBanks: ["Example Bank"],
      dueSoon: [bill(200000), bill(-5500)],
    });
    expect(items.map((i) => i.count)).toEqual([93, 1, 2]);
    expect(items.map((i) => i.short)).toEqual(["93 to review", "1 reconnect", "2 bills due"]);
    expect(items.map((i) => i.broken ?? false)).toEqual([false, true, false]);
  });
  it("merges broken connections into one banner label", () => {
    const items = needsYou({
      unreviewed: 2,
      brokenBanks: ["A", "B"],
      dueSoon: [bill(100)],
    });
    expect(bannerLinks(items).map((l) => l.label)).toEqual([
      "2 to review",
      "2 reconnect",
      "1 bill due",
    ]);
    expect(bannerLinks(items).find((l) => l.broken)?.href).toBe("#/settings/connections");
  });
  it("gives dropdown rows that do not repeat the count", () => {
    const items = needsYou({
      unreviewed: 19,
      brokenBanks: ["Example Bank"],
      dueSoon: [bill(200000)],
    });
    expect(items.map((i) => i.row)).toEqual([
      "To review",
      "Reconnect Example Bank",
      "Bill due $2,000",
    ]);
  });
});
