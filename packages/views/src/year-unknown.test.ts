import type { Snapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { categoryPage } from "./category-page.ts";
import { overview } from "./overview/index.ts";

const TODAY = "2030-12-20";

const row = (date: string, cents: number) => ({
  id: date,
  accountId: "a1",
  date,
  amountCents: -cents,
  merchant: "Food shop",
  rawMerchant: "Food shop",
  categoryId: "food",
  pending: false,
  notes: null,
});

const snapshot = {
  asOf: TODAY,
  accounts: [],
  categories: [
    { id: "food", name: "Food", group: "Living", kind: "expense", variability: "flexible" },
  ],
  transactions: [row("2030-03-02", 4_000), row("2030-04-05", 6_000), row("2030-05-05", 8_000)],
  budget: [],
  recurring: [],
  rules: [],
  holdings: [],
  schedule: [],
} as unknown as Snapshot;

const year = (p: string) =>
  (overview({ snapshot, today: TODAY }, { p, historyFrom: "2030-03-01" }) as any).year;

const labels = (shown: any) => shown.figures.map((f: any) => f.label);

describe("the year card where an amount cannot be told", () => {
  it("leaves the average out in the first month with data", () => {
    const shown = year("month:2030-03-01");
    expect(labels(shown)).toEqual(["Flexible spent"]);
    expect(shown.avgCents).toBe(0);
    expect(shown.bars.some((b: any) => b.over)).toBe(false);
  });

  it("shows the average once a month lies before", () => {
    const shown = year("month:2030-04-01");
    expect(shown.figures).toContainEqual({ label: "Avg month", value: "$40" });
    expect(shown.bars[3].over).toBe(true);
  });

  it("gives no amount for a month before the first one", () => {
    const bars = year("month:2030-04-01").bars;
    expect(bars[0].label).toBe("Jan 2030");
    expect(bars[2].label).toBe("Mar 2030 $40");
  });
});

describe("the category page where an average cannot be told", () => {
  const page = (month: string) =>
    categoryPage({ snapshot, today: TODAY }, { id: "food", month }) as any;

  it("shows no amount and no line in the first month with data", () => {
    const shown = page("2030-03");
    expect(shown.average.value).toBe("-");
    expect(shown.chart.average.value).toBe("-");
    expect(shown.chart.bars.some((b: any) => b.over)).toBe(false);
  });

  it("shows the average once a month lies before", () => {
    expect(page("2030-04").average.value).toBe("$40");
  });
});
