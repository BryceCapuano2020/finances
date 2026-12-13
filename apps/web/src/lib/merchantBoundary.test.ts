import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");

const components = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return components(path);
    return entry.name.endsWith(".tsx") && !entry.name.includes(".test.") ? [path] : [];
  });

const BANNED = /(?<!draft)\.merchant\b|\bmerchantKey\b|\basMerchant\b|\bcoreTransaction\b/;

describe("transaction names", () => {
  it("are rendered only through the shared title", () => {
    const offenders = components(SRC)
      .map((path) => relative(SRC, path))
      .filter((file) => BANNED.test(readFileSync(join(SRC, file), "utf8")));
    expect(offenders).toEqual([]);
  });
});
