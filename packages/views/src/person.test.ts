import { demoSnapshot } from "@finances/core";
import { describe, expect, test } from "vitest";
import { personPage } from "./person.ts";

const snapshot = demoSnapshot();
const context = { snapshot, today: snapshot.asOf };
const page = (params: object) =>
  personPage(context, params as Record<string, unknown>) as {
    missing: string | null;
    figure: { label: string; value: string; tone: string | null };
    totals: { label: string; value: string }[];
    direction: string;
    chart: { average: { value: string } | null; bars: { value: string }[] };
    visits: { opens: string }[];
  };

describe("person page", () => {
  test("money in one direction shows once, as the headline", () => {
    const view = page({ id: "Dana Brooks" });
    expect(view.figure).toMatchObject({ label: "In 12 months", value: "+$60", tone: "in" });
    expect(view.totals).toEqual([]);
    expect(view.chart.average).toBeNull();
    expect(view.chart.bars.at(-1)?.value).toBe("+$60");
    expect(view.visits.map((r) => r.opens)).toEqual(["t-dana", "t-dana-2"]);
  });

  test("money both ways shows net, in, out and an average", () => {
    const view = page({ id: "Morgan Reyes" });
    expect(view.figure.label).toBe("Net 12 months");
    expect(view.totals.map((t) => t.label)).toEqual(["In 12 months", "Out 12 months"]);
    expect(view.chart.average?.value).toMatch(/\$/);
  });

  test("a name with no rows", () => {
    expect(page({ id: "Nobody Here" }).missing).toBe("Person not found");
  });
});
