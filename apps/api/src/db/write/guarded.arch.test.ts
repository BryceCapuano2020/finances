import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const src = join(import.meta.dirname, "..", "..");

const files = readdirSync(src, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
  .map((f) => ({ f: relative(src, join(src, f)), code: readFileSync(join(src, f), "utf8") }));

const using = (pattern: RegExp) => files.filter(({ code }) => pattern.test(code)).map((x) => x.f);

it("hands the raw database to the delete and nothing else", () => {
  expect(using(/\bunguarded\(/).sort()).toEqual([
    "data/erase-routes.ts",
    "telemetry/request-metrics.ts",
  ]);
});

it("builds the database every handler writes to in one place", () => {
  expect(using(/\bguardedD1\(/)).toEqual(["telemetry/meter-env.ts"]);
  expect(using(/\bmeterEnv\(/).sort()).toEqual(["index.ts", "telemetry/metered-handler.ts"]);
});

it("has no way to write that skips the guard", () => {
  expect(using(/\.(withSession|dump)\(|\bDB\.exec\(|\bdb\.exec\(/).sort()).toEqual([
    "db/write/guarded.ts",
    "telemetry/metered-d1.ts",
  ]);
});
