import { describe, expect, it } from "vitest";
import { onlyTextNarrowed } from "./searchRefine.ts";

describe("onlyTextNarrowed", () => {
  it("is true when only more text is added", () => {
    expect(onlyTextNarrowed("text=a&min=5", "min=5&text=ab")).toBe(true);
    expect(onlyTextNarrowed("", "text=a")).toBe(true);
  });
  it("is false when text is removed, replaced or unchanged", () => {
    expect(onlyTextNarrowed("text=ab", "text=a")).toBe(false);
    expect(onlyTextNarrowed("text=ab", "text=cd")).toBe(false);
    expect(onlyTextNarrowed("text=a", "text=a")).toBe(false);
  });
  it("is false when another filter changed", () => {
    expect(onlyTextNarrowed("text=a", "text=ab&min=5")).toBe(false);
    expect(onlyTextNarrowed("", "min=5")).toBe(false);
  });
});
