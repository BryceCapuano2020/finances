import type { Snapshot } from "@finances/core";
import { demoSnapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { overview } from "./overview/index.ts";
import { review } from "./review/index.ts";

const TODAY = "2026-12-10";
const base = demoSnapshot();
const category = (id: string, variability: "flexible" | "fixed") => ({
  id,
  name: id,
  group: "Living",
  kind: "expense" as const,
  variability,
  rollover: false,
  emoji: "",
  disabled: false,
});
const spend = (categoryId: string, date: string, cents: number) => ({
  id: `${categoryId}-${date}`,
  accountId: base.accounts[0]?.id ?? "",
  date,
  amountCents: -cents,
  merchant: categoryId,
  rawDescription: categoryId,
  categoryId,
  notes: "",
  pending: false,
  reviewed: true,
});
const month = (day: string) => [
  spend("a", day, 1_030),
  spend("b", day, 1_030),
  spend("c", day, 1_090),
  spend("d", day, 1_090),
];
const uneven: Snapshot = {
  ...base,
  categories: [
    category("a", "flexible"),
    category("b", "flexible"),
    category("c", "fixed"),
    category("d", "fixed"),
  ],
  transactions: month("2026-12-03"),
  budget: [],
  schedule: [],
  recurring: [],
};

const shown = (snapshot: Snapshot, p: string) =>
  overview({ snapshot, today: TODAY }, { p }) as {
    headline: { value: string };
    chart: { current: number[] };
  };

describe("one flexible figure", () => {
  it("heads the month, and ends its chart, with the Budget figure", () => {
    const view = shown(uneven, "month:2026-12-01");
    expect(view.headline.value).toBe("$20");
    expect(view.chart.current.at(-1)).toBe(2_000);
  });

  it("does the same for a past month", () => {
    const past = { ...uneven, transactions: month("2026-11-03") };
    expect(shown(past, "month:2026-11-01").headline.value).toBe("$20");
  });

  it("heads the year like the year's own total", () => {
    expect(shown(uneven, "year:2026-01-01").headline.value).toBe("$20");
  });

  it("is what Review shows when the queue is empty", () => {
    const view = review({ snapshot: uneven, today: TODAY }) as { done: { spent: string } };
    expect(view.done.spent).toBe("$20");
  });
});
