import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import config from "../../playwright.config.ts";

const E2E = join(import.meta.dirname, "../../e2e");
const TIMING_ASSERT =
  /toBeLessThan(OrEqual)?\([^)]*([A-Z_]+_MS|[a-z]+Ms\b|[Bb]udget|[Ll]imit)|tdur|longtask/;

describe("speed budgets stay out of the merge gate", () => {
  it("the default run skips @timing tests", () => {
    expect(config.grepInvert).toBeInstanceOf(RegExp);
    expect((config.grepInvert as RegExp).test("a check @timing")).toBe(true);
    expect(config.grep).toBeUndefined();
  });

  it("every spec that asserts a time budget tags those tests @timing", () => {
    const untagged = readdirSync(E2E)
      .filter((name) => name.endsWith(".ts"))
      .filter((name) => {
        const text = readFileSync(join(E2E, name), "utf8");
        return TIMING_ASSERT.test(text) && !text.includes("@timing");
      });
    expect(untagged).toEqual([]);
  });
});
