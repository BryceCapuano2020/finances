import { describe, expect, it } from "vitest";
import { nextHint } from "./hint.ts";

describe("nextHint", () => {
  it("keeps the same object when a focus follows a hover on the same button", () => {
    const hovered = nextHint(null, "t1", { type: "confirm" });
    expect(nextHint(hovered, "t1", { type: "confirm" })).toBe(hovered);
  });

  it("keeps the same object for the same pick index", () => {
    const hovered = nextHint(null, "t1", { type: "pick", index: 1 });
    expect(nextHint(hovered, "t1", { type: "pick", index: 1 })).toBe(hovered);
  });

  it("changes for another command, another pick or another transaction", () => {
    const hovered = nextHint(null, "t1", { type: "pick", index: 1 });
    expect(nextHint(hovered, "t1", { type: "pick", index: 2 })).not.toBe(hovered);
    expect(nextHint(hovered, "t1", { type: "exclude" })).not.toBe(hovered);
    expect(nextHint(hovered, "t2", { type: "pick", index: 1 })).not.toBe(hovered);
  });
});
