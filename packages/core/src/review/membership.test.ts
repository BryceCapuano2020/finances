import { describe, expect, it } from "vitest";
import type { CategoryConfidence } from "../domain.ts";
import { tx } from "../insights/testkit.ts";
import { inReviewQueue } from "./membership.ts";

type Setter = "provider" | "user" | "rule";

const row = (
  confidence: CategoryConfidence | undefined,
  reviewed: boolean,
  setter: Setter,
  pending = false,
) =>
  inReviewQueue(
    tx({
      id: "t",
      reviewed,
      pending,
      categoryId: "food",
      ...(confidence ? { categoryConfidence: confidence } : {}),
      ...(setter === "user" ? { categoryFromUser: true } : {}),
    }),
    setter === "rule",
  );

describe("inReviewQueue", () => {
  it.each([
    ["low", false, "provider", true],
    ["unknown", false, "provider", true],
    ["low", true, "provider", false],
    ["unknown", true, "provider", false],
    ["low", false, "user", false],
    ["low", false, "rule", false],
    ["unknown", false, "user", false],
    ["unknown", false, "rule", false],
    ["high", false, "provider", true],
    ["very_high", false, "provider", true],
    ["medium", false, "provider", true],
    [undefined, false, "provider", true],
    ["high", true, "provider", false],
    ["medium", true, "provider", false],
    ["high", false, "user", true],
    ["medium", false, "rule", true],
    ["low", false, "provider", true],
  ] as const)("confidence %s, reviewed %s, set by %s gives %s", (c, reviewed, setter, expected) => {
    expect(row(c, reviewed, setter)).toBe(expected);
  });

  it("keeps a pending row out until it posts", () => {
    expect(row("low", false, "provider", true)).toBe(false);
    expect(row("high", false, "provider", true)).toBe(false);
  });
});
