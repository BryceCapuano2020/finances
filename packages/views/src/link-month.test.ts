import { addMonths, DEMO_TODAY, demoSnapshot, monthOf } from "@finances/core";
import { describe, expect, it } from "vitest";
import { cashFlow } from "./cash-flow.ts";
import { categoryPage } from "./category-page.ts";
import { overview } from "./overview/index.ts";

const context = { snapshot: demoSnapshot(), today: DEMO_TODAY };
const current = monthOf(DEMO_TODAY);
const last = addMonths(current, -1);
const monthFrom = (view: object) => (view as { linkMonth: string | null }).linkMonth;

describe("the month a period hands to the pages it opens", () => {
  it.each([overview, cashFlow])("is the past month shown", (view) => {
    expect(monthFrom(view(context, { p: `month:${last}-01` }))).toBe(last);
  });

  it.each([overview, cashFlow])("is nothing for the current month", (view) => {
    expect(monthFrom(view(context, { p: `month:${current}-01` }))).toBeNull();
  });
});

describe("a category page asked for a month before the last year", () => {
  it("ends its bars on that month", () => {
    const asked = addMonths(current, -20);
    const id = context.snapshot.categories.find((c) => c.kind === "expense")?.id;
    const page = categoryPage(context, { id, month: asked, historyFrom: "2020-01-01" }) as {
      month: string;
      chart: { bars: { key: string }[] };
    };
    expect(page.month).toBe(asked);
    expect(page.chart.bars.at(-1)?.key).toBe(asked);
  });
});
