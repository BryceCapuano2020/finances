import { describe, expect, it } from "vitest";
import { paceChip } from "./objectChips.ts";

describe("paceChip", () => {
  it("points up in green when ahead and down in caution when behind", () => {
    expect(paceChip(25_000)).toEqual({ arrow: "up", amount: "$250", tone: "pos" });
    expect(paceChip(-25_000)).toEqual({ arrow: "down", amount: "$250", tone: "caution" });
  });

  it("has no chip without a pace or when the gap rounds to nothing", () => {
    expect(paceChip(null)).toBeNull();
    expect(paceChip(20)).toBeNull();
  });
});
