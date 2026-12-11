import { formatPercent } from "@finances/core";
import { describe, expect, it } from "vitest";
import { signed } from "./format.ts";

describe("signed", () => {
  it("adds a plus only to positive values", () => {
    expect(signed(1250)).toBe("+$13");
    expect(signed(-1250)).toBe("-$13");
    expect(signed(0)).toBe("$0");
  });
  it("takes any formatter", () => {
    expect(signed(0.0123, formatPercent)).toBe("+1.2%");
    expect(signed(-0.02, formatPercent)).toBe("-2.0%");
  });
});
