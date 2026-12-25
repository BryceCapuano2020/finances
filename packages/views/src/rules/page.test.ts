import { demoSnapshot } from "@finances/core";
import { describe, expect, test } from "vitest";
import { ruleList } from "./list.ts";
import { rulePage } from "./page.ts";

const snapshot = demoSnapshot();
const context = { snapshot, today: snapshot.asOf };

describe("rule page", () => {
  test("shows the matches the Rules list shows, with a row for each", () => {
    const listed = ruleList(context) as { rows: { id: string; matches: string }[] };
    const [first] = listed.rows;
    const page = rulePage(context, { id: first?.id }) as {
      figure: { value: string };
      visits: unknown[];
      chart: { bars: unknown[] };
    };
    expect(page.figure.value).toBe(first?.matches);
    expect(page.visits).toHaveLength(Math.min(Number(first?.matches), 10));
    const whole = rulePage(context, { id: first?.id, all: true }) as { visits: unknown[] };
    expect(whole.visits).toHaveLength(Number(first?.matches));
    expect(page.chart.bars).toHaveLength(12);
  });

  test("the figure says since when it counts", () => {
    const [first] = (ruleList(context) as { rows: { id: string }[] }).rows;
    const page = rulePage(context, { id: first?.id }) as { figure: { label: string } };
    expect(page.figure.label).toMatch(/^Matches since [A-Z][a-z]{2} \d{4}$/);
  });

  test("the title says a one condition rule once, with a capital", () => {
    const rule = {
      id: "one",
      criteria: { merchant: { op: "contains" as const, value: "Coffee" } },
      actions: {},
    };
    const made = { ...context, snapshot: { ...snapshot, rules: [rule] } };
    expect(rulePage(made, { id: "one" })).toMatchObject({ title: "Contains Coffee", when: null });
  });

  test("a rule that is gone", () => {
    expect(rulePage(context, { id: "gone" })).toMatchObject({ missing: "Rule not found" });
  });

  type Page = {
    since?: string;
    figure: { label: string; value: string };
    icon: string | null;
    empty: string | null;
    chart: {
      average: { label: string } | null;
      averageAt: number | null;
      bars: unknown[];
      rhythm: boolean;
    } | null;
    more: boolean;
    visits: unknown[];
  };
  const stall = (dates: string[], older?: object) => {
    const [template] = snapshot.transactions;
    const rule = {
      id: "stall",
      criteria: { merchant: { op: "eq" as const, value: "Sample Stall" } },
      actions: { setCategoryId: "coffee" },
    };
    const transactions = dates.map((date, i) => ({
      ...template,
      id: `s${i}`,
      date,
      merchant: "Sample Stall",
      categoryFromUser: false,
      pending: false,
    }));
    const made = { ...snapshot, rules: [rule], transactions, older } as typeof snapshot;
    return rulePage({ ...context, snapshot: made }, { id: "stall" }) as Page;
  };

  test("the category gives the icon and the chart names its average", () => {
    const page = stall(["2026-10-01"]);
    expect(page.icon).toBe("coffee");
    expect(page.chart?.average?.label).toBe("Average month");
    expect(page.chart?.rhythm).toBe(false);
  });

  test("no complete month shows no average", () => {
    expect(stall(["2026-12-01"]).chart).toMatchObject({ average: null, averageAt: null });
  });

  test("no matches shows None and no chart", () => {
    const page = stall([]);
    expect(page).toMatchObject({ empty: "None", chart: null, more: false });
    expect(page.figure).toMatchObject({ label: "Matches", value: "0" });
  });

  test("shows ten rows until all are asked for", () => {
    const page = stall(Array.from({ length: 12 }, (_, i) => `2026-11-${10 + i}`));
    expect(page).toMatchObject({ more: true });
    expect(page.visits).toHaveLength(10);
  });
});
