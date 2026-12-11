import { describe, expect, it } from "vitest";
import { llmUsage } from "./llm.ts";

describe("llmUsage", () => {
  it("computes the share spent and a tone", () => {
    expect(
      llmUsage({ month: "2030-12", capCents: 2500, spentCents: 500, remainingCents: 2000 }),
    ).toEqual({ pct: 0.2, tone: "good" });
    expect(
      llmUsage({ month: "2030-12", capCents: 2500, spentCents: 2100, remainingCents: 400 }).tone,
    ).toBe("warn");
    expect(
      llmUsage({ month: "2030-12", capCents: 2500, spentCents: 2500, remainingCents: 0 }).pct,
    ).toBe(1);
  });
  it("handles a zero cap", () => {
    expect(llmUsage({ month: "2030-12", capCents: 0, spentCents: 0, remainingCents: 0 }).pct).toBe(
      0,
    );
  });
});
