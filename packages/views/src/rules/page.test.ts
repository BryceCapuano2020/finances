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
    expect(page.visits).toHaveLength(Number(first?.matches));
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
});
