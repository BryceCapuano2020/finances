import { formatPercent } from "@finances/core";
import { describe, expect, it } from "vitest";
import { signed } from "./format.ts";

describe("signed", () => {
  it("uses the core dollar formatter with a real minus", () => {
    expect(signed(1250)).toBe("+$13");
    expect(signed(-1250)).toBe("\u2212$13");
    expect(signed(0)).toBe("$0");
  });
  it("takes any formatter", () => {
    expect(signed(0.0123, formatPercent)).toBe("+1.2%");
    expect(signed(-0.02, formatPercent)).toBe("-2.0%");
  });
});
