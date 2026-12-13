import type { Category } from "@finances/core";
import { describe, expect, it } from "vitest";
import { pickerOrder } from "./order.ts";

const cat = (id: string, kind: Category["kind"]): Category =>
  ({ id, name: id, group: "G", kind }) as Category;

const all = [
  cat("pay", "income"),
  cat("move", "transfer"),
  cat("food", "expense"),
  cat("gas", "expense"),
];

describe("pickerOrder", () => {
  it("lists suggestions first, then the kind that fits an expense", () => {
    expect(pickerOrder(all, -1000, ["gas"]).map((c) => c.id)).toEqual([
      "gas",
      "food",
      "pay",
      "move",
    ]);
  });

  it("puts income first for a credit", () => {
    expect(pickerOrder(all, 1000, []).map((c) => c.id)).toEqual(["pay", "food", "gas", "move"]);
  });
});
