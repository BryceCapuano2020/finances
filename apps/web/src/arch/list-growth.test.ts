import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");
const FILES = [
  "lib/renderedPrefix.ts",
  "screens/transactions/useRenderedCount.ts",
  "screens/transactions/GrowSentinel.tsx",
];

describe("list growth is driven by an IntersectionObserver only", () => {
  for (const file of FILES) {
    it(`${file} has no timers or scroll listeners`, () => {
      const code = readFileSync(join(SRC, file), "utf8");
      expect(code).not.toMatch(/setInterval|setTimeout|requestAnimationFrame/);
      expect(code).not.toMatch(/addEventListener\(\s*["'`]scroll/);
      expect(code).not.toMatch(/onScroll/);
    });
  }

  it("the sentinel observes with the look-ahead and is keyed by the rendered count", () => {
    const sentinel = readFileSync(join(SRC, "screens/transactions/GrowSentinel.tsx"), "utf8");
    expect(sentinel).toContain("IntersectionObserver");
    expect(sentinel).toContain("1500px");
    const screen = readFileSync(join(SRC, "screens/Transactions.tsx"), "utf8");
    expect(screen).toMatch(/<GrowSentinel\s+key=\{/);
  });
});
