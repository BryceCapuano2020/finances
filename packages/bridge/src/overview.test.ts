import {
  DEMO_TODAY,
  demoSnapshot,
  includedFlexible,
  overviewStrip,
  periodOf,
  periodSpentCents,
} from "@finances/core";
import { describe, expect, test } from "vitest";
import { call } from "./call.ts";

const ask = (method: string, input: object) => JSON.parse(call(method, JSON.stringify(input)));
const snapshot = demoSnapshot();
const overview = (kind: "week" | "month") =>
  ask("overview", { snapshot, period: periodOf(kind, DEMO_TODAY), today: DEMO_TODAY });

describe("overview", () => {
  test("shows the month as web does, in text", () => {
    const period = periodOf("month", DEMO_TODAY);
    const strip = overviewStrip(snapshot, period, DEMO_TODAY);
    const view = overview("month");
    const spent = periodSpentCents(includedFlexible(snapshot), period, DEMO_TODAY);
    expect(view.spent).toBe(ask("format", { style: "dollars", cents: spent }).text);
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
    expect(ask("overview", { snapshot, period: {}, today: DEMO_TODAY })).toHaveProperty("error");
  });
});

describe("balance format", () => {
  const balance = (cents: number) => ask("format", { style: "balance", cents }).text;

  test("keeps the minus of a balance below zero", () => {
    expect(balance(-123_456)).toBe("-$1,235");
    expect(balance(123_456)).toBe("$1,235");
    expect(balance(-20)).toBe("$0");
  });
});
