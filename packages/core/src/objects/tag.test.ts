import { describe, expect, it } from "vitest";
import { MAX_TAG_NAME, normalizeTagName, tagNameProblem } from "./tag.ts";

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

describe("tagNameProblem", () => {
  it("accepts a name at the limit and refuses one past it", () => {
    expect(tagNameProblem("x".repeat(MAX_TAG_NAME))).toBeNull();
    expect(tagNameProblem("x".repeat(MAX_TAG_NAME + 1))).toBe(
      `Use ${MAX_TAG_NAME} characters or fewer`,
    );
  });
});
