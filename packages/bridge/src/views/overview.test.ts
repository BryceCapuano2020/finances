import {
  DEMO_TODAY,
  demoSnapshot,
  formatDollars,
  includedFlexible,
  overviewStrip,
  periodOf,
  periodSpentCents,
} from "@finances/core";
import { describe, expect, test } from "vitest";
import * as session from "../session.ts";

const snapshot = demoSnapshot();
const ask = (params: object) => {
  session.open(JSON.stringify(snapshot), DEMO_TODAY);
  return JSON.parse(session.view("overview", JSON.stringify(params)));
};
const overview = (kind: "week" | "month") => ask({ period: periodOf(kind, DEMO_TODAY) });

describe("overview", () => {
  test("shows the month as web does, in text", () => {
    const period = periodOf("month", DEMO_TODAY);
    const strip = overviewStrip(snapshot, period, DEMO_TODAY);
    const view = overview("month");
    const spent = periodSpentCents(includedFlexible(snapshot), period, DEMO_TODAY);
    expect(view.spent).toBe(formatDollars(spent));
    expect(view.flexible).toEqual({
      ofLabel: strip.flexible?.ofLabel,
      leftLabel: strip.flexible?.leftLabel,
      daysLabel: strip.flexible?.daysLabel,
      usedFraction: strip.flexible?.usedFraction,
      over: strip.flexible?.over,
    });
    expect(view.bills?.nextLabel).toBe(strip.bills?.nextLabel);
  });

  test("shows only spent outside a month", () => {
    expect(overview("week")).toMatchObject({ flexible: null, bills: null });
  });

  test("refuses a period with no start", () => {
    expect(ask({ period: {} })).toHaveProperty("error");
  });
});
