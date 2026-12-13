import { addDays } from "@finances/core";
import { describe, expect, it } from "vitest";
import { DEMO_TODAY, demoInvestments } from "./fixtures.ts";

const range = (days: number) => demoInvestments(addDays(DEMO_TODAY, -days), DEMO_TODAY);

describe("demoInvestments benchmark", () => {
  it.each([365, 1095])("opens at the portfolio value over %i days", (days) => {
    const { series, benchmark } = range(days);
    expect(benchmark?.series[0]?.valueCents).toBe(series[0]?.valueCents);
    expect(benchmark?.series).toHaveLength(series.length);
  });

  it("ends at a different value for a different start", () => {
    const short = range(365).benchmark?.series.at(-1)?.valueCents;
    const long = range(1095).benchmark?.series.at(-1)?.valueCents;
    expect(short).not.toBe(long);
  });
});
