import { shortMessage } from "@finances/core";
import { describe, expect, it } from "vitest";
import { skippedNote } from "./split-category-skip.ts";

describe("skippedNote", () => {
  it("keeps the instruction when the merchant list is long", () => {
    const skipped = Array.from({ length: 500 }, (_, i) => ({
      id: `t${i}`,
      merchant: `Corner Market ${i}`,
    }));
    const note = shortMessage(skippedNote(skipped));
    expect(note).toMatch(/^Skipped 500 split transactions \(Corner Market 0, /);
    expect(note.endsWith("...): set the category on its lines")).toBe(true);
  });
});
