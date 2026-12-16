import type { Category } from "@finances/core";
import { describe, expect, it } from "vitest";
import { turnedOff } from "./budget.ts";

const cat = (id: string, variability: Category["variability"]): Category => ({
  id,
  name: id,
  group: "g",
  kind: "expense",
  variability,
  rollover: false,
  emoji: "",
  disabled: false,
});

describe("turnedOff", () => {
  it("lists the turned off categories", () => {
    const categories = [cat("rent", "fixed"), cat("food", "flexible"), cat("gym", "fixed")];
    expect(turnedOff(categories, ["food", "gym"]).map((c) => c.id)).toEqual(["food", "gym"]);
  });
});
