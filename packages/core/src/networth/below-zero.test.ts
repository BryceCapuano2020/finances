import { describe, expect, it } from "vitest";
import { wealthAxis } from "./timeline.ts";

describe("a net worth below zero", () => {
  it("labels the axis below zero with a minus", () => {
    const labels = wealthAxis(-80_000_00, 5_000_00).ticks.map((t) => t.label);
    expect(labels[0]).toMatch(/^-\$/);
    expect(labels).toContain("$0");
  });
});
