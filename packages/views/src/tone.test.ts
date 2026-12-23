import type { Category } from "@finances/core";
import { describe, expect, it } from "vitest";
import { rowTone } from "./tone.ts";

const c = (kind: Category["kind"]): Category => ({
  id: "x",
  name: "x",
  group: "g",
  kind,
  variability: null,
  rollover: false,
  emoji: "",
  disabled: false,
});

describe("rowTone", () => {
  it("colors income, mutes transfers, leaves expenses plain", () => {
    expect(rowTone(c("income"))).toBe("pos");
    expect(rowTone(c("transfer"))).toBe("muted");
    expect(rowTone(c("expense"))).toBe("");
    expect(rowTone(undefined)).toBe("");
  });
});
