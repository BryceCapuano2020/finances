import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationsDir = new URL("../migrations/", import.meta.url);
const ownershipDoc = new URL("../../../docs/ownership.md", import.meta.url);

function migrationProblems(names: string[], ranges: [number, number][]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    if (!/^\d{4}_[a-z0-9_]+\.sql$/.test(name)) {
      problems.push(`bad name ${name}`);
      continue;
    }
    const prefix = name.slice(0, 4);
    if (seen.has(prefix)) problems.push(`duplicate prefix ${prefix}`);
    seen.add(prefix);
    const n = Number(prefix);
    if (!ranges.some(([lo, hi]) => n >= lo && n <= hi))
      problems.push(`prefix ${prefix} outside owned ranges`);
  }
  return problems;
}

function ownedRanges(): [number, number][] {
  const doc = readFileSync(ownershipDoc, "utf8");
  return [...doc.matchAll(/migrations\/(\d+)(x+)_\*/g)].map(([, digits, wild]) => {
    const size = 10 ** (wild?.length ?? 0);
    const lo = Number(digits) * size;
    return [lo, lo + size - 1];
  });
}

describe("migrations", () => {
  const names = readdirSync(migrationsDir).filter((name) => name.endsWith(".sql"));

  it("reads ranges from the ownership doc", () => {
    expect(ownedRanges().length).toBeGreaterThanOrEqual(5);
  });

  it("have valid names, unique prefixes and owned ranges", () => {
    expect(migrationProblems(names, ownedRanges())).toEqual([]);
  });

  it("flags duplicates, bad names and unowned ranges", () => {
    const ranges = ownedRanges();
    expect(migrationProblems(["0100_a.sql", "0100_b.sql"], ranges)).toEqual([
      "duplicate prefix 0100",
    ]);
    expect(migrationProblems(["1_x.sql", "0900_x.sql"], ranges)).toHaveLength(2);
  });
});
