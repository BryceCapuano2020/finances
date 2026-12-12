import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const text = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");

const rulesFor = (path: string): string[] => {
  const start = text.split("\n").findIndex((line) => line.trim() === path);
  if (start < 0) return [];
  const lines = text.split("\n").slice(start + 1);
  const end = lines.findIndex((line) => line.length > 0 && !line.startsWith(" "));
  return (end < 0 ? lines : lines.slice(0, end)).map((l) => l.trim()).filter(Boolean);
};

describe("public/_headers", () => {
  it("makes the html revalidate on every load", () => {
    expect(rulesFor("/")).toContain("Cache-Control: no-cache");
    expect(rulesFor("/index.html")).toContain("Cache-Control: no-cache");
  });
  it("caches the hashed assets for a year", () => {
    expect(rulesFor("/assets/*")).toContain("Cache-Control: public, max-age=31536000, immutable");
  });
  it("keeps the security headers", () => {
    const all = rulesFor("/*").join("\n");
    expect(all).toContain("Content-Security-Policy:");
    expect(all).toContain("X-Content-Type-Options: nosniff");
  });
});
