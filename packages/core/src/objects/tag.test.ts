import { describe, expect, it } from "vitest";
import { normalizeTagName } from "./tag.ts";

describe("normalizeTagName", () => {
  it.each([
    ["trip", "trip"],
    [" #hash", "hash"],
    ["##Road  Trip ", "Road Trip"],
    ["# # x", "x"],
    ["#", ""],
    ["   ", ""],
  ])("%j becomes %j", (input, saved) => {
    expect(normalizeTagName(input)).toBe(saved);
  });
});
