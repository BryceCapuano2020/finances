import { describe, expect, it } from "vitest";
import { planChange } from "./plan-change.ts";

describe("planChange", () => {
  it("is none when the entered plan equals the current one", () => {
    expect(planChange(25_000, 25_000)).toBe("none");
    expect(planChange(0, 0)).toBe("none");
  });
  it("is cleared when a plan is set to zero", () => {
    expect(planChange(25_000, 0)).toBe("cleared");
  });
  it("is saved for any other new amount", () => {
    expect(planChange(25_000, 25_001)).toBe("saved");
    expect(planChange(0, 1_000)).toBe("saved");
  });
});
