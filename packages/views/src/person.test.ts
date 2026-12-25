import { demoSnapshot } from "@finances/core";
import { describe, expect, test } from "vitest";
import { personPage } from "./person.ts";

const snapshot = demoSnapshot();
const context = { snapshot, today: snapshot.asOf };
const page = (params: object) =>
  personPage(context, params as Record<string, unknown>) as {
    missing: string | null;
    figure: { value: string; tone: string | null };
    totals: { label: string; value: string }[];
    direction: string;
    chart: { bars: { value: string }[] };
    visits: { opens: string }[];
  };

describe("person page", () => {
  test("what came in and went out, with money in as a plus", () => {
    const view = page({ id: "Dana Brooks" });
    expect(view.figure).toMatchObject({ value: "+$60", tone: "in" });
    expect(view.totals.map((t) => [t.label, t.value])).toEqual([
      ["In 12 months", "+$60"],
      ["Out 12 months", "$0"],
    ]);
    expect(view.direction).toBe("in");
    expect(view.chart.bars.at(-1)?.value).toBe("+$60");
    expect(view.visits.map((r) => r.opens)).toEqual(["t-dana", "t-dana-2"]);
  });

  test("the other direction on request", () => {
    expect(page({ id: "dana brooks", direction: "out" }).chart.bars.at(-1)?.value).toBe("$0");
  });

  test("a name with no rows", () => {
    expect(page({ id: "Nobody Here" }).missing).toBe("Person not found");
  });
});
