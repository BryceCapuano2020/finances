import { describe, expect, it } from "vitest";
import { sourceLabel } from "./labels.ts";

describe("sourceLabel", () => {
  it("shows human names", () => {
    expect(sourceLabel("monarch")).toBe("Imported");
    expect(sourceLabel("plaid")).toBe("Plaid");
    expect(sourceLabel("snaptrade")).toBe("SnapTrade");
    expect(sourceLabel("manual")).toBe("Manual");
  });
});
